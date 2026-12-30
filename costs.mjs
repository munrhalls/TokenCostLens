// The price table and every sum. Runs in the browser and in Node, reads no files.

export const PRICE_READ = '27 December 2026'
export const PRICE_PAGE = {
  claude: ['Anthropic’s price list', 'https://platform.claude.com/docs/en/about-claude/pricing'],
  codex: ['OpenAI’s price list', 'https://developers.openai.com/api/docs/pricing'],
}
export const KINDS = ['cacheRead', 'cacheWrite5m', 'cacheWrite1h', 'input', 'output']

// Dollars per million tokens: read from cache, written for 5 minutes, written for 1 hour, input outside the cache, output.
// For OpenAI the two writes are 30 minutes and 12 hours. null: no price is published.
export const PRICES = new Map()
const add = (names, ...rates) => names.split(' ').forEach(n => PRICES.set(n, rates))
add('claude-fable-5-2 claude-mythos-5-2', .2, 10, 16, 8, 40)
add('claude-fable-5-1 claude-mythos-5-1', .25, 12.5, 20, 10, 50)
add('claude-fable-5 claude-mythos-5', 1, 12.5, 20, 10, 50)
add('claude-opus-5-6 claude-opus-5-5', .2, 5, 8, 4, 20)
add('claude-opus-5 claude-opus-4-8 claude-opus-4-7 claude-opus-4-6 claude-opus-4-5', .5, 6.25, 10, 5, 25)
add('claude-opus-4-1 claude-opus-4', 1.5, 18.75, 30, 15, 75)
add('claude-sonnet-5-6 claude-sonnet-5-5', .1, 2.5, 4, 2, 10)
add('claude-sonnet-5', .2, 2.5, 4, 2, 10)
add('claude-sonnet-4-6 claude-sonnet-4-5 claude-sonnet-4', .3, 3.75, 6, 3, 15)
add('claude-haiku-5-5', .01, .125, .2, .1, .5)
add('claude-haiku-4-5', .1, 1.25, 2, 1, 5)
add('gpt-6.3-astra gpt-6.2-astra gpt-6.3-astra-law gpt-6.2-astra-law gpt-6.3-astra-healthcare gpt-6.2-astra-healthcare', .4, 10, 20, 8, 40)
add('gpt-6-astra', 1, 12.5, 25, 10, 50)
add('gpt-6-astra-law gpt-6-astra-healthcare', 1, null, null, 10, 50)
add('gpt-6.2-sol gpt-6.1-sol gpt-6.2-sol-healthcare', .1, 2.5, 5, 2, 10)
add('gpt-6.1-sol-healthcare', .1, null, null, 2, 10)
add('gpt-6-sol', .2, 2.5, 5, 2, 10)
add('gpt-6.1-terra gpt-6.1-terra-healthcare', .05, 1.25, 2.5, 1, 5)
add('gpt-6-luna gpt-6-luna-healthcare', .01, .125, .25, .1, .5)
add('gpt-5.6-sol', .5, 6.25, 12.5, 5, 30)
add('gpt-5.6-terra', .2, 2.5, 5, 2, 12)
add('gpt-5.6-luna', .02, .25, .5, .2, 1.2)
add('gpt-5.5', .5, null, null, 5, 30)
add('gpt-5.5-pro gpt-5.4-pro', null, null, null, 30, 180)
add('gpt-5.4', .25, null, null, 2.5, 15)
add('gpt-6.2-cyber', 2, 50, 100, 40, 200)
add('gpt-6-cyber', 2, 25, 50, 20, 100)
add('gpt-6-rosalind', 1, 12.5, 25, 10, 50)
const LONG = new Set([...PRICES.keys()].filter(n => n.startsWith('gpt')))
add('gpt-5.6-cyber', 1.25, 15.625, 31.25, 12.5, 75)
add('gpt-5.5-cyber-preview', 1.25, null, null, 12.5, 75)
add('gpt-rosalind-research gpt-rosalind-discovery', .5, null, null, 5, 25)
const SHORT_ONLY = new Set([...PRICES.keys()].filter(n => n.startsWith('gpt') && !LONG.has(n)))
add('gpt-5.4-mini', .075, null, null, .75, 4.5)
add('gpt-5.4-nano', .02, null, null, .2, 1.25)
add('gpt-5.3-codex gpt-5.2', .175, null, null, 1.75, 14)
add('gpt-5.2-pro', null, null, null, 21, 168)
add('gpt-5.1 gpt-5-search-api', .125, null, null, 1.25, 10)
add('chat-latest', .5, null, null, 5, 30)
add('gpt-4.1', .5, null, null, 2, 8)
add('gpt-4.1-mini', .1, null, null, .4, 1.6)
add('gpt-4o', 1.25, null, null, 2.5, 10)
add('gpt-4o-mini', .075, null, null, .15, .6)
const FAST = new Set(['claude-fable-5-2', 'claude-mythos-5-2', 'claude-opus-5-6', 'claude-opus-5-5', 'claude-opus-5'])
// Models before Claude 4.6 always use the standard price, wherever they run.
const NO_US_PRICE = new Set(['claude-opus-4-5', 'claude-opus-4-1', 'claude-opus-4', 'claude-sonnet-4-5', 'claude-sonnet-4', 'claude-haiku-4-5'])
export const SEARCH_FEE = .01

