import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from '../costs.mjs'
import { convert, quotaOf, ranged, unit, usd } from '../page/overview/unit.mjs'
import { readClaude } from '../read-claude.mjs'

const T = Date.parse('2026-12-01T10:00:00Z'), H = 3600000, iso = t => new Date(t).toISOString()
const ask = t => ({ type: 'user', timestamp: iso(t), message: { content: 'Do it' }, promptSource: 'typed' })
// Sonnet output, so the dollars only depend on the tokens.
const call = (id, t, output, entrypoint = 'cli') => ({ type: 'assistant', timestamp: iso(t), entrypoint, requestId: id, message: { id, model: 'claude-sonnet-4-5', content: [], usage: { input_tokens: 0, output_tokens: output } } })
const hit = (t, reset, rateLimitType = 'five_hour') => ({ type: 'assistant', timestamp: iso(t), quotaLimits: { status: 'rejected', resetsAt: reset / 1000, rateLimitType }, message: { model: '<synthetic>', content: [] } })
const read = (name, ...lines) => readClaude(lines.map(l => JSON.stringify(l)).join('\n'), `/x/${name}.jsonl`)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9 * Math.abs(b), `${a} is not ${b}`)

test('A used-up window is 100 units, claude -p counts 1.5 times, and dollars come back exactly', () => {
  const records = [read('a', ask(T), call('1', T + 1000, 100000), call('2', T + 2000, 100000, 'sdk-cli'), hit(T + H, T + 4 * H), hit(T + 2 * H, T + 4 * H), hit(T + H, T + 90 * H, 'seven_day'), call('3', T + 3 * H, 100000)), read('agent-b', ask(T), call('4', T + 3 * H, 1000))]
  const side = build(records).claude, hits = records.flatMap(r => r.hits), calls = side.priced.flatMap(c => c.calls), before = calls.map(c => [c.cost, ...c.dollars])
  assert.equal(hits.length, 2)
  assert.deepEqual(calls.map(c => c.by).sort(), ['agent', 'chat', 'chat', 'print'])
  const quota = quotaOf(side, hits, 'claude_max')
  assert.equal(quota.hits.length, 1) // the second refusal is the same window
  convert(side, quota)
  const units = id => calls.find(c => c.id === 'a/' + id).cost
  near(units(1) + units(2), 100)
  near(units(2), 1.5 * units(1))
  near(units(3), units(1))
  for (const c of calls) near(c.dollars.reduce((a, b) => a + b), c.cost)
  convert(side, null)
  assert.deepEqual(calls.map(c => [c.cost, ...c.dollars]), before)
})

test('One odd window does not move the middle, and without hits only Pro has a value', () => {
  const lines = [100000, 5000, 110000, 90000].flatMap((n, i) => [call('c' + i, T + i * 24 * H, n), hit(T + i * 24 * H + 1000, T + i * 24 * H + 4 * H)])
  const records = [read('a', ask(T), ...lines)], side = build(records).claude, quota = quotaOf(side, records[0].hits, 'claude_pro')
  near(quota.at(T), quota.hits[0].per)
  assert.equal(quotaOf(side, [], 'claude_max'), null)
  assert.ok(quotaOf(side, [], 'claude_pro').at(T) > 0)
})

test('Ranges replace quota amounts only', () => {
  unit.quota = true
  const s = `A $5 prompt, ${usd(1000)}, ${usd(0)}`
  unit.quota = false
  assert.equal(ranged(s), 'A $5 prompt, 450–1,550, 0')
  assert.equal(usd(5), '$5.00')
})
