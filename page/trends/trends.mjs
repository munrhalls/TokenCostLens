// The Trends page: this day, week and month next to the ones before, and what the chosen one is made of.
import { dollars } from '/costs/amounts.mjs'
import { built, overview } from '/costs/data.mjs'
import { measure, parts, period, samePoint, typed } from '/costs/trends-data.mjs'
import { LEVELS, TOOLS } from '/page/overview/charts.mjs'
import { el, many, n, titled } from '/page/overview/dom.mjs'

const KINDS = ['day', 'week', 'month'], DAYS = 14
const app = document.querySelector('#app'), now = Date.now(), NAMES = { claude: 'Claude Code', codex: 'Codex' }
const back = { day: 0, week: 0, month: 0 }
let sides = null, records = [], chosen = null, newest = 'claude', progress = 'Reading your traces'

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
const go = (kind, to) => { back[kind] = to; chosen = kind; show() }

// Today's card: the last 14 days. Dark is the cost up to this time of each day, pale the whole of the finished ones.
function dayGraphs(d, first) {
  const all = [], last = Math.max(0, back.day - DAYS + 1)
  for (let i = last + DAYS - 1; i >= last; i--) { const p = period('day', now, i); if (p.to > first) all.push({ p, whole: d.at(p.from, p.to), part: d.at(p.from, samePoint(p, now)) }) }
  const on = all.findIndex(x => x.p.back === back.day), click = i => go('day', all[i].p.back)
  return [
    graph(all.map(x => `${named(x.p)}: ${dollars(x.whole.cost)}`), [{ cls: 'rest', values: all.map(x => x.p.back ? x.whole.cost : null) }, { cls: 'done', values: all.map((x, i) => i === on ? x.p.back ? x.part.cost : x.whole.cost : x.part.cost) }], 72, { on, click }),
    graph(all.map(x => `${named(x.p)}: ${money(x.whole.each)}`), [{ cls: 'done', values: all.map(x => x.whole.each) }], 44, { on, click }),
    el('div', 'axis', el('span', '', named(all[0].p)), el('span', '', named(all.at(-1).p))),
  ]
}

// A week by its days, a month by its weeks. The coloured line is the chosen one, the grey line the one before, place by place.
function partGraphs(d, first, p, prev) {
  const mine = parts(p), theirs = parts(prev), count = Math.max(mine.length, theirs.length), week = p.kind === 'week'
  const read = l => Array.from({ length: count }, (_, i) => l[i] && l[i].from < now && l[i].to > first ? d.at(l[i].from, l[i].to) : null)
  const a = read(mine), b = read(theirs), running = mine.findIndex(x => x.from <= now && x.to > now)
  const label = x => week ? say(x.from, { weekday: 'short' }) : new Date(x.from).getDate() === new Date(x.to - 1).getDate() ? String(new Date(x.from).getDate()) : `${new Date(x.from).getDate()}–${new Date(x.to - 1).getDate()}`
  const words = value => Array.from({ length: count }, (_, i) => [[mine[i], a[i]], [theirs[i], b[i]]].filter(([x, m]) => x && m).map(([x, m]) => `${week ? say(x.from, { weekday: 'short', month: 'short', day: 'numeric' }) : span(x.from, x.to - 1)}${x.from < first && !week ? ', from ' + short(first) : ''}: ${money(value(m))}`).join('\n') || 'No traces')
  const draw = (value, height) => graph(words(value), [{ cls: 'was', values: b.map(m => m && value(m)), dots: true }, { cls: 'this', values: a.map(m => m && value(m)), dots: true }], height,
    { on: running, running, click: week && (i => { if (!a[i]) return false; let n = 0; while (period('day', now, n).from > mine[i].from) n++; go('day', n) }) })
  const axis = el('div', 'axis places', ...Array.from({ length: count }, (_, i) => el(i === running ? 'b' : 'span', '', label(mine[i] ?? theirs[i]))))
  return [draw(m => m.cost, 72), draw(m => m.each, 44), axis]
}

