import { build, KINDS, PRICE_PAGE, PRICE_READ, SEARCH_FEE, sum } from '../costs.mjs'

const NAME = { claude: 'Claude Code', codex: 'Codex' }
const FIELD = {
  claude: ['cache_read_input_tokens', 'ephemeral_5m_input_tokens', 'ephemeral_1h_input_tokens', 'input_tokens', 'output_tokens'],
  codex: ['cached_input_tokens', 'cache_write_input_tokens', '', 'input_tokens outside the cache', 'output_tokens'],
}
// Color class, name, and which dollars of a call it shows.
const PARTS = [['cacheRead', 'Read from cache', [0]], ['cacheWrite', 'Written to cache', [1, 2]], ['input', 'Input outside the cache', [3]], ['output', 'Output', [4]], ['fee', 'Web search fees', [5]]]
const FROM = { you: 'from you', tool: 'sent by the tool itself', agent: 'sent by a script or another agent' }

const app = document.getElementById('app'), html = document.documentElement
let sides = null, folders = null, newest = 'claude'
const byUrl = new Map(), opened = new Set()

// Small helpers
const el = (tag, cls, ...inside) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inside.filter(v => v != null && v !== false)); return e }
const link = (href, ...inside) => { const a = el('a', '', ...inside); a.href = href; if (href[0] !== '#') { a.target = '_blank'; a.rel = 'noopener noreferrer' } return a }
const button = (text, onclick) => { const b = el('button', '', text); b.type = 'button'; b.onclick = onclick; return b }
const n = v => v.toLocaleString('en')
const many = (v, word) => n(v) + ' ' + word + (v === 1 ? '' : 's')
const usd = v => '$' + (v >= 1000 ? n(Math.round(v)) : v >= .01 || !v ? v.toFixed(2) : v >= .0001 ? v.toFixed(4) : v.toFixed(7))
const rate = v => '$' + (Math.abs(v * 100 - Math.round(v * 100)) < 1e-9 ? v.toFixed(2) : +v.toFixed(5))
const span = s => s >= 86400 ? Math.floor(s / 86400) + ' d ' + Math.floor(s % 86400 / 3600) + ' h' : s >= 3600 ? Math.floor(s / 3600) + ' h ' + Math.floor(s % 3600 / 60) + ' min' : s >= 60 ? Math.floor(s / 60) + ' min' : s + ' s'
const partsOf = calls => PARTS.map(([, , at]) => sum(calls, c => c.dollars ? sum(at, i => c.dollars[i]) : 0))
const gap = c => c.before?.time && c.time ? Math.max(0, Math.round((c.time - c.before.time) / 1000)) : 0

function bar(parts, max) {
  const b = el('div', 'bar')
  parts.forEach((v, i) => { if (v) { const s = el('i', PARTS[i][0]); s.style.width = 100 * v / max + '%'; b.append(s) } })
  return b
}
const key = calls => el('div', 'key', ...PARTS.filter(p => p[0] !== 'fee' || calls.some(c => c.searches)).map(([cls, name]) => el('span', '', el('i', cls), name)))

// The place of a line in the trace, and a button that shows the line itself.
async function toggleRaw(after, file, line) {
  if (after.nextSibling?.className === 'q raw') return after.nextSibling.remove()
  const box = el('div', 'q raw', 'Reading the line')
  box.tabIndex = 0
  after.after(box)
  try {
    const r = await fetch('/line?' + new URLSearchParams({ file, line }))
    box.textContent = await r.text()
  } catch { box.textContent = 'The app has stopped. Start it again to see this line.' }
}
function source(file, line) {
  const box = el('div', 'src', el('code', '', file + ' : line ' + line))
  box.append(button('Show the raw line', () => toggleRaw(box, file, line)))
  return box
}

