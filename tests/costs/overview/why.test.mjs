// The reason shown for an expensive call, from the lines of a trace to the sentence. The lines have the form Claude Code writes; the words are invented.
import assert from 'node:assert/strict'
import test from 'node:test'
import { overview } from '../../../costs/overview/data.mjs'
import { whyOf } from '../../../costs/overview/why.mjs'
import { readClaude } from '../../../read/read-claude.mjs'
import { call as codexCall, prompt as codexPrompt, trace } from '../../tools/codex-trace.mjs'

const at = minute => new Date(Date.UTC(2026, 0, 1) + minute * 60000).toISOString()
const call = (id, minute, usage, content = [], model = 'claude-opus-5-6') => ({ type: 'assistant', timestamp: at(minute), requestId: id, message: { id, model, content,
  usage: { cache_read_input_tokens: 0, input_tokens: 0, output_tokens: 0, cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: 0 }, ...usage } } })
const write = n => ({ cache_creation: { ephemeral_1h_input_tokens: n, ephemeral_5m_input_tokens: 0 } })
const use = (id, name, input) => ({ type: 'tool_use', id, name, input })
const user = (content, more) => ({ type: 'user', timestamp: at(0), message: { role: 'user', content }, ...more })
const result = (id, content, more) => user([{ type: 'tool_result', tool_use_id: id, content }], more)
const image = (id, displayWidth, displayHeight) => result(id, [{ type: 'image', source: {} }], { toolUseResult: { file: { dimensions: { displayWidth, displayHeight } } } })

// The first call has 10,000 tokens in the cache and writes 100. What the second adds is on `usage`.
const why = (uses, between, usage, { minute = 1, output = 100, did = [], model } = {}) => {
  const lines = [user('Plan the garden', { promptSource: 'typed' }), call('a', 0, { ...write(10000), output_tokens: output }, uses), ...between, call('b', minute, { cache_read_input_tokens: 10000, ...usage }, did, model)]
  const { spikes } = overview([readClaude(lines.map(l => JSON.stringify(l)).join('\n'), '/a/one.jsonl')]).claude
  return whyOf(spikes.talks[0].calls[1], 'claude')
}
const read = (id, file) => use(id, 'Read', { file_path: '/work/garden/' + file })

test('The reason for an expensive call is its biggest cause, and none is claimed that the trace does not show.', () => {
  const two = [read('1', 'apples.md'), read('2', 'beans.md')]
  const cases = [
    ['one file', why([read('1', 'apples.md')], [result('1', 'x'.repeat(40000))], write(20100)), 'Claude read apples.md'],
    ['one of two files', why(two, [result('1', 'x'.repeat(4000)), result('2', 'x'.repeat(36000))], write(20100)), 'Claude read beans.md'],
    ['three files', why([...two, read('3', 'corn.md')], [result('1', 'x'.repeat(13000)), result('2', 'x'.repeat(14000)), result('3', 'x'.repeat(13000))], write(20100)), 'Claude read 3 results at once', 'beans.md'],
    // 1500 x 1000 / 750 = 2,000 tokens, 1500 x 1500 / 750 = 3,000.
    ['two images', why([read('1', 'a.png'), read('2', 'b.png')], [image('1', 1500, 1000), image('2', 1500, 1500)], write(5100)), 'Claude looked at 2 images at once', 'b.png'],
    ['a skill', why([use('1', 'Skill', { skill: 'prune' })], [result('1', 'Launching skill'), user([{ type: 'text', text: 'Base directory for this skill: /skills/prune\n' + 'x'.repeat(40000) }], { isMeta: true, sourceToolUseID: '1' })], write(20100)), 'Claude read the skill “prune”'],
    ['too few characters for the tokens', why([read('1', 'apples.md')], [result('1', 'x'.repeat(500))], write(20100)), 'Claude read one result, and 20,100 tokens of new text were added'],
    ['a pause', why([], [], { cache_read_input_tokens: 0, ...write(10100) }, { minute: 70 }), '1h 10min without a call: Claude’s stored copy of the conversation had expired, so it was saved again'],
    ['another model', why([], [], { cache_read_input_tokens: 0, ...write(10100) }, { model: 'claude-sonnet-5-5' }), 'The model changed from claude-opus-5-6 to claude-sonnet-5-5. Each model keeps its own stored copy, so the conversation was saved again'],
    ['its own long answer', why([], [], write(30000), { output: 29900 }), 'Claude’s own long answer just before, 29,900 tokens, was saved for the calls after it'],
    ['a file it wrote', why([], [], { output_tokens: 9000 }, { did: [use('9', 'Write', { file_path: '/work/garden/plan.md' })] }), 'Claude wrote plan.md: 9,000 tokens, its thinking included'],
  ]
  for (const [what, { text, biggest }, expected, top] of cases) assert.deepEqual([text, biggest], [expected, top], what)
})

test('The cost of what was read: images by their size, text by its length, and never more than the call added.', () => {
  // 7,000 tokens were added: an image of 3,000, and 4,000 of text in files of 9,000 and 3,000 characters. At $8 per million.
  const { result: r } = why([read('1', 'a.png'), read('2', 'long.md'), read('3', 'short.md')], [image('1', 1500, 1500), result('2', 'x'.repeat(9000)), result('3', 'x'.repeat(3000))], write(7100))
  assert.deepEqual([r.use.short, r.images, Math.round(r.tokens), +r.cost.toFixed(6)], ['long.md', { count: 1, tokens: 3000 }, 3000, 0.024])
  assert.ok(r.low < r.tokens && r.tokens < r.high && r.high <= r.added)
})

test('Codex: what it read, what it sent again after a pause, and its own long answer.', () => {
  // `input` holds the cached tokens too. The first call sends 10,000 tokens and answers with 100.
  const reason = (rows, usage, { minute = 1, output = 100 } = {}) => {
    const line = (row, m) => ({ timestamp: at(m), ...row })
    const record = trace([line(codexPrompt('t', [{ type: 'text', text: 'Plan the garden' }]), 0), line(codexCall('t', 'a', { input_tokens: 10000, output_tokens: output }), 0), ...rows.map(r => line(r, 0)), line(codexCall('t', 'b', { output_tokens: 0, ...usage }), minute)])
    return whyOf(overview([record]).codex.spikes.talks[0].calls[1], 'codex')
  }
  const command = [{ type: 'response_item', payload: { type: 'custom_tool_call', call_id: 'x', name: 'exec', input: 'text(await tools.exec_command({cmd:"cat beans.md"}))' } },
    { type: 'response_item', payload: { type: 'custom_tool_call_output', call_id: 'x', output: [{ type: 'input_text', text: 'x'.repeat(40000) }] } }]
  const cases = [
    [reason(command, { input_tokens: 30100, cached_input_tokens: 10000 }), 'Codex read the output of “cat beans.md”'],
    [reason([], { input_tokens: 10100 }, { minute: 70 }), '1h 10min without a call: Codex’s stored copy of the conversation had expired, so it was sent again at the full price'],
    [reason([], { input_tokens: 39900, cached_input_tokens: 10000 }, { output: 29900 }), 'Codex’s own long answer just before, 29,900 tokens, was sent back as input'],
  ]
  for (const [{ text }, expected] of cases) assert.equal(text, expected)
})

test('A first call without any tokens has a reason too.', () => {
  const { talks } = overview([readClaude(JSON.stringify(call('a', 0, {})), '/a/one.jsonl')]).claude.spikes
  assert.deepEqual(whyOf(talks[0].calls[0], 'claude'), { text: 'It cost nothing: the trace counts no tokens for it', cost: 0 })
})
