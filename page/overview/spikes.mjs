// Cost spikes: the section on the Costs page, and the details page behind it. The numbers come from spikes-data.mjs.
import { KINDS as TOKENS, PRICE_PAGE, SEARCH_FEE } from '../../costs.mjs'
import { isCut, wholePrompt } from '../../read-claude.mjs'

import { explainLine } from './explain.mjs'
import { bring, hold } from './smooth.mjs'
import { unit, usd } from './unit.mjs'

export const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k != null)); return e }
export { usd }
export const pct = (v, t) => { const p = 100 * v / t; return v > 0 && p < .05 ? '<0.1%' : v > 0 ? (p > 99.95 ? '100' : p.toFixed(1)) + '%' : '0%' }
const n = v => v.toLocaleString('en-US')
const many = (v, word) => `${n(v)} ${word}${v === 1 ? '' : 's'}`
const date = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
export const button = (text, click) => { const b = el('button', 'pill', text); b.type = 'button'; b.onclick = click; return b }
const RED = '#9e1030' // the three biggest, on every screen
const HUE = { claude: '#a8431c', codex: '#222a5e' }
export const detailsUrl = (tool, word, spike) => `#${tool}/${word}${spike == null ? '' : '/' + (spike + 1)}`

// What a cost is made of: one strip, and the biggest parts by name.
const KINDS = [['Cache read', '#dedede'], ['Cache write', '#a3a3a3'], ['1h cache re-write', '#5a5a5a'], ['5min cache re-write', '#7d7d7d'], ['Input, search', '#fff'], ['Output', '#000'], ['Input re-sent', '#7d7d7d']]
function anatomy(kinds, tool) {
  const total = kinds.reduce((a, b) => a + b, 0) || 1, named = KINDS.map(([name, tone], j) => j === 4 && tool === 'codex' ? ['Input', '#5a5a5a'] : [name, tone])
  const box = j => { const i = el('i'); i.style.background = named[j][1]; if (named[j][1] === '#fff') i.style.border = '1px solid #8c8c8c'; return i }
  const order = kinds.map((v, j) => [v, j]).filter(([, j]) => tool === 'codex' ? j !== 2 && j !== 3 : j !== 6).sort((a, b) => b[0] - a[0])
  const strip = el('div', 'strip', ...order.filter(([v]) => v / total >= .0005).map(([v, j]) => { const i = box(j); i.style.flex = `${100 * v / total} 0 0`; return i }))
  return el('div', 'anatomy', strip, el('ul', '', ...order.map(([v, j]) => el('li', '', box(j), named[j][0], el('b', '', usd(v)), el('span', '', pct(v, total))))))
}
// 1 to 3 for the three biggest spikes of a chart, null for all others.
const podium = (items, line) => { const top = items.filter(x => x.cost >= line).sort((a, b) => b.cost - a.cost).slice(0, 3); return i => top.indexOf(items[i]) + 1 || null }
const facts = rows => el('dl', 'facts', ...rows.flatMap(([k, v]) => [el('dt', '', k), el('dd', '', v)]))

const halo = (bg, s) => s.replace('<text', `<text stroke="${bg}" stroke-width="5" paint-order="stroke"`)
const txt = (x, y, s, anchor = 'start', w = 400, fill = '#555') => `<text x="${x}" y="${y}" font-size="18" font-weight="${w}" text-anchor="${anchor}" fill="${fill}">${esc(s)}</text>`
const inside = (x, s, W) => { const half = s.length * 5.4; return Math.min(W - half, Math.max(half, x)) }