function card(kind, d) {
  const first = d.start, p = period(kind, now, back[kind]), prev = period(kind, now, back[kind] + 1)
  const a = d.at(p.from, p.to), full = first <= prev.from || (kind === 'day' && first < prev.to), b = full ? d.at(prev.from, p.back ? prev.to : samePoint(prev, now)) : null
  const button = (cls, text, click) => { const e = el('button', cls, text); e.type = 'button'; e.onclick = x => { x.stopPropagation(); click() }; return e }
  const pick = button('pick', named(p), () => { chosen = kind; show() }), than = el('span', '', b ? 'vs ' + before(p) : 'no comparison')
  if (!b) than.title = `Traces start ${short(first)}, so there is no full ${kind} before this one.`
  pick.setAttribute('aria-pressed', String(chosen === kind))
  const older = button('step', '‹', () => go(kind, p.back + 1)), newer = button('step', '›', () => go(kind, p.back - 1))
  older.ariaLabel = older.title = `The ${kind} before`
  newer.ariaLabel = newer.title = `The ${kind} after`
  older.disabled = prev.to <= first
  newer.disabled = !p.back
  const [costs, each, axis] = kind === 'day' ? dayGraphs(d, first) : partGraphs(d, first, p, prev)
  const e = el('section', 'period', el('div', 'line', pick, than),
    el('div', 'line', el('div', 'sum', dollars(a.cost)), el('div', 'steps', older, newer)),
    el('div', 'line', b && change(a.cost, b.cost) || el('span', '', '\u00a0'), p.back ? button('reset', 'Back to now', () => go(kind, 0)) : null),
    costs,
    el('div', 'line each', el('span', '', el('b', '', a.each == null ? '–' : dollars(a.each)), ' a prompt'), el('span', 'count', many(a.prompts, 'prompt'))),
    el('div', 'line', b && change(a.each, b.each) || el('span', '', '\u00a0'), b && el('span', 'count', `${n(b.prompts)} before`)),
    each, axis)
  e.classList.toggle('on', chosen === kind)
  e.onclick = () => { chosen = kind; show() }
  return { e, p, a, b }
}

// Three lists with the same row: name, dollars, and how much that changed.
function anatomy(id, { p, a, b }) {
  const tool = TOOLS[id], total = split => has => Object.entries(split).filter(([m]) => has(m)).reduce((t, [, k]) => t + Object.values(k).reduce((x, y) => x + y, 0), 0)
  const kind = (s, keys) => Object.values(s.split).reduce((t, m) => t + keys.reduce((x, k) => x + (m[k] ?? 0), 0), 0)
  const union = Object.fromEntries([...Object.entries(b?.split ?? {}), ...Object.entries(a.split)])
  const levels = [...new Set([...Object.keys(LEVELS), ...Object.keys(a.effort), ...Object.keys(b?.effort ?? {})])]
  const lists = [
    ['Model', tool.models(Object.keys(a.split).length ? a.split : union).map(m => [m.name, total(a.split)(m.has), total(b?.split ?? {})(m.has)])],
    ['Thinking effort', levels.map(k => [LEVELS[k] ?? (k || 'Not recorded'), a.effort[k] ?? 0, b?.effort[k] ?? 0])],
    ['Cache and output', tool.rows.map(([name, ...keys]) => [name, kind(a, keys), b ? kind(b, keys) : 0])],
  ]
  const delta = (x, y) => { const d = x - y; return Math.abs(d) < .005 ? '=' : (d > 0 ? '+' : '−') + dollars(Math.abs(d)) }
  return el('section', b ? 'anatomy' : 'anatomy alone',
    el('div', 'line', el('h2', '', `${named(p)}: what it is made of`), el('p', '', el('b', '', many(a.calls, 'call')), b ? `, ${n(b.calls)} ${p.back ? 'the ' + p.kind + ' before' : before(p)}` : '')),
    el('div', 'lists', ...lists.map(([title, rows]) => {
      const used = rows.filter(r => r[1] > 0 || r[2] > 0).sort((x, y) => y[1] - x[1]), max = Math.max(...used.map(r => r[1])) || 1
      return el('div', '', el('h3', '', title, b && used.length ? el('small', '', 'change') : null), ...used.map(([name, v, was]) => {
        const bar = el('i')
        bar.style.width = 100 * v / max + '%'
        return el('div', 'part', bar, el('span', '', name), el('b', '', dollars(v)), el('small', '', b ? delta(v, was) : ''))
      }), used.length ? null : el('p', 'change', 'No calls'))
    })))
}

