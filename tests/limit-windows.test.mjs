import test from 'node:test'
import assert from 'node:assert/strict'
import { readClaude } from '../read-claude.mjs'
import { trace, jsonl, call, prompt } from './codex/trace.mjs'
import { limitWindows, overview } from '../page/overview/data.mjs'

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { openChrome, startApp } from './app.mjs'

const hour = 3600000, at = Date.parse('2026-12-01T22:30:00Z'), iso = t => new Date(t).toISOString()
const reading = (time, reset, minutes = 300, id = 'codex') => ({
  type: 'event_msg', timestamp: iso(time), payload: { type: 'token_count', rate_limits: {
    limit_id: id, secondary: { window_minutes: minutes, resets_at: reset / 1000, used_percent: 70 }
  } }
})
const report = { type: 'system', subtype: 'local_command', timestamp: iso(at), usageReport: { rate_limits: { limits: [
  { kind: 'session', resets_at: iso(at + hour) }, { kind: 'weekly_all', resets_at: iso(at + 48 * hour) },
  { kind: 'weekly_sonnet', resets_at: iso(at + hour) }, { kind: 'session', resets_at: 'bad' }, null
] } } }

test('Only explicit reset records for the selected tool and supported limits survive', () => {
  const claude = readClaude(jsonl([report, { ...report, type: 'user' }, {
    type: 'assistant', timestamp: iso(at + 4 * hour), quotaLimits: { status: 'rejected', rateLimitType: 'five_hour', resetsAt: (at + 6 * hour) / 1000 }
  }]), 'a.jsonl')
  const codex = trace([reading(at, at), reading(at, at + hour, 60), reading(at, at + hour, 300, 'review'),
    reading(at, at + 6 * hour), reading(at + 20 * hour, at + 21 * hour)])
  assert.equal(claude.resets.length, 3)
  assert.deepEqual(limitWindows([claude, codex], 'codex', at), [])
  assert.deepEqual(limitWindows([claude, codex], 'claude', at + 7 * hour).map(w => w.reset), [6, 1, 48].map(n => at + n * hour))
  assert.deepEqual(limitWindows([], 'claude'), [])
})

test('Newer forecasts replace overlapping ones, including copies across files. An active window stops at now.', () => {
  const one = trace([reading(at, at + hour), reading(at, at + 5 * hour, 10080)])
  const two = trace([reading(at + 10000, at + hour + 2000), reading(at + 2 * hour, at + 6 * hour),
    reading(at + 2 * hour, at + 100 * hour, 10080)])
  const ranges = limitWindows([two, one, one], 'codex', at + 3 * hour)
  assert.deepEqual(ranges.map(w => [w.reset - at, w.to - at]), [[6 * hour, 3 * hour], [hour + 2000, hour], [100 * hour, 3 * hour]])
})

test('Only the part of a conversation inside the window counts, including the start and excluding the reset', () => {
  const record = trace([prompt('a', 'Garden'), reading(at, at + 5 * hour), ...[-1, 0, 5 * hour - 1, 5 * hour].map((dt, i) => ({
    ...call('a', String(i), { input_tokens: 0, output_tokens: 1000 * (2 ** i) }), timestamp: iso(at + dt)
  }))])
  const [window] = limitWindows([record], 'codex', at + 6 * hour)
  assert.equal(overview([record], window).codex.total, 0.24)
  assert.equal(overview([record]).codex.total.toFixed(2), '0.60')
})

test('Choose a window across midnight, compare the same time on the other tab and clear it', async t => {
  const url = await startApp(t, home => {
    const save = (folder, lines) => {
      mkdirSync(join(home, folder), { recursive: true })
      writeFileSync(join(home, folder, 'garden.jsonl'), jsonl(lines))
    }
    const calls = [-1, 0, 3 * hour, 5 * hour].map((dt, i) => ({
      ...call('a', String(i), { input_tokens: 0, output_tokens: 1000 * (2 ** i) }), timestamp: iso(at + dt)
    }))
    save('codex/sessions', [prompt('a', 'Garden'), ...calls, reading(at, at + 5 * hour), reading(at, at + 24 * hour, 10080)])
    save('claude/projects', [report, ...[0, 3].map(i => ({
      type: 'assistant', timestamp: iso(at + i * hour), message: { id: String(i), model: 'claude-opus-5-6', content: [], usage: { input_tokens: 250000, output_tokens: 0 } }
    }))])
  })
  const page = await openChrome(t, { timezoneId: 'UTC', viewport: { width: 960, height: 900 } })
  if (!page) return
  await page.clock.setFixedTime(new Date(at + 72 * hour))
  await page.goto(url + 'costs#codex')
  await page.locator('.intro .when').click()
  const total = page.locator('.intro .total'), menu = page.locator('.top .limits'), note = page.locator('.top .window-note')
  assert.equal(await menu.locator('optgroup').count(), 2)
  await menu.selectOption({ index: 1 })
  assert.equal(await total.innerText(), '$0.24')
  assert.match(await note.innerText(), /Estimated Codex 5-hour/)
  assert.match(await page.locator('.top .said').innerText(), /Dec 1, 10:30 PM – Dec 2, 3:30 AM/)
  assert.equal(await page.locator('.top [aria-label="Hours"] .on').count(), 6)
  await page.locator('.switch [data-tool=claude]').click()
  await page.getByRole('combobox', { name: 'Claude Code limit windows' }).waitFor()
  assert.match(await note.innerText(), /Codex/)
  assert.equal(await total.innerText(), '$2.00')
  await menu.selectOption({ index: 1 })
  assert.equal(await total.innerText(), '$1.00')
  await menu.selectOption({ index: 2 })
  assert.match(await note.innerText(), /Claude Code weekly/)
  assert.equal(await total.innerText(), '$2.00')
  await page.locator('.intro .reset').click()
  assert.equal(await note.count(), 0)
  assert.equal(await menu.inputValue(), '')
})

test('An early weekly restart preserves earlier history without counting its calls twice', () => {
  const log = trace([reading(at, at + 168 * hour, 10080), reading(at + hour, at + 168 * hour + 3000, 10080),
    reading(at + 120 * hour, at + 288 * hour, 10080)])
  const [current, earlier] = limitWindows([log], 'codex', at + 121 * hour)
  assert.equal(earlier?.from, at + 3000)
  assert.equal(earlier.to, current.from)
  assert.equal(earlier.shortened, true)
  assert.equal(current.to, at + 121 * hour)
})
