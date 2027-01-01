// Checks the thinking effort chart's amounts: each call counts once, at the level its own trace names.
import { claudeModels } from '../../../costs/groups.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { overview } from '../../../costs/overview/data.mjs'
import { readClaude } from '../../../read/read-claude.mjs'
import { readCodex } from '../../../read/read-codex.mjs'

const text = lines => lines.map(l => JSON.stringify({ timestamp: '2026-12-01T09:00:00.000Z', ...l })).join('\n')
const amounts = side => Object.fromEntries(Object.entries(side.effort).map(([level, models]) => [level,
  Object.fromEntries(Object.entries(models).map(([m, kinds]) => [m, +Object.values(kinds).reduce((a, b) => a + b, 0).toFixed(6)]))]))

test('Claude Code: every call is at its own effort, a call on two lines counts once, and a call without a level is kept apart.', () => {
  const answer = (id, model, effort, output) => ({ type: 'assistant', effort, requestId: 'r' + id, message: { id, model, content: [], usage: { input_tokens: 0, output_tokens: output } } })
  const lines = [{ type: 'user', message: { content: 'Plant the apples' } },
    answer('a', 'claude-opus-5-6', 'max', 1), answer('a', 'claude-opus-5-6', 'max', 100000),
    answer('b', 'claude-opus-5-6', 'low', 50000), answer('c', 'claude-sonnet-5-6', 'max', 100000), answer('d', 'claude-sonnet-5-6', undefined, 30000)]
  const side = overview([readClaude(text(lines), '/a/one.jsonl')]).claude
  assert.deepEqual(amounts(side), { max: { 'claude-opus-5-6': 2, 'claude-sonnet-5-6': 1 }, low: { 'claude-opus-5-6': 1 }, '': { 'claude-sonnet-5-6': .3 } })
  assert.equal(+side.total.toFixed(6), 4.3)
})

test('Codex: a call is at the effort of its own turn, and a subagent never takes the effort of the turn that started it.', () => {
  const meta = source => ({ type: 'session_meta', payload: { cwd: '/work/garden', thread_source: source } })
  const turn = (turn_id, effort) => ({ type: 'turn_context', payload: { turn_id, effort } })
  const prompt = (turn_id, content) => ({ type: 'event_msg', payload: { type: 'item_completed', turn_id, item: { type: 'UserMessage', content } } })
  const call = (id, model, turn_id, root_turn_id, output_tokens) => ({ type: 'token_usage_record', payload: { response_id: id, session_id: 's', model, turn_id, root_turn_id, usage: { input_tokens: 0, output_tokens } } })
  const main = [
    meta('user'),
    turn('t1', 'high'), prompt('t1', 'Plant'), call('a', 'gpt-6.3-astra', 't1', 't1', 100000),
    prompt('t2', 'Water'), call('b', 'gpt-6.3-astra', 't2', 't2', 50000), turn('t2', 'ultra'), // late settings
    turn('t3', null), prompt('t3', 'Harvest'), call('c', 'gpt-6.3-astra', 't3', 't3', 25000)
  ]
  const helper = [meta('subagent'), turn('h1', 'low'), call('d', 'gpt-6-luna', 'h1', 't1', 1000000)]
  const side = overview([readCodex(text(main), '/c/main.jsonl'), readCodex(text(helper), '/c/helper.jsonl')]).codex
  assert.deepEqual(amounts(side), { high: { 'gpt-6.3-astra': 4 }, ultra: { 'gpt-6.3-astra': 2 }, '': { 'gpt-6.3-astra': 1 }, low: { 'gpt-6-luna': .5 } })
  assert.equal(+side.total.toFixed(6), 7.5)
  // The helper uses its own effort but adds $0.50 to the root prompt.
  assert.deepEqual(side.prompts.map(p => [p.name, p.cost]), [['Plant', 4.5], ['Water', 2], ['Harvest', 1]])
})

test('Every Claude family has its own name, and an unknown one is Other, once', () => {
  const names = (...models) => claudeModels(Object.fromEntries(models.map((m, i) => [m, { output: 10 - i }]))).map(m => m.name)
  assert.deepEqual(names('claude-mythos-5-2', 'claude-fable-5-2'), ['Mythos', 'Fable'])
  assert.deepEqual(names('claude-saga-6'), ['Other'])
  assert.deepEqual(names('claude-saga-6', 'claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5'), ['Opus', 'Sonnet', 'Other'])
})
