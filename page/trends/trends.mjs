// The Trends page: this day, week and month next to the ones before, and what the chosen one is made of.
import { dollars } from '/costs/amounts.mjs'
import { built, overview } from '/costs/data.mjs'
import { measure, period, samePoint, typed } from '/costs/trends-data.mjs'
import { LEVELS, TOOLS } from '/page/overview/charts.mjs'
import { el, many, n, titled } from '/page/overview/dom.mjs'

const KINDS = { day: 14, week: 8, month: 6 }
const app = document.querySelector('#app'), now = Date.now(), NAMES = { claude: 'Claude Code', codex: 'Codex' }
const back = { day: 0, week: 0, month: 0 }
let sides = null, records = [], chosen = null, newest = 'claude', progress = 'Reading your traces'

const say = (t, how) => new Date(t).toLocaleDateString('en-US', how)
const short = t => say(t, { month: 'short', day: 'numeric' })
const week = (a, b) => `${short(a)}–${new Date(a).getMonth() === new Date(b).getMonth() ? new Date(b).getDate() : short(b)}`
const clock = new Date(now).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const named = p => p.back === 0 ? { day: 'Today', week: 'This week', month: 'This month' }[p.kind]
  : p.kind === 'month' ? say(p.from, { month: 'long' }) : p.kind === 'week' ? week(p.from, p.to - 1) : p.back === 1 ? 'Yesterday' : say(p.from, { weekday: 'short', month: 'short', day: 'numeric' })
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

// One point per period, the newest on the right. The two graphs of a card share their places.
// With `part`, the dark line is the cost up to this same point of each period and the pale line the whole of the finished ones.
function graph(all, value, part, kind, height) {
  const slots = all.length, W = 100 / slots, PAD = 6, max = Math.max(...all.map(x => value(x.whole) ?? 0)) || 1
  const X = x => (slots - .5 - x.p.back) * W, Y = v => height - PAD - (height - 2 * PAD) * v / max
  const box = svg('svg', { viewBox: `0 0 100 ${height}`, preserveAspectRatio: 'none', height, role: 'img', 'aria-label': all.map(x => `${named(x.p)} ${value(x.whole) == null ? 'none' : dollars(value(x.whole))}`).join(', ') })
  const dot = (x, v, cls) => svg('path', { d: `M${X(x)} ${Y(v)}h0`, class: 'dot ' + cls })
  // A period without a value breaks the line. A point with no neighbour is a dot.
  const line = (list, of, cls) => {
    const runs = [[]]
    for (const x of list) of(x) == null ? runs.push([]) : runs.at(-1).push(x)
    return runs.filter(r => r.length).map(r => r.length > 1 ? svg('path', { d: 'M' + r.map(x => `${X(x)} ${Y(of(x))}`).join('L'), class: 'trend ' + cls }) : dot(r[0], of(r[0]), cls))
  }
  const whole = x => value(x.whole), hits = all.map(x => {
    const g = svg('g', {}, svg('rect', { x: X(x) - W / 2, width: W, y: 0, height, class: 'hit' }), svg('title', {}, `${named(x.p)}: ${whole(x) == null ? 'no prompts' : dollars(whole(x))}${x.cut ? ', from ' + x.cut : ''}`))
    g.onclick = e => { e.stopPropagation(); back[kind] = x.p.back; chosen = kind; show() }
    return g
  })
  const on = all.find(x => x.p.back === back[kind])
  box.append(...hits, ...(part ? line(all.filter(x => x.p.back), whole, 'rest') : []), ...line(all, part ?? whole, 'done'), ...(on && whole(on) != null ? [dot(on, whole(on), 'on')] : []))
  return box
}

function card(kind, d) {
  const all = [], first = d.start
  for (let i = KINDS[kind] - 1; i >= 0; i--) {
    const p = period(kind, now, i)
    if (p.to > first) all.push({ p, cut: kind !== 'day' && p.from < first ? short(first) : '', whole: d.at(p.from, p.to), part: d.at(p.from, i ? samePoint(p, now) : p.to) })
  }
  const p = period(kind, now, back[kind]), prev = period(kind, now, back[kind] + 1)
  const a = d.at(p.from, p.to), full = first <= prev.from || (kind === 'day' && first < prev.to), b = full ? d.at(prev.from, p.back ? prev.to : samePoint(prev, now)) : null
  const pick = el('button', 'pick', named(p)), than = el('span', '', b ? 'vs ' + before(p) : 'no comparison')
  if (!b) than.title = `Traces start ${short(first)}, so there is no full ${kind} before this one.`
  pick.type = 'button'
  pick.setAttribute('aria-pressed', String(chosen === kind))
  const last = p.back ? el('button', 'reset', 'Back to ' + named(period(kind, now, 0)).toLowerCase()) : el('span', '', named(p))
  if (p.back) last.onclick = e => { e.stopPropagation(); back[kind] = 0; chosen = kind; show() }
  const e = el('section', 'period', el('div', 'line', pick, than),
    el('div', 'line', el('div', 'sum', dollars(a.cost)), b && change(a.cost, b.cost)),
    graph(all, x => x.cost, x => x.part.cost, kind, 64),
    el('div', 'line each', el('span', '', el('b', '', a.each == null ? '–' : dollars(a.each)), ' per prompt'), b && change(a.each, b.each)),
    el('div', 'count', `${many(a.prompts, 'prompt')}${b ? `, ${n(b.prompts)} before` : ''}`),
    graph(all, x => x.each, null, kind, 40),
    el('div', 'axis', el('span', '', all.length > 1 ? named(all[0].p) : ''), last))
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
  ['Graphs', 'One point per day, week or month; click one to see it. In the cost graph the dark line is the cost up to this same point of each, the pale line the whole cost of the finished ones.'],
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
  chosen ??= Object.keys(KINDS).find(k => d.at(period(k, now, 0).from, Infinity).calls) ?? 'day'
  const cards = Object.fromEntries(Object.keys(KINDS).map(k => [k, card(k, d)])), c = cards[chosen]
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
