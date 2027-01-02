// The live line in Codex. Codex asks a small MCP server on this computer for it, once a second, and draws the answer itself.
// The protocol: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/skills/src/assets/samples/create-statusline/SKILL.md
import readline from 'node:readline'
import { amounts, rows } from './line.mjs'

const URI = 'ui://tokencostlens/line'
export const TOOL = 'line'
const minutes = { 300: '5h', 10080: 'week' }

export const codexState = d => {
  const limits = d.account?.rate_limits ?? [],
    own = limits.find(l => l.limit_id === 'codex') ?? limits[0]
  return {
    tool: 'codex',
    session: d.thread?.id,
    context: d.thread?.usage?.context?.used_percentage ?? undefined,
    limits: [own?.primary_limit, own?.secondary_limit]
      .filter(Boolean)
      .map(l => ({ name: minutes[l.window_minutes] ?? 'limit', used: l.used_percent, reset: l.resets_at * 1000 })),
  }
}
export const tree = list => ({
  type: 'col',
  props: { gap: 0 },
  children: list.map(parts => ({
    type: 'row',
    props: { gap: 3, rowGap: 0, wrap: 'wrap' },
    children: parts.map(p => ({ type: 'text', props: p.tone ? { color: p.tone } : {}, children: [p.text] })),
  })),
})

function answer(method, params, now) {
  if (method === 'initialize')
    return {
      protocolVersion: params.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {}, resources: {} },
      serverInfo: { name: 'tokencostlens', version: '1' },
    }
  if (method === 'ping') return {}
  if (method === 'tools/list')
    return {
      tools: [
        {
          name: TOOL,
          title: 'TokenCostLens',
          description: 'Limits, today’s cost and cost spikes in the Codex footer.',
          inputSchema: { type: 'object', properties: {} },
          // For the app only: the model is not told about it, so it costs no tokens.
          _meta: { ui: { visibility: ['app'] }, 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: URI }] } },
        },
      ],
    }
  if (method === 'tools/call') return { content: [{ type: 'text', text: 'This shows in the footer.' }] }
  if (method === 'resources/list') return { resources: [{ name: TOOL, uri: URI, mimeType: 'application/json' }] }
  if (method === 'resources/templates/list') return { resourceTemplates: [] }
  if (method === 'resources/read') {
    const state = codexState(params._meta?.['com.openai/codex-statusline-state'] ?? {})
    return { contents: [{ uri: URI, mimeType: 'application/json', text: JSON.stringify(tree(rows(state, amounts(now), now))) }] }
  }
}

export function serveCodex() {
  readline.createInterface({ input: process.stdin }).on('line', text => {
    let d
    try {
      d = JSON.parse(text)
    } catch {
      return
    }
    if (d?.id === undefined || !d.method) return
    const result = answer(d.method, d.params ?? {}, Date.now())
    console.log(
      JSON.stringify({ jsonrpc: '2.0', id: d.id, ...(result ? { result } : { error: { code: -32601, message: 'Method not found' } }) }),
    )
  })
}