const meaning = [
  ['More or less', 'A day, week or month that still runs is compared with the one before up to the same point. A finished one is compared with the whole one before.'],
  ['Cost per prompt', 'The whole cost divided by the prompts you typed. Messages from agents and automatic ones add cost, but are not counted as prompts.'],
  ['Days', 'The last 14 days; click one to see it. The dark line is the cost up to this time of each day, the pale line the whole day.'],
  ['Weeks and months', 'A week is drawn by its days, a month by its weeks, counted from the 1st. The coloured line is the chosen one, the grey line the one before. Dashed: not finished yet. Click a day of a week to see it.'],
  ['Amounts', 'API list price, as on the Costs page.'],
]
const head = id => titled(`${NAMES[id]}: more or less than before?`, meaning, 'h1')
let intro = null
function show() {
  const hash = location.hash.slice(1).split('/')[0], id = TOOLS[hash] ? hash : newest, s = sides?.[id]
  document.documentElement.dataset.tool = id
  document.title = `${NAMES[id]} trends · TokenCostLens`
  for (const a of document.querySelectorAll('.switch a')) a.dataset.tool === id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')
  for (const a of document.querySelectorAll('#menu [data-page]')) a.href = a.dataset.page + '#' + id
  if (intro?.id !== id) intro = { id, parts: head(id) }
  if (progress || !s?.calls.length) return app.replaceChildren(...intro.parts, el('p', 'wait', progress || `No ${NAMES[id]} calls found in your traces.`))
  const calls = s.calls.filter(c => c.time), prompts = typed(s.calls)
  const d = { start: s.start, at: (from, to) => measure(id, calls, prompts, from, to) }
  // A day without calls has nothing to take apart, so the page starts with the first period that has some.
  chosen ??= KINDS.find(k => d.at(period(k, now, 0).from, Infinity).calls) ?? 'day'
  const cards = Object.fromEntries(KINDS.map(k => [k, card(k, d)])), c = cards[chosen]
  const unpriced = built(records)[id].incomplete.noPrice.filter(x => x.time >= c.p.from && x.time < c.p.to).length
  app.replaceChildren(...intro.parts, el('div', 'periods', ...Object.values(cards).map(c => c.e)), anatomy(id, c), ...(unpriced ? [el('p', 'wait', `${many(unpriced, 'call')} without a published price, not in these amounts.`)] : []))
}

async function load() {
  const reader = (await fetch('/traces')).body.pipeThrough(new TextDecoderStream()).getReader()
  let tail = '', files = 0, complete = false
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    const lines = (tail + value).split('\n')
    tail = lines.pop()
    for (const line of lines) { const r = JSON.parse(line); if (r.done) complete = true; else if ('files' in r) files = r.files; else records.push(r) }
    const at = app.querySelector('.wait')
    if (at) at.textContent = `Reading your traces: ${records.length} of ${files}`
  }
  if (!complete) throw Error('stopped early')
  sides = overview(records)
  newest = sides.codex.end > sides.claude.end ? 'codex' : 'claude'
  progress = ''
  show()
}
addEventListener('hashchange', show)
show()
load().catch(e => { console.error(e); progress = 'The app stopped before every trace was read. Start it again and reload this page.'; show() })
