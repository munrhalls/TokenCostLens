// Every price and every sum. Runs in the browser and in Node.
import { list } from './prices.mjs'
import { folderName, lastPart } from './words.mjs'

export const PRICE_PAGE = {
  claude: ['Anthropic’s price list', 'https://platform.claude.com/docs/en/about-claude/pricing'],
  codex: ['OpenAI’s price list', 'https://developers.openai.com/api/docs/pricing'],
}
export const KINDS = ['cacheRead', 'cacheWrite5m', 'cacheWrite1h', 'input', 'output']

// The prices are in prices.json, in the order of KINDS: dollars per million tokens read from cache, written for 5 minutes,
// written for 1 hour, input outside the cache, output. For OpenAI the two writes are 30 minutes and 12 hours. null: no price is published.
// `fast`: fast mode has a price. `long`: whether prompts over 272,000 tokens have one; left out, they cost the same.
// A call takes the newest row that had been read when the call was made. A call before the first row, or without a time, takes the first.
const rowOf = (name, time) => {
  const rows = Object.hasOwn(list.models, name) ? list.models[name] : null
  return rows && (rows.findLast(r => Date.parse(r.read) <= time) ?? rows[0])
}
// Kept once made: every call asks for the date of its price, and making the text is slow.
const dates = new Map()
const date = time =>
  dates.get(time) ??
  dates.set(time, new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })).get(time)

// What the app says about one tool's prices: when both pages were last checked, and the last time a known price changed.
export function priceNews(tool) {
  const all = Object.entries(list.models).filter(([n]) => n.startsWith('claude') === (tool === 'claude'))
  const times = all.flatMap(([, rows]) => rows.slice(1).map(r => r.read)).sort(),
    changed = times.at(-1)
  return {
    fresh: list.fresh,
    checked: list.checked,
    since: all.map(([, rows]) => rows[0].read).sort()[0],
    changed,
    models: changed ? all.filter(([, rows]) => rows.slice(1).some(r => r.read === changed)).map(([n]) => n) : [],
  }
}

// Models before Claude 4.6 always use the standard price, wherever they run.
const NO_US_PRICE = new Set([
  'claude-opus-4-5',
  'claude-opus-4-1',
  'claude-opus-4',
  'claude-sonnet-4-5',
  'claude-sonnet-4',
  'claude-haiku-4-5',
])
export const SEARCH_FEE = 0.01
// Surcharges: prompts over `over` tokens, and fast mode, cost `times` the price. .github/read-prices.mjs checks the price pages against them.
export const LONG_HAIKU = { over: 100000, times: 5 }
export const LONG = { over: 272000, times: [2, 2, 2, 2, 1.5] }
export const FAST_TIMES = 2

// The cost of one call: rates per million and dollars in the order of KINDS, then the web search fee.
export function price({ model, tokens, speed, geo, tier, searches = 0, time }) {
  const none = { cost: null, rates: null, dollars: null, notes: [] }
  // No price is published here for a Codex service tier other than the standard one.
  if (tier) return none
  const name = model.replace(/-(\d{8}|\d{4}-\d\d-\d\d)$/, ''),
    counts = KINDS.map(k => tokens[k]),
    notes = []
  const prompt = tokens.cacheRead + tokens.cacheWrite5m + tokens.cacheWrite1h + tokens.input
  const row = rowOf(name, time)
  if (!row) return none
  let { rates } = row
  const times = f => {
    rates = rates.map((r, i) => (r == null ? r : r * (Array.isArray(f) ? f[i] : f)))
  }
  if (name === 'claude-haiku-5-5' && prompt > LONG_HAIKU.over) {
    times(LONG_HAIKU.times)
    notes.push(`price for prompts over ${LONG_HAIKU.over.toLocaleString('en-US')} tokens`)
  }
  if (prompt > LONG.over) {
    if (row.long === false) return none
    if (row.long) {
      times(LONG.times)
      notes.push(`price for prompts over ${LONG.over.toLocaleString('en-US')} tokens`)
    }
  }
  if (speed === 'fast') {
    if (!row.fast) return none
    times(FAST_TIMES)
    notes.push('fast mode price')
  }
  if (geo === 'us' && !NO_US_PRICE.has(name)) {
    times(1.1)
    notes.push('US-only inference, list price × 1.1')
  }
  if (rates.some((r, i) => r == null && counts[i])) return none
  const dollars = [...counts.map((n, i) => (n * (rates[i] ?? 0)) / 1e6), searches * SEARCH_FEE]
  return { cost: sum(dollars, v => v), rates, dollars, notes, read: date(row.read) }
}

