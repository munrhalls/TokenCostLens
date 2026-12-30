// Reads the text of one Claude Code trace into one simple record. No file access here.
// The helpers at the top are shared with read-codex.mjs.

const CUT = ' … (cut here, the raw line holds the full text)'
export const cut = (s, n = 4000) => s.length <= n ? s : s.slice(0, n) + CUT
export const isCut = s => s.endsWith(CUT)
const blocks = c => Array.isArray(c) ? c.filter(b => b && typeof b === 'object') : []
export function textOf(content) {
  if (typeof content === 'string') return content
  const all = blocks(content), text = all.filter(b => b.type === 'text' || b.type === 'input_text').map(b => String(b.text ?? '')).join(' ').trim()
  return text || (all.some(b => /image/.test(b.type)) ? '[An image without text]' : '')
}
// What was typed, without the tags Claude Code puts around it.
function typed(s) {
  const command = s.match(/<command-name>(.*?)<\/command-name>/s)
  if (command) s = (command[1] + ' ' + (s.match(/<command-args>(.*?)<\/command-args>/s)?.[1] ?? '')).trim()
  return s.replace(/<\/?pasted_content[^>]*>/g, '').trim()
}
// The whole prompt on one line of a trace of either tool, for the prompts that `cut` made shorter.
export function wholePrompt(raw) {
  const { message, payload } = JSON.parse(raw)
  return message ? typed(textOf(message.content)) : textOf(payload.item?.content ?? payload.content).trim()
}
export const sizeOf = c => typeof c === 'string' ? c.length : blocks(c).reduce((n, b) => n + String(b.text ?? '').length, 0)
export const oneLine = s => s.replace(/\s+/g, ' ').slice(0, 110)
export const timeOf = d => Date.parse(d.timestamp) || null
export function count(v) {
  if (!Number.isSafeInteger(v) || v < 0) throw Error('The token counts on this line can’t be read')
  return v
}
// The three biggest tool results and every other event recorded between two calls.
export function between(list) {
  return { events: list.filter(b => b.size == null), results: list.filter(b => b.size != null).sort((a, b) => b.size - a.size).slice(0, 3) }
}

// Gives every line to `read`. A line that can't be read is listed with its reason and changes nothing else.
export function eachLine(text, damaged, read) {
  for (let from = 0, line = 1; from < text.length; line++) {
    let end = text.indexOf('\n', from)
    if (end < 0) end = text.length
    const raw = text.slice(from, end)
    from = end + 1
    if (!raw.trim()) continue
    let d
    try { d = JSON.parse(raw) } catch { damaged.push({ line, reason: 'This line is cut off or broken' }); continue }
    if (!d || typeof d !== 'object' || Array.isArray(d)) { damaged.push({ line, reason: 'This line is not a trace entry' }); continue }
    try { read(d, line) } catch (e) { damaged.push({ line, reason: e instanceof TypeError ? 'This line has an unknown form' : e.message }) }
  }
}

function toolLabel(name, input) {
  const key = ['file_path', 'command', 'skill', 'url', 'query', 'pattern', 'cmd'].find(k => typeof input?.[k] === 'string')
  return oneLine(name + ' ' + (key ? input[key] : ''))
}

// What one call did, in a few words: the files it wrote, or else the tools it ran.
function didLabel(uses) {
  const file = b => ['Write', 'Edit'].includes(b.name) && typeof b.input?.file_path === 'string' && b.input.file_path.split(/[\\/]/).pop()
  const wrote = uses.map(file).filter(Boolean), all = [...new Set(wrote.length ? wrote : uses.map(b => oneLine(String(b.input?.description ?? b.name))))]
  return (wrote.length ? 'Wrote ' : 'Ran: ') + all.slice(0, 2).join(', ') + (all.length > 2 ? ` and ${all.length - 2} more` : '')
}

// Keep only reported reset times. Neither percentages nor account details belong in a cost filter.
export function addReset(resets, time, minutes, reset) {
  if (!time || ![300, 10080].includes(minutes) || !Number.isSafeInteger(reset)) return
  if (reset <= time || reset - time > minutes * 60000 + 10000) return
  const key = minutes + ':' + reset
  if (!resets.has(key) || time > resets.get(key).time) resets.set(key, { time, minutes, reset })
}