// Every list works the same: the 5 biggest, then one row that holds the rest and opens it.
function list(name, items, noun) {
  const box = el('div'), max = Math.max(...items.map(i => i.cost ?? 0), 1e-12), id = location.hash + ' ' + name
  const row = i => {
    const inside = [el('div', 'name', i.name, el('small', '', i.small)), i.parts ? bar(i.parts, max) : el('div'), el('div', 'num', i.cost == null ? '' : usd(i.cost), i.under && el('small', '', i.under))]
    const r = i.url ? link(i.url, ...inside) : el('button', '', ...inside)
    r.className = 'row'
    r.title = i.name
    if (i.raw) { r.type = 'button'; r.onclick = () => toggleRaw(r, ...i.raw) }
    return r
  }
  box.append(...items.slice(0, 5).map(row))
  const rest = noun ? items.slice(5) : []
  if (!rest.length) return box
  const showRest = () => { const rows = rest.map(row); more.replaceWith(...rows); return rows[0] }
  const more = button('', () => { opened.add(id); showRest().focus() })
  more.className = 'row more'
  more.append(el('div', 'name', 'Everything else: ' + many(rest.length, noun) + ' (show)'), el('div'), el('div', 'num', rest[0].cost == null ? '' : usd(sum(rest, i => i.cost))))
  box.append(more)
  if (opened.has(id)) showRest()
  return box
}

const facts = c => [...c.events.map(e => e.text), c.before && c.before.model !== c.model && 'Model changed', gap(c) >= 300 && span(gap(c)) + ' after the call before'].filter(Boolean).join(' · ')
const oneLine = s => s.replace(/\s+/g, ' ').slice(0, 140)
const projectItem = p => ({ url: p.url, name: p.name, small: (p.cwd ? p.cwd + ' · ' : '') + many(p.conversations.length, 'conversation'), cost: p.total, parts: partsOf(p.conversations.flatMap(c => c.calls)) })
const talkItem = c => ({ url: c.url, name: c.title, small: (c.cwd ? c.cwd + ' · ' : '') + many(c.calls.length, 'call'), cost: c.total, parts: partsOf(c.calls) })
const callItem = (c, name) => ({ url: c.url, name: name ?? oneLine(c.prompt.text), small: 'Call ' + c.number + (facts(c) ? ' · ' + facts(c) : ''), cost: c.cost, parts: partsOf([c]) })
const crumbs = (tool, ...rest) => { const all = el('a', '', 'All costs'); all.href = '/costs#' + tool; const d = el('div', 'crumbs', all); rest.forEach(x => d.append(' › ', x)); return d }
const title = text => { const h = el('h1', '', text); h.tabIndex = -1; return h }

// Screens
function home(tool) {
  const s = sides[tool], i = s.incomplete, parts = i.noCall.length + i.noPrompt.length + i.noPrice.length + i.damaged.length
  const bottom = parts > 0 && el('div', 'incomplete', link(`#/${tool}/incomplete`, 'Incomplete traces: ' + usd(i.total)))
  if (!s.calls.length) return [title(parts ? 'No ' + NAME[tool] + ' costs that open to a prompt' : 'No ' + NAME[tool] + ' traces'),
    el('div', 'sub', folders ? 'Looked in ' + folders[tool].join(' and ') + '.' : 'None so far, still reading.'), bottom]
  return [title(usd(s.total) + ' of tokens at API list price'),
    el('div', 'sub', many(s.conversations.length, 'conversation') + ' · not your bill: list price × the token counts in your traces'),
    el('h2', '', 'Top 5 projects'), key(s.calls), list('projects', s.projects.map(projectItem), 'project'),
    el('h2', '', 'Top 5 conversations'), list('conversations', s.conversations.map(talkItem), 'conversation'),
    s.jumps.length > 0 && el('h2', '', 'Top 5 jumps in cost from one call to the next'),
    list('jumps', s.jumps.slice(0, 5).map(c => ({ ...callItem(c, byUrl.get(c.talk).title), under: 'from ' + usd(c.before.cost) }))),
    bottom]
}

function project(tool, p) {
  return [crumbs(tool, p.name), title(usd(p.total) + ' in ' + p.name), el('div', 'sub', (p.cwd ? p.cwd + ' · ' : '') + many(p.conversations.length, 'conversation')),
    el('h2', '', 'Most expensive conversations'), key(p.conversations.flatMap(c => c.calls)), list('conversations', p.conversations.map(talkItem), 'conversation')]
}

