// The Trends page: this day, week and month next to the ones before, and what the chosen one is made of.
import { built, isReview, overview } from '/costs/overview/data.mjs'
import { measure, parts, period, samePoint, typed } from '/costs/trends/trends-data.mjs'
import { dollars } from '/costs/units/amounts.mjs'
import { many, TOOLS as NAMED } from '/costs/words.mjs'
import { el, pct, titled } from '/page/overview/elements/dom.mjs'
import { codexFamilies, LEVELS, TOOLS } from '/page/overview/sections/totals/charts.mjs'
import { newestTool, readAll } from '/page/traces.mjs'

const KINDS = ['day', 'week', 'month']
const app = document.querySelector('#app'), now = Date.now()
const back = { day: 0, week: 0, month: 0 }
let sides = null, records = [], chosen = null, picked = null, newest = 'claude', progress = 'Reading your traces'

const say = (t, how) => new Date(t).toLocaleDateString('en-US', how)
const short = t => say(t, { month: 'short', day: 'numeric' })
const span = (a, b) => `${short(a)}–${new Date(a).getMonth() === new Date(b).getMonth() ? new Date(b).getDate() : short(b)}`
const clock = new Date(now).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const named = p => p.back === 0 ? { day: 'Today', week: 'This week', month: 'This month' }[p.kind]
  : p.kind === 'month' ? say(p.from, { month: 'long' }) : p.kind === 'week' ? span(p.from, p.to - 1) : p.back === 1 ? 'Yesterday' : say(p.from, { weekday: 'short', month: 'short', day: 'numeric' })
// What a period is compared with. One that still runs: the one before, up to the same point.
const before = p => {
  const prev = period(p.kind, now, p.back + 1), end = samePoint(prev, now) - 1, day = t => say(t, { weekday: 'short' })
  if (p.back) return p.kind === 'month' ? say(prev.from, { month: 'long' }) : p.kind + ' before'
  if (p.kind === 'day') return `yesterday by ${clock}`
  const [from, to] = p.kind === 'week' ? [day(prev.from), day(end)] : [short(prev.from), new Date(end).getDate()]
  return (p.kind === 'week' ? 'last ' : '') + (new Date(prev.from).getDate() === new Date(end).getDate() ? from : `${from}–${to}`)
}
const svg = (tag, at, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); e.append(...kids); return e }

function change(a, b) {
  if (a == null || b == null) return null
  const d = a - b
  return el('span', 'change', Math.abs(d) < .005 ? 'the same' : `${d > 0 ? '▲' : '▼'} ${dollars(Math.abs(d))} ${d > 0 ? 'more' : 'less'}`)
}

const shape = (cls, d) => svg('path', { class: cls, d })
// `lines`: { cls, values, dots? }, each with one value per place. A place without a value breaks the line.
// `running`: the place that is not finished yet; the line to it is dashed.
function graph(places, lines, height, { on = -1, running = -1, click } = {}) {
  const W = 100 / places.length, PAD = 7, max = Math.max(0, ...lines.flatMap(l => l.values.map(v => v ?? 0))) || 1
  const X = i => (i + .5) * W, Y = v => height - PAD - (height - 2 * PAD) * v / max
  const box = svg('svg', { viewBox: `0 0 100 ${height}`, preserveAspectRatio: 'none', height, role: 'img', 'aria-label': places.join(', ') })
  places.forEach((words, i) => {
    const g = svg('g', click ? { class: 'open' } : {}, svg('rect', { x: i * W, width: W, y: 0, height, class: 'hit' }), svg('title', {}, words))
    if (click) g.onclick = e => { if (click(i) !== false) e.stopPropagation() }
    box.append(g)
  })
  for (const { cls, values, dots } of lines) values.forEach((v, i) => {
    if (v == null) return
    const next = values[i + 1]
    if (next != null) box.append(shape(`trend ${cls}${cls === 'this' && i + 1 === running ? ' running' : ''}`, `M${X(i)} ${Y(v)}L${X(i + 1)} ${Y(next)}`))
    if (dots || next == null && values[i - 1] == null) box.append(shape('dot ' + cls, `M${X(i)} ${Y(v)}h0`))
  })
  const v = lines.at(-1).values[on]
  if (v != null) box.append(shape('dot on', `M${X(on)} ${Y(v)}h0`))
  return box
}
const money = v => v == null ? 'no prompts' : dollars(v)
const go = (kind, to) => { back[kind] = to; picked = kind; show() }

