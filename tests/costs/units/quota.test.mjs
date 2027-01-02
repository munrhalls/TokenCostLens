// Quota units: the sum behind them, what they fall back on, and the page that shows them.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { build } from '../../../costs/costs.mjs'
import { codexQuota, convert, quotaOf } from '../../../costs/units/quota.mjs'
import { call as codexCall, jsonl, prompt as codexPrompt, trace } from '../../tools/codex-trace.mjs'
import { readClaude } from '../../../read/read-claude.mjs'
import { openChrome, startApp } from '../../tools/app.mjs'
import { textOf, write } from '../../tools/invent.mjs'

const T = Date.parse('2026-12-01T10:00:00Z'), H = 3600000, iso = t => new Date(t).toISOString()
const ask = t => ({ type: 'user', timestamp: iso(t), message: { content: 'Do it' }, promptSource: 'typed' })
// Sonnet output, so the dollars only depend on the tokens.
const call = (id, t, output, entrypoint = 'cli') => ({ type: 'assistant', timestamp: iso(t), entrypoint, requestId: id, message: { id, model: 'claude-sonnet-4-5', content: [], usage: { input_tokens: 0, output_tokens: output } } })
const hit = (t, reset, rateLimitType = 'five_hour') => ({ type: 'assistant', timestamp: iso(t), quotaLimits: { status: 'rejected', resetsAt: reset / 1000, rateLimitType }, message: { model: '<synthetic>', content: [] } })
const read = (name, ...lines) => readClaude(lines.map(l => JSON.stringify(l)).join('\n'), `/x/${name}.jsonl`)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9 * Math.abs(b), `${a} is not ${b}`)

test('A used-up window is 100 units, claude -p counts 1.5 times, totals follow, and the dollars stay as they were', () => {
  const records = [read('a', ask(T), call('1', T + 1000, 100000), call('2', T + 2000, 100000, 'sdk-cli'), hit(T + H, T + 4 * H), hit(T + 2 * H, T + 4 * H), hit(T + H, T + 90 * H, 'seven_day'), call('3', T + 3 * H, 100000)), read('agent-b', ask(T), call('4', T + 3 * H, 1000))]
  const side = build(records).claude, hits = records.flatMap(r => r.hits), before = structuredClone(side)
  assert.equal(hits.length, 2)
  assert.deepEqual(side.calls.map(c => c.by).sort(), ['agent', 'chat', 'chat', 'print'])
  const quota = quotaOf(side, hits, 'claude_max')
  assert.equal(quota.hits.length, 1) // the second refusal is the same window
  const shown = convert(side, quota), calls = shown.priced.flatMap(c => c.calls), add = (l, f) => l.reduce((a, x) => a + f(x), 0)
  const of = id => calls.find(c => c.id === 'a/' + id).cost
  near(of(1) + of(2), 100)
  near(of(2), 1.5 * of(1))
  near(of(3), of(1))
  for (const c of calls) near(c.dollars.reduce((a, b) => a + b), c.cost)
  const units = add(calls, c => c.cost)
  for (const total of [shown.total, shown.found, add(shown.projects, p => p.total), add(shown.conversations, c => c.total), add(shown.calls, c => c.cost)]) near(total, units)
  assert.deepEqual(side, before)
})

test('In quota units the biggest result keeps its part of the call.', () => {
  const at = (id, t, usage, content = []) => ({ type: 'assistant', timestamp: iso(t), requestId: id, message: { id, model: 'claude-sonnet-4-5', content, usage: { input_tokens: 0, output_tokens: 0, ...usage } } })
  const record = read('a', ask(T), at('1', T + 1000, { cache_creation_input_tokens: 1000, output_tokens: 100 }, [{ type: 'tool_use', id: 'x', name: 'Read', input: { file_path: '/work/beans.md' } }]),
    { type: 'user', timestamp: iso(T + 1500), message: { content: [{ type: 'tool_result', tool_use_id: 'x', content: 'x'.repeat(40000) }] } },
    // 20,000 of the 20,100 new tokens are the file, and nothing else costs anything but the 1,000 read again.
    at('2', T + 2000, { cache_read_input_tokens: 1000, cache_creation_input_tokens: 20100 }), hit(T + H, T + 4 * H))
  const side = build([record]).claude, units = convert(side, quotaOf(side, record.hits, 'claude_max')).calls.find(c => c.id === 'a/2')
  const dollars = side.calls.find(c => c.id === 'a/2')
  assert.ok(Math.abs(units.cost - dollars.cost) > 1e-3, 'the two units differ')
  near(units.biggestResult.cost, units.dollars.reduce((a, b) => a + b) - units.dollars[0] - units.dollars[1] * 100 / 20100)
})