function chart(calls) {
  const make = (tag, at) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in at) e.setAttribute(k, at[k]); return e }
  const N = calls.length, max = Math.max(...calls.map(c => c.cost), 1e-12), tip = el('div', 'sub', 'Point at a bar to read it, click to open it. With the keyboard: arrow keys and Enter.')
  const svg = make('svg', { viewBox: `0 0 ${N} 100`, preserveAspectRatio: 'none', class: 'chart', tabindex: 0, role: 'group', 'aria-label': 'Cost of every call in order' })
  calls.forEach((c, x) => {
    let y = 100
    partsOf([c]).forEach((v, k) => { if (v) { const height = v / max * 100; y -= height; svg.append(make('rect', { class: PARTS[k][0], x, y, width: N > 200 ? 1 : .85, height })) } })
  })
  let at = -1
  const point = i => { at = Math.min(N - 1, Math.max(0, i)); const c = calls[at]; tip.textContent = 'Call ' + c.number + ': ' + usd(c.cost) + (facts(c) ? ' · ' + facts(c) : '') }
  const mouse = e => { const b = svg.getBoundingClientRect(); point(Math.floor((e.clientX - b.left) / b.width * N)) }
  tip.setAttribute('aria-live', 'polite')
  svg.onmousemove = mouse
  svg.onclick = e => { mouse(e); location.hash = calls[at].url }
  svg.onkeydown = e => {
    if (e.key === 'ArrowRight') point(at + 1)
    else if (e.key === 'ArrowLeft') point(at - 1)
    else if (e.key === 'Enter' && at >= 0) location.hash = calls[at].url
    else return
    e.preventDefault()
  }
  return [svg, tip]
}

const startOf = c => c.calls[0].prompt
const startTitle = c => (c.calls[0].number === 1 ? 'the first prompt, ' : 'the first prompt behind a cost here, ') + FROM[startOf(c).from]

function conversation(tool, c) {
  const p = byUrl.get(c.project), missing = [
    c.noCall > 0 && usd(c.noCall) + ' without a call', c.noPrompt.length > 0 && many(c.noPrompt.length, 'call') + ' without a readable prompt (' + usd(sum(c.noPrompt, x => x.cost)) + ')',
    c.noPrice.length > 0 && many(c.noPrice.length, 'call') + ' without a public price', c.damaged > 0 && many(c.damaged, 'damaged line')].filter(Boolean)
  return [crumbs(tool, link(p.url, p.name), 'Conversation'), title(usd(c.total) + ' in this conversation'), el('div', 'sub', c.title + ' · ' + many(c.calls.length, 'call')),
    el('h2', '', 'Where it started: ' + startTitle(c)), el('div', 'q', startOf(c).text), source(c.file, startOf(c).line),
    el('h2', '', 'Every call in order, taller costs more'), ...chart(c.calls),
    el('h2', '', 'Most expensive calls, by the prompt before them'), key(c.calls), list('calls', [...c.calls].sort((a, b) => b.cost - a.cost).map(x => callItem(x)), 'call'),
    c.copies > 0 && el('p', 'sub', many(c.copies, 'call') + ' copied from an earlier conversation ' + (c.copies === 1 ? 'is' : 'are') + ' counted there, not here.'),
    missing.length > 0 && el('p', 'sub', 'Not in this amount: ' + missing.join(', ') + '. See ', link(`#/${tool}/incomplete`, 'Incomplete traces'), '.')]
}

function check(tool, c) {
  const table = el('table', '', el('tr', '', ...['Written in the trace', 'Tokens', 'List price per million', 'Cost'].map(h => el('th', '', h))))
  const line = (...cells) => table.append(el('tr', '', ...cells.map(x => el('td', '', x))))
  const money = v => '$' + v.toFixed(6), priced = c.cost != null
  KINDS.forEach((k, i) => { if (c.tokens[k]) line(FIELD[tool][i], n(c.tokens[k]), priced ? rate(c.rates[i]) : 'not published', priced ? money(c.dollars[i]) : '—') })
  if (c.searches && priced) line('web_search_requests', n(c.searches), usd(SEARCH_FEE * 1000) + ' per 1,000', money(c.dollars[5]))
  line('Cost of this call', '', '', priced ? money(c.cost) : 'no price')
  const [name, url] = PRICE_PAGE[tool]
  return [table, el('div', 'sub', 'Price: ', link(url, name), ', ' + (c.model || 'no model name in the trace') + ', read ' + PRICE_READ + (c.notes.length ? ' (' + c.notes.join('; ') + ')' : '') + '. The line in the trace:'), source(c.file, c.line)]
}

