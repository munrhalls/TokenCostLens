import assert from 'node:assert/strict'
import test from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { overview } from '../../page/overview/data.mjs'
import { call, prompt, trace } from './trace.mjs'

// Codex can write usage before the first user message of a turn, or compact in a turn of its own.
for (const next of ['b', 'c']) {
  const scenario = next === 'b' ? 'before a same-turn prompt' : 'in a turn without a prompt'
  test('Codex keeps all costs when compacting ' + scenario, async t => {
    const usage = output_tokens => ({ input_tokens: 0, output_tokens })
    const record = trace([
      prompt('a', 'Earlier'), call('a', 'one', usage(1000)),
      { type: 'event_msg', payload: { type: 'task_started', turn_id: 'b' } },
      call('b', 'two', usage(2000)), { type: 'compacted', payload: {} },
      prompt(next, 'Later'), call(next, 'three', usage(3000))
    ])
    const side = overview([record]).codex
    assert.equal(side.total, 0.24)
    assert.deepEqual(record.calls.map(c => c.turn), ['a', 'b', next])
    const rows = side.prompts.map(p => [p.name, p.cost])
    // Only the observed misattribution is pending. Missing rows or changed amounts must fail.
    const known = next === 'b'
      ? [['Earlier', 0.20], ['Earlier', 0.04]]
      : [['Later', 0.12], ['Earlier', 0.08], ['Earlier', 0.04]]
    await t.test('Each prompt gets only its own turn', t => {
      if (isDeepStrictEqual(rows, known)) t.todo('Compaction still uses the previous prompt')
      assert.deepEqual(rows, [['Later', next === 'b' ? 0.20 : 0.12], ['Earlier', 0.04]])
    })
  })
}

test('The overview includes priced calls without prompts and lists reviewer calls without a price.', () => {
  const usage = { input_tokens: 0, output_tokens: 1000 }
  const first = '2026-12-01T10:00:00Z', later = '2026-12-01T11:00:00Z'
  const record = trace([
    { ...call('a', 'early', usage), timestamp: first },
    prompt('b', 'Compare'),
    { ...call('b', 'priced', { ...usage, output_tokens: 2000 }), timestamp: later }
  ])
  const review = trace([
    { type: 'session_meta', payload: { thread_source: 'guardian_review' } },
    { ...call('c', 'review', usage, 'codex-auto-review'), timestamp: first }
  ], 'review.jsonl')
  const records = [record, review]
  const side = overview(records).codex
  assert.equal(side.total, 0.12)
  assert.equal(side.unpriced, '1 reviewer call not priced')
  const listed = side => side.incomplete.map(g => [g.kind, g.number, g.cost ?? g.count, g.counted, g.items.map(x => x.name)])
  assert.deepEqual(listed(side), [
    ['noPrice', 1, 1000, false, ['Conversation without a title']],
    ['noPrompt', 1, 0.04, true, ['Compare']]
  ])

  const firstHour = overview(records, { from: Date.parse(first), to: Date.parse(later) }).codex
  const nextHour = overview(records, { from: Date.parse(later), to: Date.parse('2026-12-01T12:00:00Z') }).codex
  assert.deepEqual(listed(firstHour), listed(side))
  assert.equal(nextHour.total, 0.08)
  assert.deepEqual(nextHour.incomplete, [])
})

test('After compaction, fresh input is not classified as re-sent after a long pause.', () => {
  const usage = { input_tokens: 1000, output_tokens: 0 }
  const record = trace([
    prompt('a', 'Compare'),
    { ...call('a', 'one', usage), timestamp: '2026-12-01T10:00:00Z' },
    { type: 'compacted', payload: {} },
    { ...call('a', 'two', usage), timestamp: '2026-12-01T10:31:00Z' }
  ])
  const { input, resent } = overview([record]).codex.split['gpt-6.3-astra']
  assert.equal(input, 0.016)
  assert.equal(resent, 0)
})

test('Two sessions in one project stay separate when a helper runs in the first.', () => {
  const request = (session_id, turn, output_tokens, root_turn_id = turn) => {
    const row = call(turn, turn, { input_tokens: 0, output_tokens })
    return { ...row, payload: { ...row.payload, session_id, root_turn_id } }
  }
  const user = { type: 'session_meta', payload: { cwd: '/garden', thread_source: 'user' } }
  const first = trace([user, prompt('a', 'Plant'), request('one', 'a', 1000)], 'one.jsonl')
  const second = trace([user, prompt('b', 'Water'), request('two', 'b', 2000)], 'two.jsonl')
  const helper = trace([
    { type: 'session_meta', payload: { cwd: '/garden', thread_source: 'subagent' } },
    { type: 'turn_context', payload: { turn_id: 'h', effort: 'low' } },
    request('one', 'h', 3000, 'a')
  ], 'helper.jsonl')

  const side = overview([second, helper, first]).codex
  const expected = [['Plant', 0.16], ['Water', 0.08]]
  assert.deepEqual(side.conversations.map(c => [c.name, c.cost]), expected)
  assert.deepEqual(side.prompts.map(p => [p.name, p.cost]), expected)
  assert.equal(side.effort.low['gpt-6.3-astra'].output, 0.12)
})

test('Reviews without a price are listed under the conversation they reviewed, the most tokens first.', () => {
  const inSession = (row, session_id) => ({ ...row, payload: { ...row.payload, session_id } }), usage = output_tokens => ({ input_tokens: 0, output_tokens })
  const main = trace([prompt('a', 'Plant'), inSession(call('a', 'one', usage(1000)), 's1')], 'plant.jsonl')
  const reviews = [['r1', 's1', 300], ['r2', 's1', 400], ['r3', 's2', 500]].map(([id, session, tokens]) => trace([inSession(call(id, id, usage(tokens), 'codex-auto-review'), session)], id + '.jsonl'))
  const [gap] = overview([main, ...reviews]).codex.incomplete
  assert.equal(gap.reviews, true)
  assert.deepEqual(gap.items.map(x => [x.name, x.calls, x.count, x.file]), [['Plant', 2, 700, 'r2.jsonl'], ['Conversation without a title', 1, 500, 'r3.jsonl']])
})