// The clean look draws its columns for the width they get, so their words stay 15px (18 in the drawing).
const room = edges => Math.round((Math.min(1440, document.documentElement.clientWidth - 48) - edges) * 1.2)
// Columns in the order they happened. cols: [cost, id or null]; only columns with an id open. line: the 5x line.
// opt: W, H, bg, top (id => rank or null), at (open id), foot (extra svg under the axis), pick(id)
export const columns = (cols, line, opt) => {
  let H = opt.H
  const { bg = '#fff', hue } = opt
  let W, step, wide
  const max = Math.max(line * 1.15, ...cols.map(c => c[0])), y = v => H - v / max * H, mid = i => (i + .5) * step
  const live = cols.flatMap((c, i) => c[1] != null ? [i] : []); let over = null
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const size = width => {
    W = width
    step = W / cols.length
    wide = Math.min(48, Math.max(1, step - (step > 5 ? 2 : step > 3 ? .8 : .3)))
    svg.setAttribute('viewBox', `0 -30 ${W} ${H + 74}`)
  }
  size(opt.W)
  svg.size = h => { H = h; size(W) }
  new ResizeObserver(([entry]) => {
    const width = Math.round(entry.contentRect.width * 1.2)
    if (width && width !== W) { size(width); draw() }
  }).observe(svg)
  svg.setAttribute('role', 'img'); svg.style.scrollMarginTop = '68px'; svg.setAttribute('aria-label', opt.label)
  if (live.length) svg.classList.add('click')
  const draw = () => {
    const at = cols.findIndex(c => c[1] != null && c[1] === opt.at)
    const best = c => c[1] != null && opt.top?.(c[1]) <= 3 && opt.top(c[1]) != null, tone = c => best(c) ? RED : hue
    const fill = (c, i) => i === over ? '#000' : best(c) ? RED : i === at ? hue : c[0] >= line ? '#4a4a4a' : '#a3a3a3'
    let s = cols.map((c, i) => { const k = Math.max(1, H - y(c[0])); return `<rect x="${mid(i) - wide / 2}" y="${H - k}" width="${wide}" height="${k}" fill="${fill(c, i)}"/>` }).join('')
    s += `<path d="M0 ${y(line)} H${W}" stroke="#191919" stroke-dasharray="4 4"/><path d="M0 ${H + .5} H${W}" stroke="#191919"/>`
    // Rank above each top column. Ranks that would touch stand side by side, centred on their columns.
    const marks = live.filter(i => at < 0 && opt.top?.(cols[i][1]) && i !== over && i !== at).map(i => ({ i, x: mid(i), y: y(cols[i][0]) - 8 })), groups = []
    for (const m of marks) { const g = groups.at(-1); g && m.x - g.at(-1).x < 20 && Math.abs(m.y - g.at(-1).y) < 20 ? g.push(m) : groups.push([m]) }
    for (const g of groups) { const centre = g.reduce((t, m) => t + m.x, 0) / g.length
      g.forEach((m, j) => { s += halo(bg, txt(centre + (j - (g.length - 1) / 2) * 20, m.y, String(opt.top(cols[m.i][1])), 'middle', 700, best(cols[m.i]) ? RED : '#191919')) }) }
    for (const i of new Set([over ?? at, at])) if (i >= 0 && i != null && (i === over || over == null)) { const t = usd(cols[i][0]); s += halo(bg, txt(inside(mid(i), t, W), y(cols[i][0]) - 8, t, 'middle', 700, i === over ? '#191919' : tone(cols[i]))) }
    if (at >= 0 && opt.mark) s += `<path d="M${mid(at)} ${H + 5} l7 11 h-14 z" fill="${tone(cols[at])}"/>`
    svg.innerHTML = s + (opt.foot?.(step, H, W) ?? '')
  }
  // The column under the pointer wins; above the columns, the tallest within a few pixels.
  const near = e => { const b = svg.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * W, high = (e.clientY - b.top) / b.height * (H + 74) - 30; const d = i => Math.abs(mid(i) - x); if (!live.length) return null
    const hit = live.filter(i => d(i) <= Math.max(2, step / 2) && y(cols[i][0]) <= high && high <= H); if (hit.length) return hit.reduce((a, i) => d(i) < d(a) ? i : a)
    const best = Math.min(...live.map(d)); return live.filter(i => d(i) <= best + 4).reduce((a, i) => cols[i][0] > cols[a][0] ? i : a) }
  svg.onpointermove = e => { const i = near(e); if (i !== over) { over = i; draw() } }
  svg.onpointerleave = () => { over = null; draw() }
  svg.onclick = e => { const i = near(e); if (i != null) { over = null; opt.pick(cols[i][1]) } }
  svg.redraw = at => { opt.at = at; draw() }
  draw(); return svg
}

// Without spikes every column opens: the item it stands for, or the most expensive of several.
const spectrum = (l, tool, pick) => columns(l.spikes.length ? l.cols : l.cols.map(([cost, , x]) => [cost, l.shown.indexOf(x)]), l.line, {
  W: room(42), H: 260, hue: HUE[tool], mark: true, top: r => l.spikes.length && r != null && r < 3 ? r + 1 : null, pick, label: `${many(l.all, l.one)} in order, ${many(l.spikes.length, 'spike')}`,
  foot: (step, H, W) => l.days.filter(([b, t], i, a) => b * step < W - 72 && (!i || date(a[i - 1][1]) !== date(t))).map(([b, t]) => txt(b * step, H + 34, date(t))).join(''),
})

