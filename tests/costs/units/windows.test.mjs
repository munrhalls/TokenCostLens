// The latest window of a usage limit: its times, where they come from, and its columns on the page.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { claudeFive, claudeWeek, codexWindow, columnsOf, wholeMinutes } from '../../../costs/units/windows.mjs'
import { call as codexCall, jsonl, prompt as codexPrompt, trace } from '../../tools/codex-trace.mjs'
import { openChrome, startApp } from '../../tools/app.mjs'

const T = Date.parse('2026-12-10T10:00:00Z'), M = 60000, H = 60 * M, D = 24 * H, iso = t => new Date(t).toISOString()

test('Claude Code: a window begins with the first call after the one before, and a known reset time wins over the estimate', () => {
  const calls = [T + 7 * M, T + H, T + 5 * H + 20 * M], five = (...a) => { const { from, to, source } = claudeFive(...a); return [(from - T) / H, (to - T) / H, source] }
  // 10:07 begins 10:00 to 15:00. 15:20 is after it, so 15:20 to 20:20.
  assert.deepEqual(five([T + 7 * M, T + H, T + 5.5 * H], [], null, T + 6 * H), [5.5, 10.5, 'estimate'])
  assert.deepEqual(five(calls, [], null, T + 2 * H), [0, 5, 'estimate'])
  // The limit message says 14:30: that window began at 9:30, with use these logs don't have. Before the message it was not known.
  const hit = { time: T + 2 * H, reset: T + 4.5 * H }
  assert.deepEqual(five(calls, [hit, hit], null, T + 3 * H), [-0.5, 4.5, 'limit'])
  assert.deepEqual(five(calls, [hit], null, T + H), [0, 5, 'estimate'])
  assert.equal(five(calls, [hit], null, T + 6 * H)[2], 'estimate') // the next window
  // What Claude Code saved of its meter wins over an older message, holds for its window only, and counts before any call is logged.
  assert.deepEqual(five(calls, [hit], { time: T + 2.5 * H, reset: T + 4 * H, used: 9 }, T + 3 * H), [-1, 4, 'meter'])
  assert.equal(five(calls, [], { time: T + H, reset: T + 4 * H, used: 9 }, T + 6 * H)[2], 'estimate')
  assert.deepEqual(five([T - 9 * H], [], { time: T, reset: T + H, used: 9 }, T), [-4, 1, 'meter'])
  assert.equal(claudeFive([], [], null, T), null)
})

test('Claude Code: the week repeats every 7 days from the reset it saved, and is never made up', () => {
  const meter = { time: T, reset: T + 2 * D, used: 25 }
  assert.equal(claudeWeek(undefined, T), null)
  assert.deepEqual(claudeWeek(meter, T + H), { from: T - 5 * D, to: T + 2 * D, source: 'meter', used: 25, at: T })
  // At the reset the new week begins, and the old percentage is gone.
  assert.deepEqual(claudeWeek(meter, T + 2 * D), { from: T + 2 * D, to: T + 9 * D, source: 'repeat' })
  assert.deepEqual(claudeWeek(meter, T + 17 * D), { from: T + 16 * D, to: T + 23 * D, source: 'repeat' })
})

test('The columns of a window hold all of it once, also when the clocks change', () => {
  const zone = process.env.TZ
  process.env.TZ = 'Europe/Warsaw'
  try {
    for (const from of ['2026-12-10T18:39:30Z', '2026-10-22T04:00:00Z', '2026-03-26T04:00:00Z', '2026-10-25T00:10:00Z', '2026-03-28T23:50:00Z'].map(Date.parse))
      for (const [kind, length, most] of [['week', 7 * D, 9], ['five', 5 * H, 11]]) {
        const cols = columnsOf(kind, { from, to: from + length })
        assert.equal(cols[0].from, from)
        assert.equal(cols.at(-1).to, from + length)
        cols.forEach((c, i) => assert.ok(c.to > c.from && (!i || c.from === cols[i - 1].to)))
        assert.ok(cols.length <= most, `${cols.length} columns`)
      }
  } finally { zone === undefined ? delete process.env.TZ : (process.env.TZ = zone) }
})