const hour = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric' })
const label = (kind, x) => {
  const a = new Date(x.from).getDate(), b = new Date(x.to - 1).getDate()
  return kind === 'day' ? hour(x.from).replace(/\s/, '') : kind === 'week' ? say(x.from, { weekday: 'short' }) : a === b ? String(a) : `${a}–${b}`
}
const whole = (kind, x) => kind === 'day' ? `${short(x.from)}, ${hour(x.from)} – ${hour(x.to)}` : kind === 'week' ? say(x.from, { weekday: 'short', month: 'short', day: 'numeric' }) : span(x.from, x.to - 1)

// One box, one number, read from the top: what it is and how much it changed, the two amounts behind that, and where in
// the period they came from. The marks before the two names are the two lines of the graph.
function box(title, mineRow, was, difference, drawing, axis) {
  const row = (cls, [name, amount, count]) => {
    const e = el('div', 'row2 ' + cls, el('i'), el('span', '', name, count ? el('span', 'count', ', ' + count) : null), el('b', '', amount))
    if (count) e.title = `${name}: ${count}`
    return e
  }
  return el('section', 'box', el('div', 'line', el('h3', '', title), difference ?? el('span', 'none2', 'no comparison')), row('this', mineRow), row('was', was), drawing, axis)
}

function column(kind, d) {
  const first = d.start, p = period(kind, now, back[kind]), prev = period(kind, now, back[kind] + 1)
  const a = d.at(p.from, p.to), full = first <= prev.from || (kind === 'day' && first < prev.to), b = full ? d.at(prev.from, p.back ? prev.to : samePoint(prev, now)) : null
  const button = (cls, text, title, click) => { const e = el('button', cls, text); e.type = 'button'; e.title = title; e.onclick = x => { x.stopPropagation(); click() }; return e }

  const mine = parts(p), theirs = parts(prev), places = Array.from({ length: Math.max(mine.length, theirs.length) }, (_, i) => i)
  const read = l => places.map(i => l[i] && l[i].from < now && l[i].to > first ? d.at(l[i].from, l[i].to) : null)
  const x = read(mine), y = read(theirs), running = mine.findIndex(m => m.from <= now && m.to > now)
  const draw = value => graph(
    places.map(i => [[mine[i], x[i]], [theirs[i], y[i]]].filter(([m, v]) => m && v).map(([m, v]) => `${whole(kind, m)}: ${money(value(v))}`).join('\n') || 'No calls'),
    [{ cls: 'was', values: y.map(m => m && value(m)), dots: true }, { cls: 'this', values: x.map(m => m && value(m)), dots: true }], 52,
    { on: running, running, click: kind === 'week' && (i => { if (!x[i]) return false; let n = 0; while (period('day', now, n).from > mine[i].from) n++; go('day', n) }) })
  const axis = () => el('div', 'axis places', ...places.map(i => el(i === running ? 'b' : 'span', '', label(kind, mine[i] ?? theirs[i]))))

  const other = p.back ? kind === 'day' ? say(prev.from, { weekday: 'short' }) : named(prev) : { day: 'yesterday', week: 'last week', month: named(prev) }[kind]
  const until = p.back || !b ? named(prev) : { day: `Yesterday by ${clock}`, week: before(p).replace('last ', 'Last week, '), month: before(p) }[kind]
  const missing = b ? null : first < prev.to ? `from ${short(first)}` : 'no traces'
  const pick = button('pick', '', 'Show what it is made of', () => { picked = kind; show() })
  pick.append(named(p), el('span', '', ' vs ' + other))
  pick.setAttribute('aria-pressed', String(chosen === kind))
  const older = button('step', '‹', `The ${kind} before`, () => go(kind, p.back + 1)), newer = button('step', '›', `The ${kind} after`, () => go(kind, p.back - 1))
  older.disabled = prev.to <= first
  newer.disabled = !p.back
  const e = el('div', 'period',
    el('div', 'line top2', pick, el('div', 'steps', older, newer, p.back > 1 ? button('step', '»', 'Back to ' + named(period(kind, now, 0)).toLowerCase(), () => go(kind, 0)) : null)),
    box('Total cost', [named(p), dollars(a.cost)], [until, missing ?? dollars(b.cost)], b && change(a.cost, b.cost), draw(m => m.cost), axis()),
    box('Cost per prompt', [named(p), a.each == null ? '–' : dollars(a.each), many(a.prompts, 'prompt')], [until, missing ?? (b.each == null ? '–' : dollars(b.each)), b && many(b.prompts, 'prompt')], b && change(a.each, b.each), draw(m => m.each), axis()))
  e.classList.toggle('now', kind === 'day' && !p.back)
  e.classList.toggle('far', p.back > (kind === 'week' ? 0 : 1))
  e.classList.toggle('on', chosen === kind)
  e.onclick = () => { picked = kind; show() }
  return { e, p, a, b, other, until }
}