const PART = ['read from cache', 'written to cache', 'written to cache', 'written to cache', 'of input outside the cache', 'of output', 'of input outside the cache']
const BY = { you: 'Your prompt', agent: 'Prompt from an agent', tool: 'Automatic message', none: 'Prompt' }
export const head = (what, name, sub, close) => el('div', 'head', el('h2', '', el('span', '', what + ': '), name), button('Close', close), el('p', '', sub))
const chartTitle = (title, note) => el('div', 'chart-title', el('h3', '', title), el('p', '', note))

// The sum behind one call: each token count under its name in the trace, times its list price. Then where both were read.
export const FIELD = {
  claude: ['cache_read_input_tokens', 'ephemeral_5m_input_tokens', 'ephemeral_1h_input_tokens', 'input_tokens', 'output_tokens'],
  codex: ['cached_input_tokens', 'cache_write_input_tokens', '', 'input_tokens', 'output_tokens'],
}
export const ROW = { claude: ['Cache read', 'Cache write, 5min', 'Cache write, 1h', 'Input', 'Output'], codex: ['Cache read', 'Cache write', '', 'Input', 'Output'] }
const aboutSum = tool => [
  ['Trace', `The file ${APP[tool]} writes on this computer while it works, one line per step. The token counts are in the line of this call.`],
  ['List price', 'What the same tokens cost through the API. It is not what a subscription charges.'],
  tool === 'codex' ? ['Input re-sent', 'Has no row here: it costs the same as other input.'] : ['Cache re-write', 'Has no row here: it costs the same as other cache writes.'],
]
// The line with the counts of the sum in bold: the first of each name, the later ones are running totals.
function marked(text, fields) {
  const found = fields.map(f => text.match(new RegExp(`"${f}":\\s*[\\d.]+`))).filter(Boolean).sort((a, b) => a.index - b.index), parts = []
  let from = 0
  for (const m of found) { parts.push(text.slice(from, m.index), el('b', '', m[0])); from = m.index + m[0].length }
  return [...parts, text.slice(from)]
}
// One line of a trace: where it is, and a button that shows it in place.
// `explain` gets the counts as they stand in the line, and opens what they mean.
export function traceLine(file, line, fields, title = 'The line in the trace', explain = null) {
  const raw = el('pre'), about = explain && button('Explain this', () => explain([...raw.querySelectorAll('b')].map(b => b.textContent)))
  if (about) { about.hidden = true; about.classList.add('about'); about.ariaHasPopup = 'dialog' }
  raw.hidden = true
  raw.tabIndex = 0
  const show = button('Show the line', () => hold((async () => {
    raw.hidden = !raw.hidden
    show.textContent = raw.hidden ? 'Show the line' : 'Hide the line'
    if (about) about.hidden = raw.hidden || !!raw.textContent && !raw.querySelector('b')
    if (raw.hidden || raw.textContent) return
    try { raw.replaceChildren(...marked(await (await fetch('/line?' + new URLSearchParams({ file, line }))).text(), fields))
      const first = raw.querySelector('b')
      if (about) about.hidden = !first
      if (first) raw.scrollTop = first.offsetTop - 60 } catch { if (about) about.hidden = true; raw.textContent = 'The app has stopped. Start it again to see this line.' }
  })()))
  return [el('h4', 'line', title), el('p', '', `${file}, line ${line}`), show, about, raw]
}
function sumOf(c, tool) {
  // A trace can hold a count under another name than usual.
  const field = TOKENS.map((k, i) => c.fields[k] ?? FIELD[tool][i])
  const { cost, dollars } = c.spent ?? c
  const money = v => '$' + v.toFixed(6), row = (tag, ...cells) => el('tr', '', ...cells.map(x => el(tag, '', x)))
  // Codex counts what came from the cache inside input_tokens, so the number in the trace is the bigger one.
  const cached = tool === 'codex' ? c.tokens.cacheRead + c.tokens.cacheWrite5m : 0
  const named = (name, field, i) => el('span', '', name, el('small', '', i === 3 && cached ? `${field}: ${n(c.tokens.input + cached)}, less ${n(cached)} cached` : field))
  const table = el('table', '', row('th', 'Kind, and its name in the trace', 'Tokens', 'Price per million', 'Cost'))
  TOKENS.forEach((k, i) => { if (c.tokens[k]) table.append(row('td', named(ROW[tool][i], field[i], i), n(c.tokens[k]), '$' + (Math.abs(c.rates[i] * 100 - Math.round(c.rates[i] * 100)) < 1e-9 ? c.rates[i].toFixed(2) : +c.rates[i].toFixed(5)), money(dollars[i]))) })
  if (c.searches) table.append(row('td', named('Web searches', c.fields.searches ?? 'web_search_requests'), n(c.searches), `$${SEARCH_FEE * 1000} per 1,000`, money(dollars[5])))
  table.append(row('td', 'Cost of this call', '', '', money(cost)))
  if (unit.quota) table.append(row('td', 'In quota units', '', `× ${(unit.codex?.per ?? c.per).toFixed(3)} per $1`, usd(c.cost)))
  const [name, url] = PRICE_PAGE[tool], source = el('a', '', name)
  source.href = url
  source.target = '_blank'
  source.rel = 'noopener noreferrer'
  const [title, meaning] = titled('Tokens x list price', aboutSum(tool), 'h4')
  // Each count beside its text in the line, in the order they stand there.
  const included = i => c.tokens[TOKENS[i]] || (i === 3 && cached && c.rates[i] != null)
  const explain = codes => {
    const counts = codes.flatMap(code => { const i = field.findIndex((f, i) => included(i) && code.startsWith(`"${f}"`)); return i < 0 ? [] : [{ kind: TOKENS[i], code, tokens: c.tokens[TOKENS[i]], rate: c.rates[i], cost: dollars[i] }] })
    explainLine({ tool, cached, counts, searches: c.searches ? { code: `"${c.fields.searches ?? 'web_search_requests'}":${c.searches}`, count: c.searches, cost: dollars[5] } : null, cost })
  }
  return el('div', 'check', title, meaning, table, facts([['Price', el('span', '', source, `, ${c.model}, read ${c.priceRead}${c.notes.length ? ` (${c.notes.join('; ')})` : ''}`)]]),
    ...traceLine(c.file, c.line, field.filter((f, i) => included(i)), undefined, explain))
}

