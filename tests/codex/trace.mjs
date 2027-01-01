// Invented Codex JSONL. The CLI and reader tests use the same event format.
import { readCodex } from '../../read/read-codex.mjs'

export const jsonl = rows => rows.map(row => JSON.stringify(row)).join('\n')
export const trace = (rows, file = 'example.jsonl') => readCodex(jsonl(rows), file)
export const prompt = (turn_id, content) => ({
  type: 'event_msg', payload: { type: 'item_completed', turn_id, item: { type: 'UserMessage', content } }
})
export const call = (turn_id, response_id, usage, model = 'gpt-6.3-astra') => ({
  type: 'token_usage_record', payload: { turn_id, root_turn_id: turn_id, response_id, model, usage }
})
