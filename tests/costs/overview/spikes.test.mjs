// Checks the cost spikes: which items are spikes, and that no dollar is lost or counted twice at any level.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as fc from 'fast-check'
import { overview } from '../../../costs/overview/data.mjs'
import { factsOf, typicalOf } from '../../../page/overview/sections/spikes/spike-facts.mjs'
import { whyOf } from '../../../costs/overview/why.mjs'
import { conversations, readAll } from '../../tools/invent.mjs'

const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${why}: ${a} is not ${b}`)
const sum = (list, f) => list.reduce((t, x) => t + f(x), 0)

test('Every level adds up to the total, and exactly the items at 5x the average or more are spikes.', async () => {
  await fc.assert(fc.property(conversations, list => {
    for (const [tool, side] of Object.entries(overview(readAll(list)))) {
      for (const c of side.spikes?.talks.flatMap(t => t.calls) ?? []) {
        const { text, cost } = whyOf(c, tool)
        assert.ok(cost >= 0 && cost <= c.cost * (1 + 1e-9), `${text}: ${cost} of ${c.cost}`)
        assert.doesNotMatch(text, /undefined|NaN|null/)
      }
      if (!side.total) continue
      const { total, levels } = side.spikes
      near(total, side.total, 'total')
      near(sum(Object.values(side.effort).flatMap(Object.values).flatMap(Object.values), v => v), side.total, 'effort')
      for (const l of levels) {
        near(l.line, 5 * total / l.all, l.level + ' line')
        near(l.cost, sum(l.spikes, x => x.cost), l.level + ' spikes')
        assert.ok(l.spikes.every(x => x.cost >= l.line))
        // Each spike has one column. No other column reaches the line.
        assert.deepEqual(l.cols.map(c => c[1]).filter(r => r != null).sort((a, b) => a - b), l.spikes.map((_, i) => i))
        assert.ok(l.cols.every(([cost, rank]) => rank == null ? cost < l.line : cost === l.spikes[rank].cost))
        near(sum(l.sorts, s => s[2]), l.cost, l.level + ' kinds')
        assert.equal(sum(l.sorts, s => s[1]), l.spikes.length)
        if (l.size === 1) near(sum(l.cols, c => c[0]), total, l.level + ' columns')
        for (const x of l.spikes) { near(sum(l.kinds(x), v => v), x.cost, 'anatomy'); assert.doesNotMatch(JSON.stringify(factsOf(l, x, tool)), /undefined|NaN/) }
      }
      const [projects, talks, prompts, calls] = levels.map(l => l.all)
      assert.ok(projects <= talks && talks <= prompts && prompts <= calls)
    }
  }), { numRuns: 500 })
})

test('A spike after a pause shows the pause, its prompt and the re-written cache.', () => {
  const at = m => Date.UTC(2026, 0, 1) + m * 60000, prompts = [{ line: 1, text: 'Plan the garden', from: 'you' }, { line: 9, text: 'Now the fence', from: 'you' }]
  const call = (i, minute, prompt, write, read) => ({ key: 'c' + i, line: i, model: 'claude-opus-5-6', time: at(minute), prompt, searches: 0, events: [], results: [], did: '',
    tokens: { cacheRead: read, cacheWrite5m: 0, cacheWrite1h: write, input: 0, output: 1 } })
  const calls = [call(0, 0, 0, 400, 0), ...Array.from({ length: 10 }, (_, i) => call(i + 1, i + 1, 0, 1, 400 + i)), call(11, 200, 1, 400000, 0)]
  const { spikes } = overview([{ tool: 'claude', file: '/a/one.jsonl', session: 'one', title: 'Garden', cwd: '/work/garden', start: at(0), end: at(200), calls, prompts, own: null, damaged: [] }]).claude
  const l = spikes.levels.find(l => l.level === 'Calls')
  assert.equal(l.spikes.length, 1)
  assert.equal(l.spikes[0].name, 'Call 12')
  assert.deepEqual(factsOf(l, l.spikes[0], 'claude'), [['Why', '400,000 tokens of new text were added. The trace doesn’t show what most of it was'], ['First prompt', 'Plan the garden'], ['Prompt before it', 'Now the fence']])
  assert.ok(l.kinds(l.spikes[0])[2] > 0, 'part of it is a 1h re-write')
})

test('What stands beside the call spikes: the middle one, the late ones and the reason for each.', () => {
  // 40 small calls a minute apart, then three spikes: 70 minutes later, 6 minutes later and 1 minute later.
  const minutes = [...Array(40).keys(), 109, 115, 116], outputs = [...Array(40).fill(1), 100000, 300000, 150000], start = Date.UTC(2026, 0, 1)
  const calls = minutes.map((m, i) => ({ key: 'c' + i, line: i, model: 'claude-opus-5-6', time: start + m * 60000, prompt: 0, searches: 0, events: [], results: [], did: '', tokens: { cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, input: 0, output: outputs[i] } }))
  const { levels } = overview([{ tool: 'claude', file: '/a/one.jsonl', session: 'one', title: 'Garden', cwd: '/work/garden', start, end: start, calls, prompts: [{ line: 1, text: 'Plan the garden', from: 'you' }], own: null, damaged: [] }]).claude.spikes
  const [projects, , , l] = levels
  assert.deepEqual(typicalOf(l), [['Typical call spike', '$3.00, half cost more and half less'], ['After an hour or more without a call', '1 of 3 spikes, $2.00']])
  assert.deepEqual(l.spikes.map(x => [x.cost, factsOf(l, x, 'claude')[0][1]]), [[6, 'Claude wrote 300,000 tokens, its thinking included'], [3, 'Claude wrote 150,000 tokens, its thinking included'], [2, 'Claude wrote 100,000 tokens, its thinking included']])
  assert.deepEqual(factsOf(projects, projects.shown[0], 'claude')[1], ['Conversations that are spikes', '0 of 1, $0.00'])
})

test('A conversation has the calls of its subagent in the order they happened, each with its own tokens.', () => {
  const call = (key, minute, tokens) => ({ key, line: 2, model: 'claude-opus-5-6', time: Date.UTC(2026, 0, 1, 0, minute), prompt: 0, searches: 0, events: [], results: [], did: '', tokens: { cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, input: 0, output: 0, ...tokens } })
  const file = (name, start, calls, from) => ({ tool: 'claude', file: `/a/${name}.jsonl`, session: 'one', title: name, cwd: '/work/garden', start: Date.UTC(2026, 0, 1, 0, start), end: 0, calls, prompts: [{ line: 1, time: Date.UTC(2026, 0, 1, 0, start), text: name, from }], own: null, damaged: [] })
  const { talks } = overview([file('one', 0, [call('a', 0, { output: 10 }), call('c', 9, { cacheWrite5m: 300, cacheWrite1h: 40, cacheRead: 5 })], 'you'), file('agent-x', 1, [call('b', 4, { input: 7 })], 'agent')]).claude.spikes
  assert.equal(talks.length, 1)
  assert.deepEqual(talks[0].calls.map(c => [c.raw.time / 60000 % 60, c.gap, c.tokens]), [[0, 0, [0, 0, 0, 10]], [4, 240, [0, 0, 7, 0]], [9, 300, [5, 340, 0, 0]]])
})

test('A cache that is written again before it expired is no re-write.', () => {
  const call = (id, minute, write, read) => ({ key: id, line: minute + 2, model: 'claude-opus-5-6', time: Date.UTC(2026, 0, 1, 0, minute), prompt: 0, searches: 0, events: [], results: [], did: '', tokens: { cacheRead: read, cacheWrite5m: 0, cacheWrite1h: write, input: 0, output: 0 } })
  // 59 minutes later only 100,000 of the 400,000 tokens are read. The other writes are new to the cache, whatever the reason.
  const { split } = overview([{ tool: 'claude', file: '/a/one.jsonl', session: 'one', title: 'Garden', cwd: '/work/garden', start: 0, end: 0, calls: [call('a', 0, 400000, 0), call('b', 59, 300000, 100000)], prompts: [{ line: 1, text: 'Plan the garden', from: 'you' }], own: null, damaged: [] }]).claude
  const { write, exp1h, exp5m } = split['claude-opus-5-6']
  near(write, 700000 * 8 / 1e6, 'cache write')
  assert.deepEqual([exp1h, exp5m], [0, 0])
})

test('Codex: input sent before and sent again after more than 30 minutes is re-sent, a shorter pause or a compaction is not.', () => {
  const at = m => Date.UTC(2026, 0, 1) + m * 60000, prompts = [{ line: 1, text: 'Plan the garden', from: 'you' }]
  const resent = (minutes, events = []) => {
    const call = (i, minute, read, input, events) => ({ key: 'c' + i, line: i, model: 'gpt-6.3-astra', time: at(minute), prompt: 0, searches: 0, events, results: [], did: '', tokens: { cacheRead: read, cacheWrite5m: 0, cacheWrite1h: 0, input, output: 0 } })
    // The first call sends 100,000 tokens. The second reads 10,000 of them from the cache and sends 90,000 again, with 5,000 new.
    const { split, spikes } = overview([{ tool: 'codex', file: '/a/one.jsonl', session: 'one', title: 'Garden', cwd: '/work/garden', start: at(0), end: at(minutes), calls: [call(0, 0, 0, 100000, []), call(1, minutes, 10000, 95000, events)], prompts, own: null, damaged: [] }]).codex
    const { input, resent } = split['gpt-6.3-astra'], calls = spikes.levels[3]
    near(input + resent, 195000 * 8 / 1e6, 'all input')
    // Nothing is a spike here, so the page lists the calls themselves.
    assert.equal(calls.spikes.length, 0)
    assert.equal(calls.shown.length, 2)
    return resent
  }
  near(resent(31), 90000 * 8 / 1e6, 'after 31 minutes')
  assert.equal(resent(30), 0)
  assert.equal(resent(31, [{ line: 2, text: 'The conversation was compacted' }]), 0)
})