test('Codex: the newest meter gives the window, each limit is known by its length, and a broken one is left out', () => {
  const at = (t, primary, secondary, limit_id = 'codex') => ({ type: 'event_msg', timestamp: iso(t), payload: { type: 'token_count', rate_limits: { limit_id, primary, secondary, plan_type: 'plus' } } })
  const m = (window_minutes, reset, used_percent) => ({ window_minutes, resets_at: reset / 1000, used_percent })
  const r = trace([at(T, m(300, T + 4 * H, 10), m(10080, T + 3 * D, 40)), at(T + H, m(10080, T + 3 * D, 41), m(300, T + 4 * H, 20)), // places changed
    at(T + 2 * H, m(300, T + 4 * H, 30), m(10080, T + 9 * D, 42)), at(T + 2 * H, null, m(10080, T + 3 * D, 99), 'other')]) // a reset too far away, and another limit
  assert.deepEqual(r.readings.map(x => x.used), [10, 20, 30])
  assert.deepEqual(codexWindow('five', r.readings, T + 3 * H), { from: T - H, to: T + 4 * H, source: 'meter', used: 30, at: T + 2 * H })
  assert.deepEqual(codexWindow('week', [r.week], T + 3 * H), { from: T - 4 * D, to: T + 3 * D, source: 'meter', used: 41, at: T + H })
  assert.equal(codexWindow('week', [], T), null)
  // Reset early: the newest meter counts, not the latest reset time.
  assert.equal(codexWindow('five', [{ time: T, reset: T + 5 * H, used: 90 }, { time: T + H, reset: T + 4 * H, used: 1 }], T + 2 * H).used, 1)
  // Whole minutes, unless a call would change sides.
  const w = { from: T + 20000, to: T + 5 * H + 20000 }
  assert.deepEqual(wholeMinutes(w, [T + H]), { from: T, to: T + 5 * H + M })
  assert.deepEqual(wholeMinutes(w, [T + 10000, T + 5 * H + 30000]), w)
})

const now = Date.parse('2026-12-10T12:00:00Z'), sec = x => x / 1000
// Input at $4 per million: $8 nine days ago, $4 a minute before the week begins, $2 at its first moment, $1 an hour ago.
const fill = saved => home => {
  const claude = path.join(home, 'claude/projects/garden'), codex = path.join(home, 'codex/sessions'), week = now - 3 * D
  for (const f of [claude, codex]) fs.mkdirSync(f, { recursive: true })
  if (saved) fs.writeFileSync(path.join(home, 'claude/.claude.json'), JSON.stringify(saved))
  const line = (t, id, input) => ({ type: 'assistant', timestamp: iso(t), cwd: '/work/garden', requestId: id, message: { id, model: 'claude-opus-5-6', content: [], usage: { input_tokens: input, output_tokens: 0 } } })
  const ask = (t, text) => ({ type: 'user', timestamp: iso(t), cwd: '/work/garden', promptSource: 'typed', message: { role: 'user', content: text } })
  fs.writeFileSync(path.join(claude, 'talk.jsonl'), jsonl([ask(now - 9 * D, 'Plant the apples'), line(now - 9 * D, 'a', 2000000), line(week - M, 'b', 1000000), line(week, 'c', 500000)]) + '\n')
  fs.writeFileSync(path.join(claude, 'other.jsonl'), jsonl([ask(now - H - M, 'Water the pears'), line(now - H, 'd', 250000)]) + '\n')
  // Codex: 100,000 tokens before its 5-hour window, 50,000 in it.
  const meter = t => ({ type: 'event_msg', timestamp: iso(t), payload: { type: 'token_count', rate_limits: { limit_id: 'codex', plan_type: 'plus', primary: { window_minutes: 300, resets_at: sec(now + 2 * H), used_percent: 43 }, secondary: { window_minutes: 10080, resets_at: sec(now + 2 * D), used_percent: 17 } } } })
  const usage = input_tokens => ({ input_tokens, cached_input_tokens: 0, output_tokens: 0, total_tokens: input_tokens })
  fs.writeFileSync(path.join(codex, 'rollout.jsonl'), jsonl([{ type: 'session_meta', timestamp: iso(now - 5 * H), payload: { id: 's', cwd: '/work/garden' } }, { ...codexPrompt('t1', [{ type: 'text', text: 'Plant apples' }]), timestamp: iso(now - 5 * H) },
    { ...codexCall('t1', 'r1', usage(100000)), timestamp: iso(now - 4 * H) }, { ...codexCall('t1', 'r2', usage(50000)), timestamp: iso(now - H) }, meter(now - H)]) + '\n')
}
const visit = async (t, url) => {
  const page = await openChrome(t, { timezoneId: 'UTC', viewport: { width: 1280, height: 900 } })
  if (!page) return {}
  await page.clock.setFixedTime(new Date(now))
  const time = page.locator('.timeline')
  await page.goto(url + 'costs#claude')
  return { page, time, press: name => time.getByRole('button', { name, exact: true }), total: () => page.locator('.intro .total').innerText(), note: () => time.locator('.limit').innerText(),
    columns: () => time.locator('.parts button').evaluateAll(l => l.map(b => [b.querySelector('small').textContent, b.querySelector('b').textContent]).filter(x => x[1])) }
}