// The biggest tool result a call read for the first time: its name, tokens and cost. The traces don't count a single result, so this is
// worked out: what the conversation grew by since the call before, without what that call wrote, shared between the results by their length.
// `low` and `high` hold 9 of 10 cases, tested on one person's traces. One result: the tool itself can add a little text, so up to EXTRA tokens less.
// Several: text of the same length differs in tokens, tested by joining single results whose own growth is known.
// null when something else was added too, or the growth can't be known.
const EXTRA = { claude: 770, codex: 53 },
  SHARE = [0.82, 1.08]
function biggestResult(raw, before, p, tool) {
  const top = raw.results?.[0]
  if (
    !top ||
    !before ||
    raw.resultSize == null ||
    raw.events.length ||
    before.prompt !== raw.prompt ||
    before.model !== raw.model ||
    !p.dollars
  )
    return null
  const { cacheRead, cacheWrite5m, cacheWrite1h, input } = raw.tokens,
    fresh = cacheWrite5m + cacheWrite1h + input,
    added = cacheRead + fresh - before.cached - before.input - before.output
  if (added <= 0 || added > fresh) return null
  // Images are counted by their size in pixels, the rest is text. A token is at least one character: with more tokens than that, something else came too.
  const images = Math.min(added, raw.images?.tokens ?? 0),
    words = added - images
  if (!top.mixed && words > raw.resultSize + EXTRA[tool]) return null
  const tokens =
    raw.results.length === 1
      ? added
      : (top.image ? (top.image * images) / raw.images.tokens : 0) + (raw.resultSize ? (words * top.size) / raw.resultSize : 0)
  const dollars = sum([...KINDS.keys()], i => (KINDS[i] === 'cacheRead' || KINDS[i] === 'output' ? 0 : p.dollars[i]))
  const several = raw.results.length > 1,
    low = several ? tokens * SHARE[0] : Math.max(0, added - EXTRA[tool]),
    high = several ? Math.min(added, tokens * SHARE[1]) : added
  return {
    count: raw.resultCount,
    use: top.use,
    id: top.id,
    line: top.line,
    text: top.size > 0,
    several,
    wrote: before.output,
    added,
    tokens,
    low,
    high,
    image: !!top.image,
    images: { count: raw.images?.count ?? 0, tokens: images },
    cost: (dollars * tokens) / fresh,
  }
}

export const sum = (list, f) => list.reduce((t, x) => t + f(x), 0)
const most = f => (a, b) => f(b) - f(a)
const hash = s => {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return h.toString(36)
}

// The calls of a conversation that have a cost, those without a readable prompt last. Of one tool: every call with a cost.
export const pricedCalls = c => [...c.calls, ...c.noPrompt]
export const everyCall = side => side.priced.flatMap(pricedCalls)
// The turn a call belongs to: what the trace says, or else the prompt before it. null when neither is known.
export const turnOf = c => c.turn || c.prompt || null

export function build(records) {
  // Earliest first, then by file name: the order in which files arrive never changes a number.
  const sorted = [...records].sort(
    (a, b) => (a.start ?? Infinity) - (b.start ?? Infinity) || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0),
  )
  return { claude: side(sorted, 'claude'), codex: side(sorted, 'codex') }
}