// The cost of one call: rates per million and dollars in the order of KINDS, then the web search fee.
export function price({ model, tokens, speed, geo, searches = 0 }) {
  const none = { cost: null, rates: null, dollars: null, notes: [] }
  const name = model.replace(/-(\d{8}|\d{4}-\d\d-\d\d)$/, ''), counts = KINDS.map(k => tokens[k]), notes = []
  const prompt = tokens.cacheRead + tokens.cacheWrite5m + tokens.cacheWrite1h + tokens.input
  let rates = PRICES.get(name)
  if (!rates) return none
  const times = f => { rates = rates.map((r, i) => r == null ? r : r * (Array.isArray(f) ? f[i] : f)) }
  if (name === 'claude-haiku-5-5' && prompt > 100000) { times(5); notes.push('price for prompts over 100,000 tokens') }
  if (prompt > 272000) {
    if (SHORT_ONLY.has(name)) return none
    if (LONG.has(name)) { times([2, 2, 2, 2, 1.5]); notes.push('price for prompts over 272,000 tokens') }
  }
  if (speed === 'fast') {
    if (!FAST.has(name)) return none
    times(2); notes.push('fast mode price')
  }
  if (geo === 'us' && !NO_US_PRICE.has(name)) { times(1.1); notes.push('US-only inference, list price × 1.1') }
  if (rates.some((r, i) => r == null && counts[i])) return none
  const dollars = [...counts.map((n, i) => n * (rates[i] ?? 0) / 1e6), searches * SEARCH_FEE]
  return { cost: sum(dollars, v => v), rates, dollars, notes }
}

export const sum = (list, f) => list.reduce((t, x) => t + f(x), 0)
const most = f => (a, b) => f(b) - f(a)
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36) }
const lastPart = path => path.split(/[\\/]/).filter(Boolean).pop() ?? path

export function build(records) {
  // Earliest first, then by file name: the order in which files arrive never changes a number.
  const sorted = [...records].sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity) || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
  return { claude: side(sorted, 'claude'), codex: side(sorted, 'codex') }
}

