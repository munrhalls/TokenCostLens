// The time slice: a part of the time holds exactly its calls, each with the same facts as in the whole. And the peak day and hour.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as fc from 'fast-check'
import { overview, peakDay, peakHour } from '../../../costs/overview/data.mjs'
import { conversations, readAll } from '../../tools/invent.mjs'

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`)

test('Any cuts through the time add up to the whole, and a call keeps its number, prompts, call before and cost.', async () => {
  await fc.assert(fc.property(conversations, fc.array(fc.nat(1000), { minLength: 1, maxLength: 3 }), (list, cuts) => {
    const records = readAll(list)
    for (const [tool, side] of Object.entries(overview(records))) {
      if (!side.calls.length) continue
      const times = side.calls.map(c => c.time), from = Math.min(...times), to = Math.max(...times) + 1
      const edges = [from, ...cuts.map(c => Math.round(from + (to - from) * c / 1000)).sort((a, b) => a - b), to]
      const whole = new Map(side.spikes.talks.flatMap(t => t.calls.map(c => [c.raw.id, c])))
      for (const { calls } of side.spikes.talks) assert.deepEqual(calls.map(c => c.number), calls.map((c, i) => i + 1))
      const parts = edges.slice(1).map((end, i) => [edges[i], end, overview(records, { from: edges[i], to: end })[tool]])
      close(parts.reduce((t, [, , p]) => t + p.total, 0), side.total)
      assert.equal(parts.reduce((t, [, , p]) => t + p.calls.length, 0), side.calls.length)
      for (const [a, b, part] of parts) for (const talk of part.spikes.talks) talk.calls.forEach((c, i) => {
        const w = whole.get(c.raw.id), facts = x => [x.number, x.prior?.raw.id, x.gap, x.talk.first.text, x.prompt.text, x.prompt.index]
        assert.ok(c.time >= a && c.time < b)
        assert.equal(c.index, i)
        assert.deepEqual(facts(c), facts(w))
        c.kinds.forEach((v, k) => close(v, w.kinds[k]))
      })
    }
  }), { numRuns: 300 })
})

test('No peaks from missing prices, missing times or a single burst', () => {
  const time = +new Date(2026, 2, 1, 23, 55)
  const calls = [{ cost: 50 }, { time: time - 86400000, cost: null }, { time, cost: 2 }]
  assert.equal(peakDay(calls), null)
  assert.equal(peakHour(calls), null)
  calls.push({ time: time + 600000, cost: 1 })
  assert.equal(peakHour(calls), null)
  assert.equal(peakDay(calls).cost, 2)
  assert.equal(peakDay(calls, { from: time, to: time + 3600000 }), null)
})

test('Rolling hour agrees with exhaustive search and opens the same total inside the range', async () => {
  const hour = 3600000, from = 100000000, to = from + 4 * hour
  await fc.assert(fc.property(fc.array(fc.record({ time: fc.integer({ min: from - hour, max: to + hour }), cost: fc.integer({ min: 1, max: 100 }) })), calls => {
    const active = calls.filter(c => c.time >= from && c.time < to)
    const best = peakHour(calls, { from, to }, to)
    const times = active.map(c => c.time)
    if (Math.max(...times) - Math.min(...times) < hour) return assert.equal(best, null)
    const total = start => active.reduce((s, c) => s + (c.time >= start && c.time < start + hour ? c.cost : 0), 0)
    assert.ok(best.from >= from && best.to <= to)
    assert.equal(best.to - best.from, hour)
    assert.equal(best.cost, Math.max(...times.map(total)))
    assert.equal(best.cost, total(best.from))
  }), { numRuns: 500 })
})
