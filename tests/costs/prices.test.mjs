// The price list and its history. A new price counts from the moment it was read, and never changes an earlier call.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as fc from 'fast-check'
import { readClaude, readOpenai, update } from '../../.github/read-prices.mjs'
import { build, price, priceNews } from '../../costs/costs.mjs'
import { list, refresh, valid } from '../../costs/prices.mjs'
import { conversations, MODELS, readAll } from '../tools/invent.mjs'

const NOW = '2027-02-03T14:17:00.000Z', at = Date.parse(NOW), OPUS = 'claude-opus-5-6'
const shipped = structuredClone(list), fresh = () => structuredClone(shipped)
const cost = (model, time, more) => price({ model, time, tokens: { cacheRead: 150000, cacheWrite5m: 10000, cacheWrite1h: 0, input: 5000, output: 2000 }, ...more }).cost
const served = l => 'data:application/json,' + encodeURIComponent(JSON.stringify(l))
const reset = () => Object.assign(list, fresh())
// Both pages as they would look with exactly the prices in the list.
const usd = v => v === null ? '-' : '$' + v
const row = cells => '| ' + cells.join(' | ') + ' |'
function pages(l) {
  const all = Object.entries(l.models).map(([n, rows]) => [n, rows.at(-1)]), claude = all.filter(([n]) => n.startsWith('claude')), gpt = all.filter(([n]) => !n.startsWith('claude'))
  const title = n => n.replace(/^claude-(\w)(\w+)-(\d+)(?:-(\d+))?$/, (_, a, b, c, d) => `Claude ${a.toUpperCase()}${b} ${c}${d ? '.' + d : ''}`)
  const text = r => [r[3], r[4], r[0], r[1], r[2]].map(usd), long = r => r.rates.map((v, i) => v === null || !r.long ? null : v * [2, 2, 2, 2, 1.5][i])
  return {
    claude: ['## Model pricing', '| Model | Base input tokens | 5m cache writes | 1h cache writes | Cache hits and refreshes | Output tokens |', '| :-- |',
      ...claude.map(([n, { rates: r }]) => row([title(n), ...[r[3], r[1], r[2], r[0], r[4]].map(v => usd(v) + ' / MTok')])),
      '', '### Fast mode pricing', '| Model | Input | Output |', '| -- |', ...claude.filter(([, r]) => r.fast).map(([n, r]) => row([title(n), `$${r.rates[3] * 2} USD / MTok`, `$${r.rates[4] * 2} USD / MTok`])), ''].join('\n'),
    codex: ['### Standard pricing data', '| Model | Short context input | Short context output | Short context cached input | Short context 30m write | Short context 12h write | Long context input | Long context output | Long context cached input | Long context 30m write | Long context 12h write |', '| -- |',
      ...gpt.filter(([, r]) => r.long).map(([n, r]) => row([n, ...text(r.rates), ...text(long(r))])),
      '', '| Model | Input | Output | Cached input |', '| -- |', ...gpt.filter(([, r]) => r.long === undefined).map(([n, r]) => row([n, ...text(r.rates).slice(0, 3)])),
      '', '<a id="specialized-models"></a>', '| Category | Model | Input | Output | Cached input | 30m write | 12h write |', '| -- |',
      ...gpt.filter(([, r]) => r.long === false).flatMap(([n, r]) => [row(['Special', n + ' (short context)', ...text(r.rates)]), row(['Special', n + ' (long context)', '-', '-', '-', '-', '-'])]), ''].join('\n'),
  }
}
const run = (l, { claude, codex }) => update(l, { claude: readClaude(claude), codex: readOpenai(codex) }, NOW)

test('Pages without a change add nothing but the time of the check.', () => {
  const l = fresh()
  assert.deepEqual(run(l, pages(shipped)), [])
  assert.deepEqual(l, { ...shipped, checked: NOW })
})