test('A limit shows its own window, and a click on a column opens what it is made of without changing the time', async t => {
  const account = { accountUuid: 'secret-account', emailAddress: 'secret@example.com', organizationType: 'claude_max' }
  const meter = (ago, left, utilization) => ({ utilization, resets_at: iso(now + left) })
  const url = await startApp(t, fill({ oauthAccount: account, cachedUsageUtilization: { accountUuid: 'secret-account', fetchedAtMs: now - 30 * M, utilization: { five_hour: meter(0, 3 * H, 37), seven_day: meter(0, 4 * D, 25) } } }))
  // Only numbers, times and the plan leave the settings file.
  assert.ok(!(await (await fetch(url + 'traces')).text()).includes('secret'))
  const { page, time, press, total, note, columns } = await visit(t, url)
  if (!page) return
  await press('5-hour limit').click()
  assert.equal(await total(), '$1.00')
  assert.equal(await note(), 'Resets 3:00 PM. 37% of your account’s limit used, as of 11:30 AM.')
  assert.deepEqual(await columns(), [['11:00 AM', '$1.00']])
  // The week begins at noon three days ago: the call at that moment is in it, the one a minute before is not.
  await press('Week limit').click()
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert.equal(await total(), '$3.00')
  assert.equal(await note(), 'Resets Mon, Dec 14, 12:00 PM. 25% of your account’s limit used, as of 11:30 AM.')
  assert.deepEqual(await columns(), [['Mon 7', '$2.00'], ['Thu 10', '$1.00']])
  const column = time.locator('.parts button').nth(3)
  await column.click()
  assert.equal(await total(), '$3.00')
  assert.equal(await column.getAttribute('aria-expanded'), 'true')
  assert.deepEqual(await time.locator('.contents .item b').allInnerTexts(), ['$1.00'])
  assert.match(await time.locator('.contents .item').innerText(), /Water the pears/)
  assert.match(await time.locator('.contents .titled h2').first().innerText(), /^Thu, Dec 10, \$1\.00: conversations$/)
  // From there down to its calls, and closed by a second click.
  await time.locator('.contents .item').click()
  await time.locator('.contents .talk').waitFor()
  await column.click()
  assert.equal(await time.locator('.contents .item').count(), 0)
  // Codex shows its own week at once, and the choice stays after a reload.
  await page.locator('.switch a[data-tool=codex]').click()
  await page.locator('html[data-tool=codex]').waitFor()
  assert.equal(await note(), 'Resets Sat, Dec 12, 12:00 PM. 17% of your account’s limit used, as of 11:00 AM.')
  const all = Number((await total()).slice(1))
  await page.reload()
  assert.equal(await press('Week limit').getAttribute('aria-pressed'), 'true')
  await press('5-hour limit').click()
  assert.ok(all > 0 && Math.abs(Number((await total()).slice(1)) - all / 3) < 0.011, await total())
  // The other buttons still choose a time.
  await press('All time').click()
  assert.equal(await time.locator('.parts').count(), 0)
  await page.getByRole('group', { name: 'Days' }).waitFor()
})

test('Without a saved reset time the week is the last 7 days and says so, and what another account saved is not used', async t => {
  const url = await startApp(t, fill({ oauthAccount: { accountUuid: 'one' }, cachedUsageUtilization: { accountUuid: 'two', fetchedAtMs: now - 30 * M, utilization: { seven_day: { utilization: 25, resets_at: iso(now + 4 * D) } } } }))
  const { page, press, total, note } = await visit(t, url)
  if (!page) return
  await press('Week limit').click()
  assert.equal(await total(), '$7.00') // from midnight six days ago: $4, $2 and $1
  assert.equal(await note(), 'The last 7 days, until Claude Code has saved when your week resets: type /usage in it, then reload this page.')
  assert.equal(await press('Last 7 days').getAttribute('aria-pressed'), 'false')
  assert.equal(await page.getByRole('dialog').count(), 0)
  await press('5-hour limit').click()
  assert.equal(await note(), 'Estimated from your first call: resets about 4:00 PM. For the exact time, type /usage in Claude Code, then reload this page.')
})