// A pie of shares, clockwise from the top in the order of its list. Both pies of a list are equally big: they show the mix, the amounts under them the size.
function pie(cls, title, rows) {
  const t = rows.reduce((x, r) => x + r.v, 0), e = svg('svg', { viewBox: '-51 -51 102 102', class: 'pie ' + cls, role: 'img', 'aria-label': `${title}: ${rows.map(r => `${r.name} ${pct(r.v, t || 1)}`).join(', ')}` })
  if (!t) e.append(svg('circle', { r: 49, class: 'empty' }))
  let at = 0
  const point = a => `${50 * Math.sin(a)} ${-50 * Math.cos(a)}`
  for (const r of rows) {
    if (!r.v) continue
    const to = at + 2 * Math.PI * r.v / t, words = svg('title', {}, `${title}, ${r.name}: ${dollars(r.v)}, ${pct(r.v, t)}`)
    e.append(r.v / t > .9999 ? svg('circle', { r: 50, fill: r.color }, words) : svg('path', { d: `M0 0L${point(at)}A50 50 0 ${to - at > Math.PI ? 1 : 0} 1 ${point(to)}Z`, fill: r.color, class: 'slice' }, words))
    at = to
  }
  return e
}
// Grey steps for the thinking levels, dark is more thinking: the colours of the tool already name its models.
const GREYS = ['#262626', '#6b6b6b', '#a3a3a3', '#cfcfcf', '#e6e6e6']

// What a period is made of, now and before. Model and effort are a few parts of one whole: pies. Cache and output has more
// parts of about the same size, which are hard to tell apart as slices: bars on one scale.
function anatomy(id, { p, a, b, other, until }) {
  const tool = TOOLS[id], total = split => has => Object.entries(split).filter(([m]) => has(m)).reduce((t, [, k]) => t + Object.values(k).reduce((x, y) => x + y, 0), 0)
  const kind = (s, keys) => Object.values(s.split).reduce((t, m) => t + keys.reduce((x, k) => x + (m[k] ?? 0), 0), 0)
  const union = Object.fromEntries([...Object.entries(b?.split ?? {}), ...Object.entries(a.split)])
  const levels = [...new Set([...Object.keys(LEVELS), ...Object.keys(a.effort), ...Object.keys(b?.effort ?? {})])]
  const used = l => l.filter(x => x.v > 0 || x.was > 0), down = (x, y) => y.v - x.v || y.was - x.was
  const models = used((id === 'codex' ? codexFamilies : tool.models)(union).map(m => ({ name: m.name, color: m.color, v: total(a.split)(m.has), was: total(b?.split ?? {})(m.has) }))).sort(down)
  let efforts = used(levels.map(k => ({ name: LEVELS[k] ?? (k || 'Not recorded'), v: a.effort[k] ?? 0, was: b?.effort[k] ?? 0 })))
  if (efforts.length > GREYS.length) { // the smallest levels together, so that every slice can be seen
    const top = [...efforts].sort((x, y) => y.v + y.was - x.v - x.was).slice(0, GREYS.length - 1), rest = efforts.filter(x => !top.includes(x))
    efforts = [...efforts.filter(x => top.includes(x)), { name: 'Other', v: rest.reduce((t, x) => t + x.v, 0), was: rest.reduce((t, x) => t + x.was, 0) }]
  }
  efforts.forEach((x, i) => { x.color = GREYS[i] })
  const sorts = used(tool.rows.map(([name, ...keys]) => ({ name, v: kind(a, keys), was: b ? kind(b, keys) : 0 }))).sort(down)
  // The head of a narrow column: a short name. The whole one stands beside the title, with the calls.
  const head = x => p.kind === 'month' ? say(x.from, { month: 'short' }) : x.back > 1 || p.back ? short(x.from) : x.back ? { day: 'Yesterday', week: 'Last week' }[p.kind] : named(x)
  const key = (cls, name, calls) => el('span', 'key2 ' + cls, el('i'), name + ' ', el('b', '', many(calls, 'call')))
  const prev = period(p.kind, now, p.back + 1), none = l => l.length ? null : el('p', 'none2', 'No calls')
  const amount = (cls, v, l, of) => el('span', 'amount ' + cls, dollars(v), el('small', '', ' ' + pct(v, l.reduce((t, x) => t + x[of], 0) || 1)))
  const pies = (title, l) => el('div', '', el('div', 'part', el('h3', '', title), el('span', 'head2', head(p)), b && el('span', 'head2', head(prev))),
    l.length ? el('div', 'part round', el('span'), pie('this', head(p), l), b && pie('was', head(prev), l.map(x => ({ ...x, v: x.was })))) : null,
    ...l.map(x => { const mark = el('i'); mark.style.background = x.color; return el('div', 'part', el('span', 'kind', mark, x.name), amount('this', x.v, l, 'v'), b && amount('was', x.was, l, 'was')) }), none(l))
  const most = Math.max(...sorts.flatMap(x => [x.v, x.was])) || 1
  const bar = (cls, v) => { const e = el('i', cls); e.style.width = v ? `max(2px, ${100 * v / most}%)` : '0'; return e }
  const bars = (title, l) => el('div', 'bars', el('div', 'part', el('h3', '', title), el('span', 'head2', head(p)), b && el('span', 'head2', head(prev))),
    ...l.map(x => el('div', 'part', el('span', '', x.name), el('div', 'pair', bar('this', x.v), b && bar('was', x.was)), amount('this', x.v, l, 'v'), b && amount('was', x.was, l, 'was'))), none(l))
  return el('section', b ? 'anatomy' : 'anatomy alone',
    el('div', 'line', el('h2', '', named(p), b && el('span', '', ' vs ' + other), ': what it is made of'), el('div', 'keys', key('this', named(p), a.calls), b && key('was', until, b.calls))),
    el('div', 'lists', pies('Model', models), pies('Thinking effort', efforts), bars('Cache and output', sorts)))
}