// The whole text of each prompt, with its line breaks. The app holds the first 4,000 characters; the rest is read from the trace.
function wholeOf(list) {
  const box = el('div', 'check prompts')
  let asked = false
  box.fill = () => {
    if (asked) return
    asked = true
    box.append(...list.map(([title, { text, file, line }]) => {
      const size = el('p'), body = el('pre'), show = s => { size.textContent = many(s.length, 'character'); body.textContent = s }
      body.tabIndex = 0
      if (!isCut(text)) show(text)
      else {
        size.textContent = 'Reading the trace'
        fetch('/line?' + new URLSearchParams({ file, line })).then(async r => { if (!r.ok) throw Error(); show(wholePrompt(await r.text())) })
          .catch(() => { size.textContent = 'Only the start: the rest can’t be read from the trace now.'; body.textContent = text })
      }
      return el('div', '', el('h4', '', title), size, body)
    }))
  }
  return box
}

// One conversation as columns, one per call. The open call's surroundings are told below, in the order they happened.
export function talkView(data, tool, start, close) {
  const { talk } = start, { calls } = talk, line = data.line.Calls, hue = HUE[tool], spikes = calls.filter(c => c.cost >= line)
  let at = start
  const chart = columns(calls.map(c => [c.cost, c.index]), line, {
    W: room(82), H: 120, bg: '#f5f5f5', hue, at: start.index, top: podium(calls, line), pick: i => go(calls[i]), label: `${many(calls.length, 'call')} in order, ${many(spikes.length, 'spike')}`,
    foot: (step, H, W) => {
      const own = at.prompt.calls, a = own[0].index * step, b = (own.at(-1).index + 1) * step, s = `This prompt: ${many(own.length, 'call')}, ${usd(at.prompt.cost)}`
      return `<path d="M${a + .5} ${H + 6} v6 H${Math.max(a + 2, b - 1)} v-6" fill="none" stroke="${hue}" stroke-width="1.5"/>` + txt(inside((a + b) / 2, s, W), H + 34, s, 'middle')
    },
  })
  const prior = () => spikes.findLast(c => c.index < at.index), after = () => spikes.find(c => c.index > at.index)
  const back = button('Previous spike', () => go(prior())), next = button('Next spike', () => go(after())), where = el('span'), told = el('div')
  const [name, meaning] = titled('', [['Call spike', `A call that costs at least 5x the average call: ${usd(line)} or more.`], ['What causes it', causes(data.levels[3])], ...terms(tool)], 'h3')
  name.append(el('div', 'nav', where, back, next))
  function go(call) {
    at = call
    chart.redraw(at.index)
    back.hidden = next.hidden = !spikes.some(c => c !== at)
    back.disabled = !prior()
    next.disabled = !after()
    name.firstChild.textContent = `Call ${n(at.number)}, ${usd(at.cost)}`
    where.textContent = spikes.includes(at) ? `Spike ${spikes.indexOf(at) + 1} of ${spikes.length}` : 'Not a spike'
    const { prompt, number, prior: previous } = at, rows = [], most = at.kinds.indexOf(Math.max(...at.kinds)), later = prompt.index > 0
    const asked = () => rows.push([later ? BY[prompt.by] : 'First prompt', prompt.text || 'No text in the trace'])
    const before = () => { if (previous) rows.push(['Call before', `Call ${n(previous.number)}, ${usd(previous.cost)}`]); if (at.before) rows.push(['Then', at.before]) }
    // The first prompt only when it is another one. A new prompt comes after the pause.
    if (later) rows.push(['First prompt', talk.first.text || 'No text in the trace'])
    if (previous?.prompt !== prompt) { before(); asked() } else { asked(); before() }
    const list = facts(rows), tokens = at.tokens[[0, 1, 1, 1, 2, 3, 2][most]]
    list.append(el('dt', 'now', `Call ${n(number)}`), el('dd', 'now', `${usd(at.cost)}, with ${many(tokens, 'token')} ${PART[most]}`, at.did ? el('span', '', at.did) : null), el('dt', '', 'Cost anatomy'), el('dd', '', anatomy(at.kinds, tool)))
    // This call's prompt first: it is the one the button names.
    const texts = [...(later ? [[BY[prompt.by], prompt]] : []), ['First prompt of the conversation', talk.first]].filter(([, p]) => p.asked?.text).map(([title, p]) => [title, p.asked])
    // Only when the page shows less than the whole text.
    const cutHere = [talk.first, prompt].some(p => (p.asked?.text ?? '').replace(/\s+/g, ' ').trim() !== p.text)
    // Each opens right under the buttons, so one open part closes the other.
    const parts = [['Check this number', sumOf(at.raw, tool)], ...(cutHere ? [['Full prompt', wholeOf(texts)]] : [])].map(([name, box]) => ({ box, b: button(name, () => {
      const open = box.hidden
      for (const p of parts) { p.box.hidden = !(open && p.box === box); p.b.ariaExpanded = String(!p.box.hidden) }
      if (open) { box.fill?.(); bring(box, 'nearest') }
    }) }))
    for (const p of parts) { p.box.hidden = true; p.b.ariaExpanded = 'false' }
    list.append(el('dt', '', ''), el('dd', '', ...parts.flatMap(p => [p.b, ' ']), ...parts.map(p => p.box)))
    told.replaceChildren(list)
  }
  go(start)
  const held = spikes.reduce((t, c) => t + c.cost, 0)
  return el('div', 'talk', head('Conversation', talk.title, `${talk.where} · ${many(calls.length, 'call')} · ${usd(talk.cost)}`, close),
    chartTitle(spikes.length ? `${many(spikes.length, 'call spike')}, ${usd(held)}` : 'No call spikes', `Each column is one call, oldest first. Click any to see what it was. Dashed line: 5x the average, ${usd(line)}.`), chart,
    el('div', 'one', name, meaning, told))
}