// Random logs, then up to 4 price changes in a row, at random moments and also exactly at a call. After each change every call before it
// must cost the same to the last digit, and every call after it must cost what a list with only the new prices says.
test('No price change, however many, ever changes the cost of an earlier call.', async t => {
  t.after(reset)
  const YEAR = 365 * 86400000, names = Object.keys(shipped.models).filter(n => [...MODELS.claude, ...MODELS.codex].some(m => m.startsWith(n)))
  const change = fc.record({ call: fc.nat(), late: fc.constantFrom(0, 1, 3600000), models: fc.subarray(names, { minLength: 1 }), by: fc.constantFrom(.5, .75, 1.25, 3), fast: fc.boolean() })
  const costs = records => { const x = build(records); return new Map([x.claude, x.codex].flatMap(s => [...s.calls, ...s.incomplete.noPrompt, ...s.incomplete.noPrice]).map(c => [c.id, c])) }
  let earlier = 0, later = 0
  await fc.assert(fc.property(conversations, fc.array(change, { minLength: 1, maxLength: 4 }), (talks, changes) => {
    reset()
    const records = readAll(talks)
    for (const r of records) for (const c of r.calls) c.time += YEAR // the invented calls are from before the first list
    const times = records.flatMap(r => r.calls.map(c => c.time))
    if (!times.length) return
    const moments = [...new Set(changes.map(c => times[c.call % times.length] + c.late))].sort((a, b) => a - b)
    moments.forEach((moment, i) => {
      const { models, by, fast } = changes[i], before = costs(records), pages = { claude: new Map(), codex: new Map() }
      for (const [n, rows] of Object.entries(list.models)) {
        const row = structuredClone(rows.at(-1))
        delete row.read
        if (models.includes(n)) row.rates = row.rates.map(r => r === null ? null : r * by)
        if (models.includes(n) && n.startsWith('claude')) fast ? row.fast = true : delete row.fast
        pages[n.startsWith('claude') ? 'claude' : 'codex'].set(n, row)
      }
      update(list, pages, new Date(moment).toISOString())
      const after = costs(records), kept = list.models
      list.models = Object.fromEntries(Object.entries(kept).map(([n, rows]) => [n, rows.slice(-1)]))
      const only = costs(records)
      list.models = kept
      assert.equal(after.size, before.size)
      for (const [id, c] of after) {
        if (c.time < moment) { earlier++; assert.deepEqual([c.cost, c.rates, c.notes, c.priceRead], [before.get(id).cost, before.get(id).rates, before.get(id).notes, before.get(id).priceRead], 'an earlier call changed') }
        else { later++; assert.equal(c.cost, only.get(id).cost, 'a later call has an old price') }
      }
    })
  }), { numRuns: 500, seed: 20261230 })
  assert.ok(earlier > 1000 && later > 1000, `too few calls compared: ${earlier} earlier, ${later} later`)
})

test('A list whose old prices were touched is never saved.', () => {
  const l = fresh(), found = { claude: readClaude(pages(shipped).claude), codex: readOpenai(pages(shipped).codex) }, get = found.codex.get.bind(found.codex)
  // Something edits an old row while the pages are compared.
  found.codex.get = n => { l.models[OPUS][0].rates[4] = 21; return get(n) }
  found.codex.has = n => { l.models[OPUS][0].rates[4] = 21; return Map.prototype.has.call(found.codex, n) }
  assert.throws(() => update(l, found, NOW), /An earlier price changed: claude-opus-5-6/)
})

test('A new price counts from the moment it was read. No earlier call changes, and no other model.', async t => {
  t.after(reset)
  const times = [undefined, 0, Date.parse('2026-11-01'), at - 1], names = Object.keys(shipped.models)
  const everything = when => names.map(n => [n, ...when.map(time => cost(n, time))])
  const before = everything(times), others = everything([at, at + 1]).filter(([n]) => n !== OPUS)
  const changed = fresh(), l = fresh()
  changed.models[OPUS][0].rates = [.1, 2.5, 4, 2, 10]
  assert.deepEqual(run(l, pages(changed)), [OPUS])
  assert.equal(priceNews('claude').changed, undefined)
  await refresh(served(l))
  assert.deepEqual(everything(times), before)
  assert.deepEqual(everything([at, at + 1]).filter(([n]) => n !== OPUS), others)
  for (const time of [at, at + 1]) assert.ok(Math.abs(cost(OPUS, time) - cost(OPUS, at - 1) / 2) < 1e-12)
  const { fresh: loaded, changed: when, models } = priceNews('claude')
  assert.deepEqual([loaded, when, models], [true, NOW, [OPUS]])
  assert.equal(priceNews('codex').changed, undefined)
  // The next check finds the same price and adds no second row.
  assert.deepEqual(run(l, pages(changed)), [])
})