test('One odd window does not move the middle, and without hits only Pro has a value', () => {
  const lines = [100000, 5000, 110000, 90000].flatMap((n, i) => [call('c' + i, T + i * 24 * H, n), hit(T + i * 24 * H + 1000, T + i * 24 * H + 4 * H)])
  const records = [read('a', ask(T), ...lines)], side = build(records).claude, quota = quotaOf(side, records[0].hits, 'claude_pro')
  // Asked at the very time of the odd one, whose $1 looks like 20 times as many units.
  near(quota.at(quota.hits[1].time), quota.hits[0].per)
  assert.equal(quotaOf(side, [], 'claude_max'), null)
  assert.ok(quotaOf(side, [], 'claude_pro').at(T) > 0)
})

// The page itself: real trace, real app, real clicks. The prompt holds an amount of its own, which must never change.
test('Dollars stay the default, quota units and their ranges come and go without a trace, and Codex and the account stay out of it', async t => {
  const url = await startApp(t, home => {
    fs.mkdirSync(path.join(home, 'claude/projects/shop'), { recursive: true })
    fs.writeFileSync(path.join(home, 'claude/.claude.json'), JSON.stringify({ oauthAccount: { organizationType: 'claude_max', emailAddress: 'secret@example.com' } }))
    const spend = { ...ask(T), message: { content: 'Spend $5 or 100 units' } }
    fs.writeFileSync(path.join(home, 'claude/projects/shop/a.jsonl'), [spend, call('1', T + 1000, 100000), call('2', T + 2000, 100000, 'sdk-cli'), hit(T + H, T + 4 * H)].map(l => JSON.stringify(l)).join('\n'))
    fs.mkdirSync(path.join(home, 'codex/sessions'), { recursive: true })
    fs.writeFileSync(path.join(home, 'codex/sessions/b.jsonl'), textOf(write({ tool: 'codex', folder: '/work/garden', minute: 0, sub: false, events: [{ kind: 'prompt', text: 'Plan' }, { kind: 'call', id: 'c', model: 'gpt-5.5', read: 0, write5m: 0, write1h: 0, input: 100000, output: 1000, twice: false, fast: false, us: false, searches: 0 }], extra: null })))
  })
  const sent = await (await fetch(url + 'traces')).text()
  assert.match(sent, /"plan":"claude_max"/)
  assert.doesNotMatch(sent, /secret@example\.com/)

  const page = await openChrome(t, { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }), errors = []
  if (!page) return
  page.on('pageerror', e => errors.push(e.message))
  const main = page.locator('main'), total = page.locator('.intro .total'), all = () => main.evaluate(e => e.textContent), says = async s => assert.equal((await total.textContent()).replaceAll('\u2063', ''), s)
  await page.goto(url + 'costs#claude')
  await page.getByRole('button', { name: 'Quota units' }).waitFor()
  const inDollars = await all()
  await says('$3.00')

  await page.getByRole('button', { name: 'Quota units' }).click()
  await says('100 units')
  const inUnits = await all()
  assert.doesNotMatch(inUnits.replaceAll('Spend $5', ''), /\$\d/)
  await page.getByRole('button', { name: 'Hold to see ranges' }).hover()
  await page.mouse.down()
  await says('45.0–155')
  assert.match(await all(), /Spend \$5 or 100 units/)
  await page.mouse.up()
  assert.equal(await all(), inUnits)

  await page.getByRole('button', { name: 'How it’s measured' }).click()
  const steps = page.locator('dialog')
  assert.match(await steps.innerText(), /100 units[^]*\$3\.75[^]*26\.7 units/) // $1.50 of chat and $1.50 of claude -p counted 1.5 times
  assert.doesNotMatch(await steps.innerHTML(), /NaN|Infinity|undefined/)
  await page.keyboard.press('Escape')
  await steps.waitFor({ state: 'detached' })

  await page.locator('.switch a[data-tool=codex]').click()
  await page.getByRole('heading', { name: 'Your Codex costs' }).waitFor()
  assert.match(await total.textContent(), /^\$/)
  assert.doesNotMatch(await all(), /\u2063/)
  await page.locator('.switch a[data-tool=claude]').click()
  await page.getByRole('heading', { name: 'Your Claude Code costs' }).waitFor()
  await says('100 units')
  await page.getByRole('button', { name: 'Back to dollars' }).click()
  assert.equal(await all(), inDollars)
  assert.deepEqual(errors, [])
})