// One project as columns, one per conversation. A conversation spike opens as above.
export function projectView(data, tool, project, close) {
  const box = el('div', 'talk'), line = data.line.Conversations, { talks } = project, dark = talks.filter(t => t.cost >= line).length
  let open = null
  const shut = () => { open?.remove(); open = null }
  const chart = columns(talks.map((t, i) => [t.cost, i]), line, {
    W: room(82), H: 180, bg: '#f5f5f5', hue: HUE[tool], top: podium(talks, line), label: `${many(talks.length, 'conversation')} in order`,
    pick: i => {
      shut()
      chart.redraw(i)
      open = talkView(data, tool, talks[i].calls.reduce((a, b) => b.cost > a.cost ? b : a), () => { shut(); chart.redraw(null) })
      box.after(open)
      bring(open, 'nearest')
    },
  })
  box.append(head('Project', project.name, `${project.where} · ${usd(project.cost)}`, close),
    chartTitle(dark ? `${many(dark, 'conversation spike')}, ${usd(talks.reduce((t, x) => t + (x.cost >= line ? x.cost : 0), 0))}` : 'No conversation spikes', `Each column is one conversation, oldest first. Click any to open it. Dashed line: 5x the average, ${usd(line)}.`), chart)
  box.classList.add('project')
  box.drop = shut
  return box
}