const meaning = id => [
  ['More or less', 'A day, week or month that still runs is compared with the one before up to the same point. A finished one is compared with the whole one before.'],
  ['Cost per prompt', id === 'codex' ? 'The whole cost divided by the prompts you typed, also those you sent while Codex was working. Your answers to its questions and messages from agents add cost, but are not counted as prompts.'
    : 'The whole cost divided by the prompts you typed, also those you sent while Claude was working. Messages from agents and automatic ones add cost, but are not counted as prompts.'],
  ['Graphs', 'A day is drawn by 4 hours, a week by its days, a month by its weeks, counted from the 1st. The coloured line is the chosen one, the grey line the one before. Dashed: not finished yet. Click a day of a week to see it.'],
  ['What it is made of', 'The pies show how the cost was shared out; both are equally big, whatever the total. The bars share one scale, so a bar twice as long is twice the cost, now or before.'],
  ['Amounts', 'API list price, as on the Costs page. Calls not priced: their model has no published price, so no amount here has them.'],
]
const head = id => titled(`${NAMED[id].name}: more or less than before?`, meaning(id), 'h1')
let intro = null
function show() {
  const hash = location.hash.slice(1).split('/')[0], id = TOOLS[hash] ? hash : newest, s = sides?.[id]
  document.documentElement.dataset.tool = id
  document.title = `Simple · ${NAMED[id].name} · TokenCostLens`
  for (const a of document.querySelectorAll('.switch a')) a.dataset.tool === id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')
  for (const a of document.querySelectorAll('#menu [data-page]')) a.href = a.dataset.page + '#' + id
  if (intro?.id !== id) intro = { id, parts: head(id) }
  if (progress || !s?.calls.length) return app.replaceChildren(...intro.parts, el('p', 'wait', progress || `No ${NAMED[id].name} calls found in your traces.`))
  const calls = s.calls.filter(c => c.time), prompts = typed(s.calls)
  const d = { start: s.start, at: (from, to) => measure(id, calls, prompts, from, to) }
  // A day without calls has nothing to take apart, so the page starts with the first period that has some.
  chosen = picked ?? KINDS.find(k => d.at(period(k, now, 0).from, Infinity).calls) ?? 'day'
  const cards = Object.fromEntries(KINDS.map(k => [k, column(k, d)])), c = cards[chosen]
  const unpriced = built(records)[id].incomplete.noPrice.filter(x => x.time >= c.p.from && x.time < c.p.to)
  app.replaceChildren(...intro.parts, el('div', 'periods', ...Object.values(cards).map(c => c.e)), anatomy(id, c))
  intro.parts[0].querySelector('.left')?.remove()
  if (unpriced.length) intro.parts[0].append(el('span', 'left', `${named(c.p)}: ${many(unpriced.length, unpriced.every(x => isReview(x.model)) ? 'reviewer call' : 'call')} not priced`))
}

async function load() {
  const read = await readAll(({ records, files }) => {
    const at = app.querySelector('.wait')
    if (at) at.textContent = `Reading your traces: ${records.length} of ${files}`
  })
  records = read.records
  sides = overview(records)
  newest = newestTool(records)
  progress = ''
  show()
}
addEventListener('hashchange', show)
show()
load().catch(e => { console.error(e); progress = 'The app stopped before every trace was read. Start it again and reload this page.'; show() })