// Same fields as local Codex traces, with controlled amounts and no private data.
// At $40 per million output tokens the windows cost $1.60, $2.40 and $3.80.
const meter = (t, used, reset) => ({ timestamp: iso(t), type: 'event_msg', payload: { type: 'token_count',
  rate_limits: { limit_id: 'codex', plan_type: 'plus', primary: { window_minutes: 300, used_percent: used, resets_at: reset / 1000 } } } })
const response = (t, id, output_tokens) => ({ timestamp: iso(t), ...codexCall('a', id, { input_tokens: 0, output_tokens }) })
const windows = [[40000, 10], [60000, 12], [95000, 38]].map(([tokens, rise], i) => {
  const t = T + i * 24 * H
  return [meter(t, 5, t + 5 * H), response(t + 1000, String(i), tokens), meter(t + H, 5 + rise, t + 5 * H + 1000)]
})

test('Codex counts a shared window once and needs three usable windows on one plan', () => {
  const [a, b, c] = windows
  // Two threads see the same rise. One call is also copied, another has no readable prompt.
  const other = [a[0], a[1], response(T + 2000, 'extra', 10000), a[2]]
  const measure = rows => {
    const records = [trace(other, 'agent'), trace(rows, 'main')]
    return codexQuota(build(records).codex, records.flatMap(r => r.readings))
  }
  assert.equal(measure([...a, ...b]), null)
  assert.equal(measure([...a, ...b, c[0], c[1], meter(T + 49 * H, 14, T + 53 * H)]), null)
  const rows = [...a, ...b, ...c]
  const q = measure(rows)
  assert.deepEqual(q.samples.map(s => s.rise), [10, 12, 38])
  near(q.samples[0].cost, 2)
  const mixed = structuredClone(rows)
  for (const r of mixed.slice(-3)) if (r.payload.rate_limits) r.payload.rate_limits.plan_type = 'pro'
  assert.equal(measure(mixed), null)
})

test('Codex shows the median and observed bounds from the same dollars, down to a call', async t => {
  const url = await startApp(t, home => {
    fs.mkdirSync(path.join(home, 'codex/sessions'), { recursive: true })
    const prompt = { timestamp: iso(T), ...codexPrompt('a', 'Plan') }
    fs.writeFileSync(path.join(home, 'codex/sessions/a.jsonl'), jsonl([prompt, ...windows.flat()]))
    fs.mkdirSync(path.join(home, 'claude/projects/shop'), { recursive: true })
    fs.writeFileSync(path.join(home, 'claude/projects/shop/a.jsonl'), jsonl([ask(T), call('a', T + 1000, 100000), hit(T + H, T + 4 * H)]))
  })
  const page = await openChrome(t)
  if (!page) return
  const total = async () => (await page.locator('.intro .total').textContent()).replaceAll('\u2063', '')
  const click = name => page.getByRole('button', { name, exact: true }).click()
  await page.goto(url + 'costs#codex')
  await page.getByRole('button', { name: 'Quota units' }).waitFor()
  assert.equal(await total(), '$7.80')
  await click('Quota units')
  // Rates of 6.25, 5 and 10 units per dollar. Multiply before rounding.
  assert.equal(await total(), '48.8 units')
  await page.getByRole('button', { name: 'Hold to see ranges' }).hover()
  await page.mouse.down()
  assert.equal(await total(), '39.0–78.0')
  await page.mouse.up()
  assert.equal(await total(), '48.8 units')
  await click('How it’s measured')
  assert.deepEqual(await page.locator('dialog .chain b').allTextContents(),
    ['38.0 units', '$3.80', '10.0 units', '$3.80', '6.25', '23.8 units'])
  await page.keyboard.press('Escape')
  await page.locator('dialog').waitFor({ state: 'detached' })
  await page.locator('.list').filter({ hasText: 'Top 25 conversations' }).locator('.item').click()
  await click('Check this number')
  assert.match(await page.locator('.talk table').first().innerText(), /\$3\.800000[^]*6\.250 per \$1[^]*23\.8 units/)
  await page.locator('.switch a[data-tool=claude]').click()
  await page.locator('html[data-tool=claude]').waitFor()
  assert.equal(await total(), '$1.50')
  await click('Quota units')
  assert.equal(await total(), '100 units')
  await page.locator('.switch a[data-tool=codex]').click()
  await page.locator('html[data-tool=codex]').waitFor()
  assert.equal(await total(), '48.8 units')
  await click('Back to dollars')
  assert.equal(await total(), '$7.80')
})