const reason = (l, x) => {
  if (l.word === 'projects') return x.where
  if (l.word !== 'calls') return `${many(x.calls.length, 'call')} · ${x.where}`
  const wait = x.open.gap >= 300 && x.open.before.split(' · ')[0]
  return wait ? `After ${wait}` : `Mostly ${SORT[x.kind][0].toLowerCase()} · ${x.where}`
}
const spikeLine = (l, x, tool) => {
  const a = el('a', '', el('span', '', el('b', '', x.name)), el('b', '', usd(x.cost)), el('small', '', reason(l, x)), el('small', 'times', `${x.cost < l.line ? (x.cost / l.line * 5).toFixed(1) : n(Math.round(x.cost / l.line * 5))}x average`))
  a.href = detailsUrl(tool, l.word, l.shown.indexOf(x))
  a.title = `${x.name} · ${x.where}`
  return a
}
const lead = data => { const l = data.levels[1]; return l.spikes.length ? el('p', 'lead', `${n(l.spikes.length)} of your ${many(l.all, l.one)} cost ${Math.round(100 * l.cost / data.total)}% of the total.`) : null }
// What the words of a section mean, behind one button beside its title. It opens in place, so it never covers anything.
const APP = { claude: 'Claude Code', codex: 'Codex' }
export const LEVEL = {
  projects: tool => ['Project', `A folder you worked in with ${APP[tool]}. Its cost is all the conversations started there.`],
  conversations: tool => ['Conversation', `One session with ${APP[tool]}, from its first prompt to its last.`],
  prompts: () => ['Prompt', 'One message that starts work: yours, another agent’s or an automatic one.'],
  calls: () => ['Call', 'One request to the model. One prompt can take many, for example one after each file it reads.'],
}
const GROWS = {
  write: 'Big when much is new at once: long files or results, or the first call after the conversation was compacted.',
  read: 'Grows with the length of the conversation.',
  exp1h: 'The longer the conversation, the more it costs.', exp5m: 'The longer the conversation, the more it costs.',
  input: 'Big when much of the conversation is not in the cache.', resent: 'The longer the conversation, the more it costs.', output: 'Big when it writes or thinks a lot.',
}
export const terms = tool => (tool === 'codex' ? ['read', 'resent', 'input', 'output', 'write'] : ['write', 'read', 'exp1h', 'exp5m', 'input', 'output'])
  .map(k => [k === 'input' && tool === 'claude' ? 'Input, search' : SORT[k][0], `${SORT[k][1]}${k === 'input' && tool === 'claude' ? ', and web searches' : ''}. ${GROWS[k]}`])