function side(records, tool) {
  const seen = new Set(), ids = new Set(), conversations = [], priced = [], jumps = [], incomplete = { total: 0, noCall: [], noPrompt: [], noPrice: [], damaged: [] }
  // What the calls of a conversation cost with those of its subagents, each call once: Claude Code's own total covers both.
  const whole = new Map(), counted = new Set()
  for (const r of records) if (r.tool === tool && r.session) for (const c of r.calls) {
    const key = r.session + ' ' + (c.key ?? r.file + ' ' + c.line)
    if (!counted.has(key)) whole.set(r.session, (whole.get(r.session) ?? 0) + (price(c).cost ?? 0))
    counted.add(key)
  }
  const starters = new Map(records.filter(r => r.tool === tool && r.session && lastPart(r.file) === r.session + '.jsonl').map(r => [r.session, r]))
  for (const r of records) {
    if (r.tool !== tool) continue
    // A Claude Code subagent belongs to the last prompt the conversation had when the subagent started.
    const starter = tool === 'claude' && starters.get(r.session), launch = starter && starter !== r ? starter.prompts.findLast(p => p.time <= r.start) : undefined
    for (const p of r.prompts) p.file = r.file // where its whole text can be read
    const { file } = r, base = lastPart(file).replace(/\.jsonl$/, ''), id = ids.has(base) ? base + '-' + hash(file) : base
    ids.add(id)
    const firstText = r.prompts.find(p => p.text)?.text ?? ''
    const conversation = {
      id, file, cwd: r.cwd, title: (r.title || firstText.trim().split('\n')[0].slice(0, 80)).replace(/\s+/g, ' ').trim() || 'Conversation without a title',
      session: r.session, total: 0, calls: [], url: `#/${tool}/c/${encodeURIComponent(id)}`, copies: 0, noCall: 0, noPrompt: [], noPrice: [], damaged: r.damaged.length,
    }
    // The call before, kept apart for a subagent whose lines stand in the same file.
    const last = [null, null]
    const all = whole.get(r.session) ?? 0
    r.calls.forEach((raw, i) => {
      const at = raw.main === undefined ? 0 : 1, before = last[at], p = price(raw), prompt = r.prompts[raw.prompt], number = i + 1
      const call = {
        id: id + '/' + number, conversation: id, number, file, line: raw.line, model: raw.model, effort: raw.effort ?? '', tokens: raw.tokens, cost: p.cost,
        prompt: prompt?.text ? prompt : null, url: `#/${tool}/x/${encodeURIComponent(id)}/${number}`,
        time: raw.time, searches: raw.searches ?? 0, rates: p.rates, dollars: p.dollars, notes: p.notes, events: raw.events, results: raw.results, did: raw.did, before, turn: raw.turn ?? r.prompts[raw.main] ?? launch,
      }
      last[at] = { line: raw.line, model: raw.model, time: raw.time, cost: p.cost, cached: raw.tokens.cacheRead + raw.tokens.cacheWrite5m + raw.tokens.cacheWrite1h, input: raw.tokens.input,
        // Seconds the cache lives: a call that only reads keeps the life of the write before it.
        life: raw.tokens.cacheWrite1h ? 3600 : raw.tokens.cacheWrite5m ? 300 : before?.life ?? 300 }
      const key = raw.key ?? file + ' ' + raw.line
      if (seen.has(key)) { conversation.copies++; return }
      seen.add(key)
      if (call.cost == null) return void conversation.noPrice.push(call)
      if (!call.prompt) return void conversation.noPrompt.push(call)
      conversation.calls.push(call)
      if (before?.cost != null && call.cost > before.cost) jumps.push(call)
    })
    conversation.total = sum(conversation.calls, c => c.cost)
    // Claude Code also writes its own running total. What it has above the calls in the files has no call to open.
    // With copied calls that total may include the earlier conversation too, so it isn't used.
    if (r.own && !conversation.copies && r.own.cost - all > 1e-6) {
      conversation.noCall = r.own.cost - all
      incomplete.noCall.push({ file, line: r.own.line, cost: conversation.noCall, title: conversation.title })
    }
    incomplete.noPrompt.push(...conversation.noPrompt)
    incomplete.noPrice.push(...conversation.noPrice)
    incomplete.damaged.push(...r.damaged.map(d => ({ file, ...d })))
    if (conversation.calls.length) conversations.push(conversation)
    if (conversation.calls.length || conversation.noPrompt.length) priced.push(conversation)
  }
  incomplete.noCall.sort(most(x => x.cost))
  incomplete.noPrompt.sort(most(x => x.cost))
  incomplete.noPrice.sort(most(x => sum(KINDS, k => x.tokens[k])))
  incomplete.total = sum(incomplete.noCall, x => x.cost) + sum(incomplete.noPrompt, x => x.cost)
  conversations.sort(most(c => c.total))
  jumps.sort(most(c => c.cost - c.before.cost))

  const folders = new Map()
  for (const c of conversations) folders.has(c.cwd) ? folders.get(c.cwd).push(c) : folders.set(c.cwd, [c])
  const projects = [...folders].map(([cwd, list]) => ({
    name: cwd ? lastPart(cwd) : 'No folder in the trace', cwd, total: sum(list, c => c.total), conversations: list, url: `#/${tool}/p/${encodeURIComponent(cwd)}`,
  })).sort(most(p => p.total))
  const calls = conversations.flatMap(c => c.calls), total = sum(calls, c => c.cost)
  return { found: total + incomplete.total, total, projects, conversations, priced, calls, jumps, incomplete }
}