function call(tool, c) {
  const talk = byUrl.get(c.talk), p = talk && byUrl.get(talk.project), start = talk && startOf(talk), b = c.before, ul = el('ul')
  const li = (text, line) => ul.append(el('li', '', text + ' ', el('code', 'src', 'line ' + line)))
  if (b?.time && c.time) li(span(gap(c)) + ' passed since the call before', b.line)
  c.events.forEach(e => li(e.text, e.line))
  if (b && b.model !== c.model) li('The model changed from ' + b.model + ' to ' + c.model, c.line)
  if (tool === 'claude' && b && c.tokens.cacheRead < b.cached)
    li('The call before had ' + n(b.cached) + ' tokens in cache. This call read ' + n(c.tokens.cacheRead) + ' from cache and wrote ' + n(c.tokens.cacheWrite5m + c.tokens.cacheWrite1h) + '.', b.line + ' and ' + c.line)
  c.results.forEach(r => li(r.text + ' (' + many(r.size, 'character') + ')', r.line))
  const steps = [
    start && ['The conversation started with ' + startTitle(talk), el('div', 'q', start.text), source(c.file, start.line)],
    ['The last prompt before this call' + (c.prompt ? ', ' + FROM[c.prompt.from] : ''),
      ...!c.prompt ? [el('div', 'sub', 'The trace holds no prompt here that can be read.')] : start && c.prompt.line === start.line ? [el('div', 'sub', 'Still the same prompt.')] : [el('div', 'q', c.prompt.text), source(c.file, c.prompt.line)]],
    ['Between the call before and this one', ul.children.length ? ul : el('div', 'sub', b ? 'Nothing.' : 'Nothing. This is the first call.')],
    ['The call', c.cost > 0 && key([c]), c.cost > 0 && bar(partsOf([c]), c.cost), el('h2', '', 'Check this number'), ...check(tool, c)]].filter(Boolean)
  return [talk ? crumbs(tool, link(p.url, p.name), link(talk.url, 'Conversation'), 'Call ' + c.number) : crumbs(tool, link(`#/${tool}/incomplete`, 'Incomplete traces'), 'Call ' + c.number),
    title(c.cost == null ? 'One call, no public price' : usd(c.cost) + ' for one call'),
    el('div', 'sub', [talk?.title, c.model, c.time && new Date(c.time).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })].filter(Boolean).join(' · ')), el('br'),
    ...steps.map(([name, ...inside], i) => el('section', 'step', el('h2', '', i + 1 + '. ' + name), ...inside))]
}

function incomplete(tool) {
  const i = sides[tool].incomplete, place = x => x.file.split(/[\\/]/).pop() + ' : line ' + x.line
  const group = (name, items, noun, amount, there) => items.length > 0 && el('section', '', el('h2', '', name + ': ' + amount), el('div', 'sub', there), list(name, items, noun))
  const tokens = c => sum(KINDS, k => c.tokens[k]), models = [...new Set(i.noPrice.map(c => c.model || 'no model name'))].join(', ')
  return [crumbs(tool, 'Incomplete traces'), title(usd(i.total) + ' in incomplete traces'), el('div', 'sub', 'What the traces hold only in part. None of it is in the ' + usd(sides[tool].total) + ' under All costs.'),
    group('Cost without a call', i.noCall.map(x => ({ name: x.title, small: place(x) + ' · click for the raw line', cost: x.cost, raw: [x.file, x.line] })), 'conversation', usd(sum(i.noCall, x => x.cost)),
      'There: Claude Code’s own cost total for the conversation. Missing: calls that add up to it. The amount is what its total has above the calls in the trace.'),
    group('Calls without a readable prompt', i.noPrompt.map(c => ({ url: c.url, name: c.model, small: place(c), cost: c.cost, parts: partsOf([c]) })), 'call', usd(sum(i.noPrompt, c => c.cost)),
      'There: the call and its tokens. Missing: a prompt before it that can be read.' + (tool === 'codex' ? ' Codex stores prompts to its subagents encrypted.' : '')),
    group('Calls without a public price', i.noPrice.map(c => ({ url: c.url, name: c.model || 'no model name', small: place(c), under: n(tokens(c)) + ' tokens' })), 'call', n(sum(i.noPrice, tokens)) + ' tokens',
      'There: the call and its tokens. Missing: a list price for ' + models + ' on the official page, so there is no amount in dollars.'),
    group('Damaged lines', i.damaged.map(x => ({ name: x.reason, small: place(x) + ' · click for the raw line', raw: [x.file, x.line] })), 'line', many(i.damaged.length, 'line'),
      'There: a line in the trace. Missing: its content in a form that can be read, so an amount in it, if any, is unknown. The other lines of the same trace are counted.')]
}

