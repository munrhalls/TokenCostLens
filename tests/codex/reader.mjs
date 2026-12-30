import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from '../../costs.mjs'
import { call, prompt, trace } from './trace.mjs'

test('A resumed trace keeps the original project and user even if another session header follows.', () => {
  const record = trace([
    { type: 'session_meta', payload: { cwd: '/garden', thread_source: 'user' } },
    { type: 'session_meta', payload: { cwd: '/shop', thread_source: 'subagent' } },
    prompt('a', 'Plant')
  ])
  assert.equal(record.cwd, '/garden')
  assert.equal(record.prompts[0].from, 'you')
})

test('Calls without response IDs stay separate, even with identical usage.', () => {
  const usage = { input_tokens: 0, output_tokens: 1000 }
  const record = trace([prompt('a', 'Compare'), call('a', undefined, usage), call('a', undefined, usage)])
  const { calls, total } = build([record]).codex
  assert.deepEqual(calls.map(c => c.line), [2, 3])
  assert.equal(total, 0.08)
})

test('A later usage update corrects the cost without moving the call to the next prompt.', () => {
  const record = trace([
    prompt('a', 'Plant'), call('a', 'one', { input_tokens: 0, output_tokens: 1 }),
    prompt('b', 'Water'), call('a', 'one', { input_tokens: 0, output_tokens: 1000 })
  ])
  const { calls } = build([record]).codex
  assert.deepEqual(calls.map(c => [c.line, c.prompt.text, c.cost]), [[4, 'Plant', 0.04]])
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

test('A subagent reply cannot replace an encrypted request or make its cost look attributable.', () => {
  const message = (recipient, content) => ({ type: 'response_item', payload: { type: 'agent_message', recipient, content } })
  const record = trace([
    { type: 'session_meta', payload: { thread_source: 'subagent' } },
    message('/root/helper', [{ type: 'input_text', text: 'Previous request' }]),
    message('/root/helper', [{ type: 'encrypted_content', encrypted_content: 'hidden' }]),
    message('/root', [{ type: 'input_text', text: 'Reply' }]),
    call('a', 'one', { input_tokens: 0, output_tokens: 1000 })
  ])
  const { total, incomplete } = build([record]).codex
  assert.equal(total, 0)
  assert.deepEqual(incomplete.noPrompt.map(c => c.cost), [0.04])
})