// Counted, not guessed: which part was the biggest in each call spike.
const causes = calls => 'The biggest part of its cost anatomy.' + (calls.spikes.length ? ` In your ${many(calls.spikes.length, 'call spike')}: ` + [...calls.sorts].sort((a, b) => b[1] - a[1]).map(([k, count]) => `${SORT[k][0].toLowerCase()} in ${n(count)}`).join(', ') + '.' : '')
export function titled(title, rows, tag = 'h2') {
  const b = el('button', 'explain', 'Explanation'), list = el('dl', 'meaning', ...rows.map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v))))
  b.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9"/><path d="M10 9v5.5"/><path d="M10 5.7v.1"/></svg>')
  b.type = 'button'
  b.ariaExpanded = 'false'
  list.hidden = true
  b.onclick = () => { list.hidden = !list.hidden; b.ariaExpanded = String(!list.hidden) }
  return [el('div', 'titled', el(tag, '', title), b), list]
}
// The section on the Costs page: four levels, each bar the same total. Everything opens the details page.
export function section(data, tool) {
  const s = el('section', 'spikes', ...titled('Cost spikes', data.levels.map(l => LEVEL[l.word](tool))), lead(data), el('p', 'rule', 'A spike costs at least 5x the average project, conversation, prompt or call.'),
    el('div', 'heads', el('span', '', `The same total, ${usd(data.total)}, on 4 levels: big picture to small`), el('span', '', 'Biggest spikes')))
  for (const l of data.levels) {
    const share = Math.round(100 * l.cost / data.total), rest = 100 - share, bar = el('div', 'split'), fill = el('i'), others = l.all - l.spikes.length
    fill.style.width = share + '%'
    if (share) bar.append(fill)
    if (share >= 12) fill.append(share + '%'); else bar.append(el('span', 'out', share + '%'))
    if (rest >= 8) bar.append(el('span', share >= 12 && rest < 14 ? 'rest tight' : 'rest', rest + '%'))
    const more = el('a', 'pill', 'View details')
    more.href = detailsUrl(tool, l.word)
    more.setAttribute('aria-label', 'View details: ' + l.word)
    const none = l.spikes.length ? null : el('p', 'none', l.all === 1 ? `There is only one ${l.one}` : `None of the ${n(l.all)} ${l.word} costs 5x the average. The biggest:`)
    const names = el('div', none ? 'plain' : '', none, el('ul', 'names', ...l.shown.slice(0, 3).map(x => el('li', '', spikeLine(l, x, tool)))))
    s.append(el('div', 'level', el('div', '', el('div', 'title', el('h3', '', l.level), more), bar, el('div', 'sides',
      el('span', '', el('b', '', l.spikes.length ? many(l.spikes.length, 'spike') : 'No spikes'), ' · ' + usd(l.cost)),
      el('span', '', `${l.spikes.length ? many(others, 'other') : 'All ' + n(l.all)} · ${usd(Math.max(0, data.total - l.cost))}`))), names))
  }
  return s
}

// What each kind of spike is, in plain words. Cache words follow the price pages; the re-write is the part the cache already held.
const SORT = {
  exp1h: ['1h cache re-write', 'Already in the cache, written again after more than an hour without a call'],
  exp5m: ['5min cache re-write', 'Already in the cache, written again after more than 5 minutes without a call'],
  output: ['Output', 'What the model produced, its thinking included'],
  write: ['Cache write', 'New text saved to the cache, so later calls can read it'],
  read: ['Cache read', 'The conversation so far, read again from the cache'],
  input: ['Input', 'Text sent without the cache, at the full input price'],
  resent: ['Input re-sent', 'Sent before, and sent again at the full input price after more than 30 minutes without a call'],
  you: ['Your prompts', 'Typed by you'], agent: ['Agents', 'Written by another agent or session'], tool: ['Automatic messages', 'For example a background command that finished'], none: ['No readable prompt', 'The trace doesn’t hold its text'],
}
// Kinds as bars. A click opens the biggest spikes of that kind right under it and closes the other kind. The clicked bar stays where it is on the screen.
function sorts(l, tool, open, close) {
  const all = []
  return el('div', 'sorts', ...l.sorts.map(([kind, count, cost]) => {
    const [name, what] = SORT[kind], bar = el('i'), b = el('button', 'sort', el('span', 'what', el('b', '', name), el('small', '', what)), el('span', 'track', bar, el('b', '', usd(cost)), el('span', '', many(count, 'spike'))))
    const top = l.spikes.filter(x => x.kind === kind).slice(0, 5), inside = el('div', 'inside', el('p', '', count > top.length ? `The ${top.length} biggest` : count > 1 ? `All ${count}, biggest first` : 'The only one'),
      el('ul', 'names', ...top.map(x => { const a = spikeLine(l, x, tool); a.onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); open(l.spikes.indexOf(x), a, a.closest('.kind')) }; return el('li', '', a) })))
    b.type = 'button'
    bar.style.width = `calc(min(300px, 100% - 200px) * ${cost / l.sorts[0][2]})`
    b.ariaExpanded = 'false'
    inside.hidden = true
    all.push({ b, inside })
    b.onclick = () => {
      const show = inside.hidden, y = b.getBoundingClientRect().top
      close()
      for (const k of all) { k.inside.hidden = !(show && k.b === b); k.b.ariaExpanded = String(!k.inside.hidden) }
      scrollBy({ top: b.getBoundingClientRect().top - y, behavior: 'instant' })
    }
    return el('div', 'kind', b, inside)
  }))
}

