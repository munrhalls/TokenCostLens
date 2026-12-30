import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from '../costs.mjs'
import { overview } from '../page/overview/data.mjs'
import { readCodex } from '../read-codex.mjs'

const trace = rows => readCodex(rows.map(row => JSON.stringify(row)).join('\n'), 'example.jsonl')
const prompt = (turn_id, content) => ({
  type: 'event_msg', payload: { type: 'item_completed', turn_id, item: { type: 'UserMessage', content } }
})
const call = (turn_id, response_id, usage, model = 'gpt-6.3-astra') => ({
  type: 'token_usage_record', payload: { turn_id, root_turn_id: turn_id, response_id, model, usage }
})

test('Codex reports an unsupported count format with its version and no invented cost.', () => {
  const record = trace([
    { type: 'session_meta', payload: { cli_version: '0.1' } },
    { type: 'event_msg', payload: { type: 'token_count', info: { total: 5 } } }
  ])
  const { found, incomplete } = build([record]).codex
  assert.equal(found, 0)
  assert.deepEqual(incomplete.damaged.map(d => d.line), [2])
  assert.match(incomplete.damaged[0].reason, /0\.1/)
})

test('Codex rejects impossible token counts and keeps the next valid call.', () => {
  const record = trace([
    prompt('a', 'Compare'),
    call('a', 'bad', { input_tokens: 2, cached_input_tokens: 3, output_tokens: 1 }),
    call('a', 'good', { input_tokens: 0, output_tokens: 1 })
  ])
  const { calls, incomplete, found } = build([record]).codex
  assert.deepEqual(incomplete.damaged.map(d => d.line), [2])
  assert.deepEqual(calls.map(c => c.line), [3])
  assert.equal(found, 0.00004)
})

test('Codex counts cached input toward 272,000 tokens and charges long rates only above it.', () => {
  const usage = { input_tokens: 272000, cached_input_tokens: 260000, cache_write_input_tokens: 10000,
    output_tokens: 1000, reasoning_output_tokens: 500 }
  const over = { ...usage, input_tokens: 272001 }
  const record = trace([
    prompt('a', 'Compare'), call('a', 'at', usage), call('a', 'over', over),
    call('a', 'unsupported', over, 'gpt-5.6-cyber')
  ])
  const { calls, incomplete } = build([record]).codex
  // Cache read, write, fresh input and output per million: 0.4/10/8/40, then 0.8/20/16/60.
  assert.deepEqual(calls.map(c => c.cost), [0.26, 0.500016])
  assert.deepEqual(incomplete.noPrice.map(c => c.model), ['gpt-5.6-cyber'])
})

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
    // The later prompt owns its turn. A standalone compaction has no user prompt.
    const expected = next === 'b' ? 0.20 : 0.12
    await t.test('Each prompt gets only its own turn', { todo: 'Overview uses the previous prompt across turns' }, () => {
      assert.deepEqual(side.prompts.map(p => [p.name, p.cost]), [['Later', expected], ['Earlier', 0.04]])
    })
  })
}