export function readClaude(text, file) {
  const resets = new Map()
  const calls = new Map(), prompts = [], damaged = [], tools = new Map(), asked = new Map(), searched = new Map(), done = new Map()
  let before = [], custom = '', auto = '', cwd = '', session = '', start = null, end = null, own = null, lastUsed = -1
  // Older versions write a subagent's lines into the same file, so each side keeps its own last prompt.
  let latest = [-1, -1], mainBefore = -1

  eachLine(text, damaged, (d, line) => {
    const m = d.message && typeof d.message === 'object' ? d.message : {}, time = timeOf(d), side = d.isSidechain ? 1 : 0
    if (typeof d.customTitle === 'string') custom = d.customTitle
    if (typeof d.aiTitle === 'string') auto = d.aiTitle
    if (!cwd && typeof d.cwd === 'string') cwd = d.cwd
    if (!session && typeof d.sessionId === 'string') session = d.sessionId
    start ??= time
    end = Math.max(end, time) || null
    const limits = d.usageReport?.rate_limits?.limits
    if (d.type === 'system' && d.subtype === 'local_command' && Array.isArray(limits)) {
      for (const w of limits) {
        if (typeof w?.resets_at !== 'string' || w.scope != null || !/(Z|[+-]\d\d:\d\d)$/.test(w.resets_at)) continue
        addReset(resets, time, w.kind === 'session' ? 300 : w.kind === 'weekly_all' ? 10080 : null, Date.parse(w.resets_at))
      }
    }
    const limit = d.quotaLimits
    if (d.type === 'assistant' && limit?.status === 'rejected' && Number.isSafeInteger(limit.resetsAt)) {
      addReset(resets, time, limit.rateLimitType === 'five_hour' ? 300 : limit.rateLimitType === 'seven_day' ? 10080 : null, limit.resetsAt * 1000)
    }
    if (d.type === 'cost-state') {
      if (!(d.totalCostUSD >= 0 && d.totalCostUSD < Infinity)) throw Error('The cost total on this line can’t be read')
      own = { line, cost: d.totalCostUSD }
    }
    if (d.subtype === 'compact_boundary') before.push({ line, text: 'The conversation was compacted' })

    if (m.usage && m.model !== '<synthetic>') {
      const u = m.usage, c = u.cache_creation, key = m.id ? m.id + ' ' + (d.requestId ?? '') : null, old = calls.get(key)
      const tokens = {
        cacheRead: count(u.cache_read_input_tokens ?? 0),
        // Older versions record cache writes without their duration; the default duration is 5 minutes.
        cacheWrite5m: count((c ? c.ephemeral_5m_input_tokens : u.cache_creation_input_tokens) ?? 0),
        cacheWrite1h: count(c?.ephemeral_1h_input_tokens ?? 0),
        input: count(u.input_tokens), output: count(u.output_tokens),
      }
      const now = { key, line, model: typeof m.model === 'string' ? m.model : '', effort: typeof d.effort === 'string' ? d.effort : '', tokens, fields: c ? {} : { cacheWrite5m: 'cache_creation_input_tokens' }, speed: u.speed, geo: u.inference_geo, searches: count(u.server_tool_use?.web_search_requests ?? 0) }
      for (const b of blocks(m.content)) if (b.type === 'tool_use') {
        tools.set(b.id, toolLabel(b.name, b.input))
        asked.set(b.id, key ?? line)
        done.set(key ?? line, [...done.get(key ?? line) ?? [], b])
      }
      // One call is written on several lines. The last one holds the final counts.
      if (old) Object.assign(old, now)
      else {
        lastUsed = Math.max(lastUsed, latest[side])
        calls.set(key ?? line, { ...now, time, prompt: latest[side], main: side ? latest[0] : undefined, ...between(before) })
        before = []
      }
    } else if (d.type === 'user') {
      const results = blocks(m.content).filter(b => b.type === 'tool_result')
      for (const b of results) before.push({ line, text: 'Tool result: ' + (tools.get(b.tool_use_id) ?? 'tool'), size: sizeOf(b.content) })
      // The usage of a call doesn't count its web searches; the result does.
      if (d.toolUseResult?.searchCount > 0 && results.length) {
        const id = results[0].tool_use_id
        if (asked.has(id)) searched.set(id, count(d.toolUseResult.searchCount))
      }
      let s = textOf(m.content), source = d.promptSource
      if (results.length || !s || d.isCompactSummary) return
      const peer = d.origin?.kind === 'peer'
      if (d.isMeta && !peer) {
        if (s.includes('usage limit has reset')) before.push({ line, text: 'Resumed after a usage limit reset' })
        return
      }
      // /clear, /model and other commands answered on this computer cause no call, so they aren't a prompt.
      if (s.startsWith('<local-command-stdout>')) {
        if (latest[0] === prompts.length - 1 && lastUsed < latest[0] && prompts.at(-1).text.startsWith('/')) {
          prompts.pop()
          latest[0] = mainBefore
        }
        return
      }
      if (/<command-name>.*?<\/command-name>/s.test(s)) source = 'typed'
      s = typed(s)
      if (!s || s.startsWith('[Request interrupted') || (source == null && !d.isSidechain && s.startsWith('<'))) return
      prompts.push({ line, time, text: cut(s), from: d.isSidechain || peer || source === 'sdk' ? 'agent' : source === 'system' ? 'tool' : 'you' })
      if (!side) mainBefore = latest[0]
      latest[side] = prompts.length - 1
    }
  })
  const searches = new Map()
  for (const [id, n] of searched) searches.set(asked.get(id), (searches.get(asked.get(id)) ?? 0) + n)
  for (const [key, n] of searches) { const c = calls.get(key); if (c && !c.searches) { c.searches = n; c.fields.searches = 'searchCount, in the search result' } }
  for (const [key, list] of done) { const c = calls.get(key); if (c) c.did = didLabel(list) }
  // A subagent has a file of its own, agent-<id>.jsonl, whose lines name the conversation that started it.
  const name = file.split(/[\\/]/).pop().replace(/\.jsonl$/, '')
  return { tool: 'claude', resets: [...resets.values()], file, session: name.startsWith('agent-') && session || name, title: custom || auto, cwd, start, end, calls: [...calls.values()], prompts, own, damaged }
}
