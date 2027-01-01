// Invents traces for the tests: random conversations, written out as the raw text both tools would write.
import * as fc from 'fast-check'
import { readClaude } from '../../read/read-claude.mjs'
import { readCodex } from '../../read/read-codex.mjs'

export const MODELS = {
  claude: ['claude-opus-5-6', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-4-5-20251101', 'claude-sonnet-4-6', 'claude-fable-5-1', 'an-unknown-model'],
  codex: ['gpt-6.3-astra', 'gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-5.5', 'gpt-5.4-mini', 'codex-unknown'],
}
const tokens = fc.oneof(fc.nat(3000), fc.nat(400000))
const event = tool => fc.oneof(
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('prompt'), text: fc.stringMatching(/^[a-z]{1,12}( [a-z]{1,8}){0,4}$/), hidden: fc.boolean() }) },
  { weight: 5, arbitrary: fc.record({
    kind: fc.constant('call'), model: fc.constantFrom(...MODELS[tool]), read: tokens, write5m: fc.oneof(fc.constant(0), tokens), write1h: tokens, input: tokens, output: tokens,
    twice: fc.boolean(), fast: fc.boolean(), us: fc.boolean(), searches: fc.nat(3) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('other') }) },
)
const conversation = tool => fc.record({
  tool: fc.constant(tool), folder: fc.constantFrom('/work/garden', '/work/bakery', 'C:\\work\\garden'), minute: fc.nat(5000),
  sub: fc.boolean(), events: fc.array(event(tool), { maxLength: 12 }), extra: fc.option(fc.integer({ min: 1, max: 900 })),
})
export const conversations = fc.array(fc.oneof(conversation('claude'), conversation('codex')), { minLength: 1, maxLength: 6 })
  .map(list => list.map((c, i) => ({ ...c, file: `/traces/${c.tool}/talk-${i}.jsonl`, events: c.events.map((e, j) => ({ ...e, id: `${i}-${j}` })) })))

// One conversation as trace lines: { raw, id } where id names the call the line belongs to.
export function write(c) {
  const at = i => new Date(Date.UTC(2026, 0, 1) + c.minute * 60000 + i * 1000).toISOString(), out = [], add = (o, id) => out.push({ raw: JSON.stringify(o), id })
  if (c.tool === 'codex') add({ timestamp: at(0), type: 'session_meta', payload: { cwd: c.folder, cli_version: '0.0.0', originator: 'codex-tui', thread_source: c.sub ? 'subagent' : 'user' } })
  c.events.forEach((e, i) => {
    const timestamp = at(i + 1)
    if (c.tool === 'claude') {
      const line = { timestamp, cwd: c.folder, isSidechain: c.sub }
      if (e.kind === 'prompt') add({ ...line, type: 'user', message: { role: 'user', content: e.text } })
      else if (e.kind === 'other') add({ ...line, type: 'attachment', attachment: { note: { a: 1 } } })
      else {
        const usage = output => ({ cache_read_input_tokens: e.read, cache_creation_input_tokens: e.write5m + e.write1h, cache_creation: { ephemeral_5m_input_tokens: e.write5m, ephemeral_1h_input_tokens: e.write1h },
          input_tokens: e.input, output_tokens: output, speed: e.fast ? 'fast' : 'standard', inference_geo: e.us ? 'us' : 'global', server_tool_use: { web_search_requests: e.searches } })
        const call = output => add({ ...line, type: 'assistant', requestId: 'req-' + e.id, message: { id: 'msg-' + e.id, model: e.model, content: [{ type: 'text', text: 'fine' }], usage: usage(output) } }, e.id)
        if (e.twice) call(1) // the same call is first written with an unfinished count
        call(e.output)
      }
    } else if (e.kind === 'prompt') add(c.sub
      ? { timestamp, type: 'response_item', payload: { type: 'agent_message', recipient: '/root/helper', content: [e.hidden ? { type: 'encrypted_content', encrypted_content: 'xxxx' } : { type: 'input_text', text: e.text }] } }
      : { timestamp, type: 'event_msg', payload: { type: 'item_completed', item: { type: 'UserMessage', content: [{ type: 'text', text: e.text }] } } })
    else if (e.kind === 'other') add({ timestamp, type: 'world_state', payload: { state: { a: 1 } } })
    else {
      const call = output => add({ timestamp, type: 'token_usage_record', payload: { response_id: 'resp-' + e.id, model: e.model, usage: { input_tokens: e.read + e.write5m + e.input, cached_input_tokens: e.read, cache_write_input_tokens: e.write5m, output_tokens: output } } }, e.id)
      if (e.twice) call(1)
      call(e.output)
      add({ timestamp, type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 1 } } } })
    }
  })
  if (c.tool === 'claude' && c.extra != null) add({ type: 'cost-state', totalCostUSD: c.extra })
  return out
}
export const textOf = lines => lines.map(l => l.raw).join('\n') + '\n'
export const read = (tool, text, file) => (tool === 'claude' ? readClaude : readCodex)(text, file)
export const readAll = list => list.map(c => read(c.tool, textOf(write(c)), c.file))
