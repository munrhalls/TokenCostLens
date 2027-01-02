// The website cuts pictures out of a log before reading it. Nothing else may change: not a text, not a line number, not an amount.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readClaude } from '../../read/read-claude.mjs'
import { slim } from '../../site/open/slim.mjs'

const bytes = s => new TextEncoder().encode(s), picture = 'iVBORw0KGgo'.repeat(5000), long = 'żółw '.repeat(9000)
const usage = { input_tokens: 7, output_tokens: 500 }
const line = d => JSON.stringify({ timestamp: '2026-12-27T10:00:00Z', sessionId: 's', ...d })
const source = { type: 'base64', media_type: 'image/png', data: picture }

test('pictures go, everything around them stays on its own line', () => {
  const entry = { type: 'user', message: { content: [{ type: 'tool_result', content: [{ type: 'image', source }, { type: 'text', text: long }, { type: 'image', source }] }] }, toolUseResult: { file: { base64: picture } } }
  const expected = structuredClone(entry), [a, , b] = expected.message.content[0].content
  a.source.data = b.source.data = expected.toolUseResult.file.base64 = ''
  const text = ['{"a":1}', JSON.stringify(entry), '', '{"b":2}'].join('\n')
  assert.equal(slim(bytes(text)), ['{"a":1}', JSON.stringify(expected), '', '{"b":2}'].join('\n'))
})

test('a long text stays whole, also when it quotes a picture or stands under another key', () => {
  for (const d of [{ text: long }, { text: `"data":"${picture}"` }, { data: picture + '"' + picture }, { other: picture }, { data: 'short' }])
    assert.equal(slim(bytes(JSON.stringify(d))), JSON.stringify(d))
  const cutOff = `{"data":"${picture}\n{"b":2}`
  assert.equal(slim(bytes(cutOff)), cutOff)
})

test('the record of a log with pictures is the same', () => {
  const text = [
    line({ type: 'user', promptSource: 'typed', message: { content: [{ type: 'image', source }, { type: 'text', text: 'what is this?' }] } }),
    line({ type: 'assistant', requestId: 'r', message: { id: 'm', model: 'claude-opus-5-6', usage, content: [{ type: 'tool_use', id: 't', name: 'Read', input: { file_path: '/a.png' } }] } }),
    line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: [{ type: 'image', source }, { type: 'text', text: long }] }] }, toolUseResult: { file: { base64: picture } } }),
    line({ type: 'assistant', requestId: 'r2', message: { id: 'm2', model: 'claude-opus-5-6', usage, content: [] } }),
    '{"cut off',
  ].join('\n')
  const whole = readClaude(text, 'talk.jsonl')
  assert.equal(whole.calls.length, 2)
  assert.equal(whole.damaged.length, 1)
  assert.deepEqual(readClaude(slim(bytes(text)), 'talk.jsonl'), whole)
})