test('A fast mode that gets a price, or loses it, leaves earlier calls as they were.', async t => {
  t.after(reset)
  const l = fresh(), changed = fresh(), fast = { speed: 'fast' }, old = cost(OPUS, at - 1, fast)
  delete changed.models[OPUS][0].fast
  changed.models['claude-opus-4-8'][0].fast = true
  run(l, pages(changed))
  await refresh(served(l))
  assert.equal(cost(OPUS, at - 1, fast), old)
  assert.equal(cost(OPUS, at, fast), null)
  assert.equal(cost('claude-opus-4-8', at - 1, fast), null)
  assert.ok(cost('claude-opus-4-8', at, fast) > 0)
})

test('The first price of a new model also counts for its earlier calls, and is no price change.', async t => {
  t.after(reset)
  const l = fresh(), changed = fresh()
  changed.models['claude-opus-7'] = [{ read: NOW, rates: [.4, 5, 8, 4, 20] }]
  assert.equal(cost('claude-opus-7', at - 1), null)
  assert.deepEqual(run(l, pages(changed)), ['claude-opus-7'])
  await refresh(served(l))
  assert.ok(cost('claude-opus-7', at - 1) > 0)
  assert.equal(cost('claude-opus-7', at - 1), cost('claude-opus-7', at + 1))
  assert.equal(priceNews('claude').changed, undefined)
})

test('A page that looks different stops the check.', () => {
  const good = pages(shipped), odd = [
    ['another layout', p => { p.claude = p.claude.replace('Base input tokens', 'Input') }],
    ['half a page', p => { p.codex = p.codex.slice(0, 1500) }],
    ['a row cut off', p => { p.claude = p.claude.slice(0, p.claude.indexOf('Claude Opus 4.8') + 25) }],
    ['a price that is no number', p => { p.claude = p.claude.replace('$4 / MTok', 'Contact us') }],
    ['a price 10 times as high', p => { p.codex = p.codex.replace('| gpt-4.1 | $2 |', '| gpt-4.1 | $20 |') }],
    ['another rule for fast mode', p => { p.claude = p.claude.replace('$8 USD', '$12 USD') }],
    ['another rule for long prompts', p => { p.codex = p.codex.replace('$60 |', '$80 |') }],
    ['most models gone', p => { p.claude = p.claude.split('\n').filter(l => !/^\| Claude (Opus|Sonnet|Fable)/.test(l)).join('\n') }],
  ]
  for (const [what, change] of odd) {
    const p = { ...good }
    change(p)
    assert.notDeepEqual(p, good, what)
    assert.throws(() => run(fresh(), p), what)
  }
})

test('Offline, or with an odd answer, the app keeps the prices it has.', async t => {
  t.after(reset)
  const without = fresh(), negative = fresh(), older = fresh()
  delete without.models[OPUS]
  negative.models[OPUS][0].rates[0] = -1
  for (const from of ['http://127.0.0.1:1/', 'data:application/json,{"checked":', 'data:application/json,{}', 'data:application/json,null', served(without), served(negative)]) {
    await refresh(from)
    assert.deepEqual(list, { ...shipped, fresh: false }, from.slice(0, 60))
  }
  older.checked = '2026-12-01T00:00:00.000Z'
  await refresh(served(older))
  assert.equal(list.checked, shipped.checked)
  assert.ok(valid(shipped))
  assert.equal(price({ model: 'constructor', tokens: {} }).cost, null)
})