function side(records, tool) {
  const seen = new Set(),
    ids = new Set(),
    conversations = [],
    priced = [],
    jumps = [],
    incomplete = { total: 0, noCall: [], noPrompt: [], noPrice: [], damaged: [] }
  // A call can be in two files, one copy unfinished: the one with the most output counts, on a tie the earliest.
  const best = new Map()
  for (const r of records)
    if (r.tool === tool)
      for (const c of r.calls) {
        const key = c.key ?? r.file + ' ' + c.line
        if (!(best.get(key)?.call.tokens.output >= c.tokens.output)) best.set(key, { call: c, file: r.file })
      }
  // What the calls of a conversation cost with those of its subagents, each call once: Claude Code's own total covers both.
  const whole = new Map(),
    counted = new Set(),
    unpriced = new Map()
  for (const r of records)
    if (r.tool === tool && r.session)
      for (const c of r.calls) {
        const key = r.session + ' ' + (c.key ?? r.file + ' ' + c.line)
        if (counted.has(key)) continue
        counted.add(key)
        const { cost } = price(best.get(c.key ?? r.file + ' ' + c.line).call)
        if (cost == null) unpriced.set(r.session, (unpriced.get(r.session) ?? 0) + 1)
        else whole.set(r.session, (whole.get(r.session) ?? 0) + cost)
      }
  const starters = new Map(
    records.filter(r => r.tool === tool && r.session && lastPart(r.file) === r.session + '.jsonl').map(r => [r.session, r]),
  )
  for (const r of records) {
    if (r.tool !== tool) continue
    // A Claude Code subagent belongs to the last prompt the conversation had when the subagent started.
    const starter = tool === 'claude' && starters.get(r.session),
      launch = starter && starter !== r ? starter.prompts.findLast(p => p.time <= r.start) : undefined
    for (const p of r.prompts) p.file = r.file // where its whole text can be read
    const { file } = r,
      base = lastPart(file).replace(/\.jsonl$/, ''),
      id = ids.has(base) ? base + '-' + hash(file) : base
    ids.add(id)
    const firstText = r.prompts.find(p => p.text)?.text ?? ''
    const conversation = {
      id,
      file,
      cwd: r.cwd,
      title: (r.title || firstText.trim().split('\n')[0].slice(0, 80)).replace(/\s+/g, ' ').trim() || 'Conversation without a title',
      session: r.session,
      total: 0,
      calls: [],
      copies: 0,
      noPrompt: [],
      noPrice: [],
      damaged: r.damaged.length,
    }
    // The call before, kept apart for a subagent whose lines stand in the same file.
    const last = [null, null]
    const all = whole.get(r.session) ?? 0
    r.calls.forEach((own, i) => {
      const key = own.key ?? file + ' ' + own.line,
        copy = best.get(key)
      // The counts and lines come from the best copy. Its place in this conversation stays.
      const { time, prompt: asked, turn, main, by, typed, queued } = own,
        raw = copy.call === own ? own : { ...copy.call, time, prompt: asked, turn, main, by, typed, queued }
      const at = raw.main === undefined ? 0 : 1,
        before = last[at],
        p = price(raw),
        prompt = r.prompts[raw.prompt],
        number = i + 1
      const call = {
        id: id + '/' + number,
        conversation: id,
        session: r.session || id,
        number,
        file: copy.file,
        line: raw.line,
        model: raw.model,
        effort: raw.effort ?? '',
        tier: raw.tier ?? null,
        by: raw.by,
        tokens: raw.tokens,
        fields: raw.fields ?? {},
        cost: p.cost,
        prompt: prompt?.text ? prompt : null,
        time: raw.time,
        searches: raw.searches ?? 0,
        rates: p.rates,
        dollars: p.dollars,
        notes: p.notes,
        priceRead: p.read,
        stop: raw.stop,
        events: raw.events,
        results: raw.results,
        resultCount: raw.resultCount,
        biggestResult: biggestResult(raw, before, p, r.tool),
        did: raw.did,
        before,
        typed: raw.typed,
        queued: raw.queued,
        turn: raw.turn ?? r.prompts[raw.main] ?? launch,
      }
      last[at] = {
        line: raw.line,
        model: raw.model,
        time: raw.time,
        cost: p.cost,
        cached: raw.tokens.cacheRead + raw.tokens.cacheWrite5m + raw.tokens.cacheWrite1h,
        input: raw.tokens.input,
        output: raw.tokens.output,
        prompt: raw.prompt,
        // Seconds the cache lives: a call that only reads keeps the life of the write before it.
        life: raw.tokens.cacheWrite1h ? 3600 : raw.tokens.cacheWrite5m ? 300 : (before?.life ?? 300),
      }
      if (seen.has(key)) {
        conversation.copies++
        return
      }
      seen.add(key)
      // With its name: a conversation with no priced call is in no other list.
      if (call.cost == null) return void conversation.noPrice.push(Object.assign(call, { title: conversation.title, cwd: r.cwd }))
      if (!call.prompt) return void conversation.noPrompt.push(call)
      conversation.calls.push(call)
      if (before?.cost != null && call.cost > before.cost) jumps.push(call)
    })
    conversation.total = sum(conversation.calls, c => c.cost)
    // Claude Code also writes its own running total. What it has above the calls in the files has no call to open.
    // Its total may also hold the calls this app has no price for: `unpriced` says how many there are.
    // With copied calls that total may include the earlier conversation too, so it isn't used.
    if (r.own && !conversation.copies && r.own.cost - all > 1e-6) {
      incomplete.noCall.push({
        file,
        line: r.own.line,
        cost: r.own.cost - all,
        own: r.own.cost,
        title: conversation.title,
        cwd: r.cwd,
        time: r.end,
        unpriced: unpriced.get(r.session) ?? 0,
      })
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
  const projects = [...folders]
    .map(([cwd, list]) => ({
      name: folderName(cwd),
      cwd,
      total: sum(list, c => c.total),
      conversations: list,
    }))
    .sort(most(p => p.total))
  const calls = conversations.flatMap(c => c.calls),
    total = sum(calls, c => c.cost)
  return { found: total + incomplete.total, total, projects, conversations, priced, calls, jumps, incomplete }
}
