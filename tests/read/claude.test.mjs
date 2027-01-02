// Which lines of a Claude Code trace are prompts: a call's cost belongs to the last one before it.
// The lines have the form Claude Code writes; only the words are invented.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readClaude } from '../../read/read-claude.mjs'

const trace = (...lines) => readClaude(lines.map(l => JSON.stringify(l)).join('\n'), '/a/one.jsonl')
const user = (content, more) => ({ type: 'user', message: { role: 'user', content }, ...more })
const typed = text => user(text, { promptSource: 'typed' })
const call = (model = 'claude-opus-5-6') => ({ type: 'assistant', requestId: 'r', message: { id: 'm', model, content: [], usage: { input_tokens: 1, output_tokens: 1 } } })
const command = name => user(`<command-name>${name}</command-name><command-args>now</command-args>`)

test('A call belongs to the last real prompt before it, and other lines are not prompts.', () => {
  const FIRST = ['Plant the apples', 'you']
  const cases = {
    'a typed prompt': [[typed('Water the beans')], ['Water the beans', 'you']],
    'a command': [[command('/deploy')], ['/deploy now', 'you']],
    'a message from another agent': [[user('Weigh the carrots', { isMeta: true, origin: { kind: 'peer' }, promptSource: 'system' })], ['Weigh the carrots', 'agent']],
    'a prompt from a script': [[user('Count the eggs', { promptSource: 'sdk' })], ['Count the eggs', 'agent']],
    'a finished background task': [[user('<task-notification>Done</task-notification>', { promptSource: 'system' })], ['<task-notification>Done</task-notification>', 'tool']],
    'a command answered on this computer': [[command('/clear'), user('<local-command-stdout>Cleared</local-command-stdout>')], FIRST],
    'a hidden line from Claude Code': [[user('Remember the rules', { isMeta: true })], FIRST],
    'the summary after a compaction': [[user('This conversation is continued', { isCompactSummary: true })], FIRST],
    'an interruption': [[user([{ type: 'text', text: '[Request interrupted by user]' }])], FIRST],
    'a shell command typed with !': [[user('<bash-input>ls</bash-input>')], FIRST],
    'a tool result': [[user([{ type: 'tool_result', tool_use_id: 't', content: 'Found' }])], FIRST],
  }
  for (const [what, [lines, expected]] of Object.entries(cases)) {
    const { prompts, calls } = trace(typed('Plant the apples'), ...lines, call()), { text, from } = prompts[calls[0].prompt]
    assert.deepEqual([text, from], expected, what)
  }
})

test('A command that caused a call keeps it, even with an answer from this computer after the call.', () => {
  const answer = n => ({ ...call(), requestId: 'r' + n, message: { ...call().message, id: 'm' + n } })
  const { prompts, calls } = trace(typed('Plant the apples'), answer(1), command('/deploy'), answer(2),
    user('<local-command-stdout>Deployed</local-command-stdout>'), typed('Water the beans'), answer(3))
  assert.deepEqual(calls.map(c => prompts[c.prompt].text), ['Plant the apples', '/deploy now', 'Water the beans'])
})

test('Every web search in one call is counted.', () => {
  const uses = ['a', 'b'].map(id => ({ type: 'tool_use', id, name: 'WebSearch', input: { query: 'apples' } }))
  const result = (id, searchCount) => user([{ type: 'tool_result', tool_use_id: id, content: 'Found' }], { toolUseResult: { searchCount } })
  const { calls } = trace(typed('Plant the apples'), { ...call(), message: { ...call().message, content: uses } }, result('a', 3), result('b', 4))
  assert.equal(calls[0].searches, 7)
})

test('An error message that Claude Code writes as an answer is not a call.', () => {
  assert.equal(trace(typed('Plant the apples'), call('<synthetic>')).calls.length, 0)
})

test('A conversation has the name the user gave it, or else the one Claude Code gave it.', () => {
  const given = { type: 'custom-title', customTitle: 'Garden' }, automatic = { type: 'ai-title', aiTitle: 'Apple planting' }
  assert.equal(trace(given, automatic).title, 'Garden')
  assert.equal(trace(automatic).title, 'Apple planting')
  // Without either, the page uses the first prompt, so a /clear before it must be gone.
  assert.equal(trace(command('/clear'), user('<local-command-stdout>Cleared</local-command-stdout>'), typed('Plant the apples')).prompts[0].text, 'Plant the apples')
})

test('A call says what it did: the files it wrote, or else the tools it ran.', () => {
  const did = (...uses) => trace(typed('Plant the apples'), { ...call(), message: { ...call().message, content: uses.map(([name, input], i) => ({ type: 'tool_use', id: 't' + i, name, input })) } }).calls[0].did
  assert.equal(did(['Write', { file_path: '/work/garden/apples.md' }], ['Bash', { command: 'ls' }]), 'Wrote apples.md')
  assert.equal(did(['Bash', { command: 'ls', description: 'List the files' }]), 'Ran: List the files')
})

const written = (total, cache_creation) => ({ ...call(), message: { ...call().message, usage: { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: total, cache_creation } } })

test('Cache writes missing from the breakdown by duration make the line damaged, not free.', () => {
  for (const breakdown of [{}, { ephemeral_24h_input_tokens: 1000000 }]) {
    const { calls, damaged } = trace(typed('Plant the apples'), written(1000000, breakdown))
    assert.equal(calls.length, 0)
    assert.deepEqual(damaged.map(d => d.line), [2])
  }
  const { calls, damaged } = trace(typed('Plant the apples'), written(1, { ephemeral_5m_input_tokens: 2, ephemeral_1h_input_tokens: 3 }))
  assert.deepEqual([damaged.length, calls[0].tokens.cacheWrite5m, calls[0].tokens.cacheWrite1h], [0, 2, 3])
})