const bullets = (...items) => el('ul', '', ...items.map(i => el('li', '', i)))

// One of the user's own calls, from its line in the trace to the total.
function example() {
  const tool = sides && [newest, 'claude', 'codex'].find(t => sides[t].calls.length)
  if (!tool) return [el('p', 'sub', folders ? 'There is no call to show here: the traces hold none that opens to a prompt.' : 'Still reading your traces. One of your own calls shows here in a moment.')]
  const s = sides[tool], c = s.jumps[0] ?? s.calls[0], talk = byUrl.get(c.talk), p = byUrl.get(talk.project), used = KINDS.map((k, i) => i).filter(i => c.tokens[KINDS[i]])
  const box = (name, ...lines) => el('div', '', el('b', '', name), ...lines.map(l => el('span', '', l)))
  return [el('p', '', 'Here is one of your own calls, from the file to the total.'),
    el('section', 'flow',
      box('1. A line in your trace', c.file.split(/[\\/]/).pop(), 'line ' + n(c.line)),
      box('2. Its token counts', ...used.map(i => n(c.tokens[KINDS[i]]) + ' ' + FIELD[tool][i].replaceAll('_', ' '))),
      box('3. × list price', ...used.map(i => rate(c.rates[i]) + ' per million'), c.searches > 0 && '+ web search fees'),
      box('4. = this call', link(c.url, usd(c.cost))),
      box('5. Added up', link(talk.url, 'Conversation ' + usd(talk.total)), link(p.url, 'Project ' + usd(p.total)), link('#/' + tool, 'All of ' + NAME[tool] + ' ' + usd(s.total)))),
    el('h2', '', 'Check it yourself'), ...check(tool, c)]
}

function how() {
  return [title('Every amount comes from files already on your computer'), ...example(),
    el('h2', '', 'What the colors mean'), key(sides ? [...sides.claude.calls, ...sides.codex.calls] : []),
    el('p', '', 'Cache is conversation text the provider keeps for a while, so that the next call can read it at a lower price. Output is what the model wrote, its thinking included.'),
    el('h2', '', 'Limits'), el('p', '', 'What the traces don’t hold, for both tools:'),
    bullets('How many tokens one file or one tool result used. The length of a tool result in characters is shown instead.',
      'What was paid for a call. The amounts are list prices, also for calls covered by a subscription.',
      'The price on the day of the call. Every call uses the list price read on ' + PRICE_READ + '.',
      'Why a call cost what it did. What was recorded before the call is shown in order, without naming a cause.'),
    el('h2', '', 'Limits: Claude Code'),
    bullets('Its own cost total for a conversation can hold costs that have no call in the trace. They are under Incomplete traces.',
      'A conversation that continues an earlier one may include the earlier cost in that total, so the total isn’t used there.',
      'Calls copied into a second trace are counted once, in the earliest conversation.',
      'Some calls carry a short code for why the cache was missed. It isn’t shown as a cause here. The raw line holds it.'),
    el('h2', '', 'Limits: Codex'),
    bullets('It writes no cost total of its own, so there is nothing to compare the sum with.',
      'The model codex-auto-review has no public price. Its calls are under Incomplete traces, in tokens.',
      'Prompts to its subagents are encrypted. Calls with no other prompt before them are under Incomplete traces.',
      'In the traces seen so far, cache writes are always recorded as 0. That is an observation, not a rule.')]
}