// The details page of one level: all its items with the spikes standing out, what the spikes were, and the five biggest.
export function details(data, tool, word) {
  const l = data.levels.find(x => x.word === word), slot = el('div', 'slot'), ranked = el('section'), back = el('a', 'pill', '‹ All costs')
  back.href = '#' + tool
  const levels = el('nav', 'levels', ...data.levels.map(x => { const a = el('a', '', x.level); a.href = detailsUrl(tool, x.word); if (x === l) a.setAttribute('aria-current', 'page'); return a }))
  levels.setAttribute('aria-label', 'Level')
  let view = null, row = null
  const close = () => { view?.drop?.(); view?.remove(); row?.removeAttribute('aria-current'); view = row = null; slot.remove(); chart.size(260); chart.redraw(null) }
  // From the chart it opens under the chart. From a list it opens under what was clicked, and the chart far above stays as it is.
  const open = (i, from, under) => {
    const y = from?.getBoundingClientRect().top
    close()
    const x = l.shown[i], done = () => { close(); from?.focus({ preventScroll: true }); if (from) bring(from, 'center') }
    view = x.open ? talkView(data, tool, x.open, done) : projectView(data, tool, x, done)
    slot.append(view)
    if (under) {
      row = from
      row.setAttribute('aria-current', 'true')
      under.append(slot)
      scrollBy({ top: from.getBoundingClientRect().top - y, behavior: 'instant' })
      bring(from, 'start', slot)
    } else {
      chart.size(90)
      chart.parentElement.after(slot)
      bring(chart, 'start', slot)
    }
    chart.redraw(i)
  }
  const chart = spectrum(l, tool, i => open(i))
  const list = () => {
    const top = l.shown.slice(0, 5), what = l.spikes.length ? `${l.one} spikes` : l.word
    ranked.append(el('h2', '', top.length > 1 ? `The ${top.length} biggest ${what}` : l.spikes.length ? `The biggest ${l.one} spike` : `The only ${l.one}`), el('ol', l.spikes.length ? 'biggest' : 'biggest plain', ...top.map((x, i) => {
      const go = button(x.open ? 'See it in its conversation' : 'See its conversations', () => open(i, go, li)), li = el('li', '', el('div', 'rank', String(i + 1)), el('div', '', el('h3', '', x.name), el('p', '', x.where), facts(l.facts(x)), go),
        el('div', '', el('div', 'cost', usd(x.cost)), anatomy(l.kinds(x), tool)))
      return li
    })))
  }
  const bar = el('div', 'bar-top', back, levels)
  new IntersectionObserver(([e]) => bar.classList.toggle('stuck', e.intersectionRatio < 1), { rootMargin: `-${document.querySelector('.appbar').offsetHeight + 1}px 0px 0px 0px`, threshold: [1] }).observe(bar)
  const page = el('div', 'details', bar,
    el('div', 'band', el('h1', '', l.level.slice(0, -1) + ' spikes'), el('div', 'total', usd(l.cost)), el('p', '', `${n(l.spikes.length)} of ${many(l.all, l.one)}`), el('p', '', `${pct(l.cost, data.total)} of ${usd(data.total)}`)),
    el('section', '', ...titled(`All ${l.word}`, [LEVEL[l.word](tool), ...(l.spikes.length ? [['Dark column', `One ${l.one} spike. Red: the three biggest.`]] : []),
        ['Light column', l.size > 1 ? `${n(l.size)} ${l.spikes.length ? 'other ' : ''}${l.word}, as tall as the most expensive of them.` : `One ${l.spikes.length ? 'other ' : ''}${l.one}.`], ['Dashed line', `5x the average ${l.one}. From here up it is a ${l.one} spike.`]]),
      el('p', 'rule', (l.spikes.length ? 'Click a dark or red column to open it. ' : `${l.all === 1 ? `There is only one ${l.one}` : `None of the ${n(l.all)} ${l.word} costs 5x the average`}. Click a column to open ${l.size > 1 ? 'the most expensive one in it' : 'it'}. `) + `Dashed line: 5x the average ${l.one}, ${usd(l.line)}.`), chart))
  if (l.spikes.length) {
    page.append(el('section', '', ...titled(l.spikes.length === 1 ? `The ${l.one} spike, summed up` : `All ${n(l.spikes.length)} ${l.one} spikes, summed up`, [[`${l.level.slice(0, -1)} spike`, `A ${l.one} that costs at least 5x the average ${l.one}.`], ...terms(tool)]), l.sorts.length > 1 ? sorts(l, tool, open, close) : null,
      el('div', 'typical', facts(l.typical), l.word === 'calls' ? null : el('div', '', el('p', '', 'Cost anatomy'), anatomy(l.kinds(), tool)))))
  }
  page.append(ranked)
  list()
  return { page, open: i => { if (l.shown[i]) open(i) } }
}
