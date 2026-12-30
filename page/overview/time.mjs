// The time slice: one for both tools. A strip of days, and of hours once one or two days are chosen.
// Click a column for that day, drag for a range, pull an end to change it.
import { el, usd } from '/page/overview/spikes.mjs'

const dayOf = (t, add = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime() }
const text = (t, o) => new Date(t).toLocaleString('en-US', o)
const date = t => text(t, { month: 'short', day: 'numeric' }), hour = t => text(t, { hour: 'numeric' }), long = t => text(t, { weekday: 'short', month: 'short', day: 'numeric' })

// { from, to }: `to` is not in it any more. null is all time.
export const within = (slice, t) => !slice || (t >= slice.from && t < slice.to)
export function named({ from, to }) {
  const last = dayOf(to - 1), whole = dayOf(from) === from && dayOf(to) === to
  if (whole) return dayOf(from) === last ? long(from) : `${date(from)} – ${date(last)}`
  return dayOf(from) === last ? `${long(from)}, ${hour(from)} – ${hour(to)}` : `${date(from)}, ${hour(from)} – ${date(to)}, ${hour(to)}`
}

// tools: [{ name, color, calls: [{ time, cost }] }]. `follow` gets the slice while it is being dragged, `pick` the one chosen.
export const costIn = (tool, slice) => tool.calls.reduce((a, c) => within(slice, c.time) ? a + c.cost : a, 0)
export function strip(tools, slice, pick, follow) {
  const all = tools.flatMap(t => t.calls.filter(c => c.time)), now = Date.now()
  const first = dayOf(all.reduce((a, c) => Math.min(a, c.time), now)), days = [first]
  while (days.at(-1) <= now) days.push(dayOf(days.at(-1), 1))
  const what = el('b'), amounts = el('span', 'amounts')
  // The time the amounts belong to: what the pointer is on, or else what is chosen.
  const say = s => {
    what.textContent = s ? named(s) : 'All time'
    amounts.replaceChildren(...tools.map(t => { const e = el('span', '', `${t.name} ${usd(costIn(t, s))}`); e.style.color = t.color; return e }))
  }

  function row(edges, chosen, label, change) {
    const count = edges.length - 1, sums = edges.slice(1).map(() => tools.map(() => 0))
    tools.forEach((t, k) => { for (const c of t.calls) if (c.time >= edges[0] && c.time < edges[count]) { let a = 0, b = count; while (b - a > 1) { const m = (a + b) >> 1; c.time < edges[m] ? b = m : a = m } sums[a][k] += c.cost } })
    const max = Math.max(...sums.map(s => s.reduce((a, b) => a + b))) || 1
    const cols = sums.map((s, i) => {
      const bars = el('div', 'bars', ...s.map((v, k) => { const b = el('i'); b.style.cssText = `height:${v ? Math.max(3, 64 * v / max) : 0}px;background:${tools[k].color}`; return b }))
      return el('div', 'col', bars, el('small', '', label(edges[i], i)))
    })
    const box = el('div', 'cols', ...cols), ends = [el('u'), el('u')]
    box.style.gridTemplateColumns = `repeat(${count}, minmax(0, 1fr))`
    box.tabIndex = 0
    box.setAttribute('role', 'group')
    box.setAttribute('aria-label', count > 24 && edges === days ? 'Days' : 'Hours')
    let anchor = null, a = -1, b = -1
    if (chosen) { a = edges.findIndex(e => e >= chosen.from); b = edges.findIndex(e => e >= chosen.to) - 1 }
    const paint = () => {
      box.classList.toggle('some', a >= 0)
      cols.forEach((c, i) => c.classList.toggle('on', i >= a && i <= b && a >= 0))
      ends.forEach((e, i) => { e.hidden = a < 0; e.style.left = `${100 * (i ? b + 1 : a) / count}%` })
    }
    const at = e => { const r = box.getBoundingClientRect(); return Math.max(0, Math.min(count - 1, Math.floor((e.clientX - r.left) / r.width * count))) }
    const to = i => { a = Math.min(anchor, i); b = Math.max(anchor, i); paint(); const s = { from: edges[a], to: edges[b + 1] }; say(s); follow(s) }
    box.onpointerdown = e => { e.preventDefault(); box.setPointerCapture(e.pointerId); const end = ends.indexOf(e.target); anchor = end < 0 ? at(e) : end ? a : b; if (end < 0) to(anchor) }
    box.onpointermove = e => { if (anchor !== null) to(at(e)); else { const i = at(e); say({ from: edges[i], to: edges[i + 1] }) } }
    box.onpointerleave = () => { if (anchor === null) say(slice) }
    box.onpointerup = () => { if (anchor === null) return; anchor = null; change({ from: edges[a], to: edges[b + 1] }) }
    box.onkeydown = e => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!step) return
      e.preventDefault()
      const n = Math.max(0, Math.min(count - 1, (b < 0 ? count : b) + step))
      if (e.shiftKey && a >= 0) b = Math.max(a, n); else a = b = n
      change({ from: edges[a], to: edges[b + 1] })
    }
    box.append(...ends)
    paint()
    return box
  }

  const whole = slice && { from: dayOf(slice.from), to: dayOf(slice.to - 1, 1) }
  const months = el('div', 'months')
  months.style.gridTemplateColumns = `repeat(${days.length - 1}, minmax(0, 1fr))`
  for (let i = 0; i < days.length - 1;) {
    const d = new Date(days[i]); let n = i
    while (n < days.length - 1 && new Date(days[n]).getMonth() === d.getMonth()) n++
    const m = el('button', '', text(days[i], { month: n - i > 4 ? 'long' : 'short' })), s = { from: days[i], to: days[n] }
    m.type = 'button'; m.onclick = () => pick(s); m.style.gridColumn = `${i + 1} / ${n + 1}`
    months.append(m); i = n
  }
  const quick = (name, s) => { const e = el('button', 'pill', name); e.type = 'button'; e.onclick = () => pick(s); e.setAttribute('aria-pressed', String(s?.from === slice?.from && s?.to === slice?.to)); return e }
  const title = (name, how, ...more) => el('div', 'how', el('b', '', name), how, ...more)
  const today = dayOf(now), out = el('div', 'strip',
    el('div', 'said', what, amounts, el('div', 'quick', quick('Today', { from: today, to: dayOf(now, 1) }), quick('Last 7 days', { from: Math.max(first, dayOf(now, -6)), to: dayOf(now, 1) }), quick('All time', null))),
    title('Cost per day', 'Click a day, or drag across several.'), months, row(days, whole, t => String(new Date(t).getDate()), pick))
  if (whole && Math.round((whole.to - whole.from) / 864e5) <= 2) {
    const hours = []
    for (let t = whole.from; t <= whole.to; t += 36e5) hours.push(t)
    const every = hours.length > 26 ? 6 : 3, part = slice.from !== whole.from || slice.to !== whole.to
    out.append(title(`Cost per hour, ${named(whole)}`, 'Click an hour, or drag across several.', el('div', 'quick', quick(dayOf(whole.to - 1) === whole.from ? 'Whole day' : 'Both days', whole))), row(hours, part ? slice : null, t => new Date(t).getHours() % every ? '' : new Date(t).getHours() || hours.length < 26 ? hour(t) : date(t), pick))
  }
  say(slice)
  return out
}