function about() {
  const drawing = el('div', 'drawing')
  // Placed in the page, not shown as an image, so that it uses the page's font.
  fetch('page/local.svg').then(r => r.text()).then(t => drawing.append(new DOMParser().parseFromString(t, 'image/svg+xml').documentElement)).catch(() => {})
  return [title('Everything stays on this computer'), drawing,
    el('h2', '', 'Who made it'), el('p', '', 'I did, as its one author. It is free and open source, under the MIT license. It is not made or endorsed by Anthropic or OpenAI.'),
    el('h2', '', 'What it reads'), el('p', '', 'The traces Claude Code and Codex CLI already keep, your prompts included, and the file with Codex’s conversation names' + (folders ? '. On this computer they are looked for in ' + [...folders.claude, ...folders.codex].join(', ') : '') + '.'),
    el('h2', '', 'What it never does'),
    bullets('It never sends your traces anywhere. The code makes no request to the internet, and the browser is told to let this page load from and connect to this app only.',
      'It never changes a trace and writes no files.',
      'It has no account and no telemetry.'),
    el('p', '', 'The page is served at an address only this computer can reach, and requests from other websites are refused. Other programs on this computer can open that address while the app runs. Links to the price pages and to GitHub go online when you click them.'),
    el('h2', '', 'The code'), bullets(link('https://github.com/munrhalls/TokenCostLens', 'TokenCostLens on GitHub'), link('https://github.com/munrhalls/TokenCostLens-Archived', 'The first version, archived'))]
}
const PAGES = { how, about }

function screen() {
  const [, tool, kind] = location.hash.split('/')
  if (PAGES[tool]) return [el('div', 'text', ...PAGES[tool]())]
  if (!sides) return [title('Reading your traces'), el('div', 'sub', 'Claude Code and Codex CLI keep them on this computer. The costs show here in a moment.')]
  if (kind === 'incomplete') return incomplete(tool)
  if (!kind) return home(tool)
  const found = byUrl.get(location.hash)
  if (found) return { p: project, c: conversation, x: call }[kind](tool, found)
  return [crumbs(tool), title(folders ? 'Nothing at this address' : 'Not read yet'), el('div', 'sub', folders ? 'The traces hold nothing under it any more.' : 'This trace is still being read.')]
}

function draw() {
  const at = () => location.hash.split('/')[1] ?? '', page = PAGES[at()] ? at() : ''
  if (sides && !page && !NAME[at()]) history.replaceState(null, '', '#/' + newest)
  const mark = (links, here) => document.querySelectorAll(links).forEach(a => a.hash.slice(2) === here ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'))
  mark('#tabs a', at())
  mark('#menu a', page)
  document.getElementById('tabs').hidden = !!page
  app.replaceChildren(...screen().filter(Boolean))
}

// New costs under the reader's eyes: same place, same scroll, same focus.
function update(records) {
  sides = build(records)
  const last = tool => records.reduce((t, r) => r.tool === tool && r.end > t ? r.end : t, 0)
  newest = last('codex') > last('claude') ? 'codex' : 'claude'
  byUrl.clear()
  for (const s of Object.values(sides)) {
    for (const p of s.projects) { byUrl.set(p.url, p); for (const c of p.conversations) { c.project = p.url; byUrl.set(c.url, c); for (const x of c.calls) { x.talk = c.url; byUrl.set(x.url, x) } } }
    for (const x of [...s.incomplete.noPrompt, ...s.incomplete.noPrice]) byUrl.set(x.url, x)
  }
  const y = scrollY, focus = document.activeElement?.closest?.('main a')?.getAttribute('href')
  draw()
  scrollTo(0, y)
  if (focus) [...app.querySelectorAll('a')].find(a => a.getAttribute('href') === focus)?.focus({ preventScroll: true })
}

async function load() {
  const records = [], count = document.getElementById('count'), progress = document.getElementById('progress')
  const reader = (await fetch('/traces')).body.pipeThrough(new TextDecoderStream()).getReader(), begin = performance.now()
  let files = 0, tail = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    const lines = (tail + value).split('\n')
    tail = lines.pop()
    for (const line of lines) {
      const r = JSON.parse(line)
      if (r.done) folders = r.folders
      else if ('files' in r) files = r.files
      else records.push(r)
    }
    count.textContent = n(records.length) + ' of ' + many(files, 'trace')
    progress.max = files || 1
    progress.value = records.length
    if (!sides && !folders && performance.now() - begin > 3000) update(records)
  }
  if (!folders) throw Error('stopped early')
  update(records)
  html.dataset.ready = 'yes'
}

// Back returns to the place on the screen that was left.
history.scrollRestoration = 'manual'
document.addEventListener('click', e => { if (e.target.closest('a[href^="#"], svg')) history.replaceState({ y: scrollY }, '') }, true)
addEventListener('hashchange', () => { draw(); app.querySelector('h1')?.focus({ preventScroll: true }); scrollTo(0, history.state?.y ?? 0) })
draw()
load().catch(() => { document.getElementById('count').textContent = 'The app stopped before every trace was read. Start it again and reload this page.' })
