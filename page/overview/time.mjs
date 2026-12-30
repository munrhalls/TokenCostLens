// The time slice: one for both tools. A strip of days, and of hours once one or two days are chosen.
// Click a column for that day, drag for a range, pull an end to change it.
import { el, usd } from '/page/overview/spikes.mjs'

const dayOf = (t, add = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime() }
const text = (t, o) => new Date(t).toLocaleString('en-US', o)
const year = t => new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' } // named only when it isn't this one
export const date = t => text(t, { month: 'short', day: 'numeric', ...year(t) })
function hour(t, zone = false) {
  const d = new Date(t)
  return text(t, { hour: 'numeric', ...(d.getMinutes() || d.getSeconds() || d.getMilliseconds() ? { minute: '2-digit' } : {}),
    ...(d.getSeconds() || d.getMilliseconds() ? { second: '2-digit' } : {}), ...(zone ? { timeZoneName: 'shortOffset' } : {}) })
}
const long = t => text(t, { weekday: 'short', month: 'short', day: 'numeric', ...year(t) })
const FIT = 45 // days side by side with room for their numbers
let view = null // the days shown when there are more

// { from, to }: `to` is not in it any more. null is all time.
export const within = (slice, t) => !slice || (t >= slice.from && t < slice.to)
export function named({ from, to }) {
  const last = dayOf(to - 1), whole = dayOf(from) === from && dayOf(to) === to
  if (whole) return dayOf(from) === last ? long(from) : `${date(from)} – ${date(last)}`
  const zone = new Date(from).getTimezoneOffset() !== new Date(to).getTimezoneOffset()
  return dayOf(from) === dayOf(to) ? `${long(from)}, ${hour(from, zone)} – ${hour(to, zone)}` : `${date(from)}, ${hour(from, zone)} – ${date(to)}, ${hour(to, zone)}`
}

// tools: [{ name, color, calls: [{ time, cost }] }]. `follow` gets the slice while it is being dragged, `pick` the one chosen.
export const costIn = (tool, slice) => tool.calls.reduce((a, c) => within(slice, c.time) ? a + c.cost : a, 0)
export function strip(tools, slice, pick, follow, history = tools, active = tools[0]) {
  const now = Date.now()
  const first = dayOf(history.reduce((a, t) => Math.min(a, t.start), now))
  const days = [slice?.reset ? Math.min(first, dayOf(slice.from)) : first]
  while (days.at(-1) <= now) days.push(dayOf(days.at(-1), 1))
  const what = el('b'), amounts = el('span', 'amounts')
  // The time the amounts belong to: what the pointer is on, or else what is chosen.
  const say = s => {
    what.textContent = s ? named(s) : 'All time'
    amounts.replaceChildren(...tools.map(t => { const e = el('span', '', `${t.name} ${usd(costIn(t, s))}`); e.style.color = t.color; return e }))
  }

  function row(name, edges, chosen, label, change) {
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
    box.setAttribute('aria-label', name)
    let anchor = null, a = -1, b = -1
    if (chosen) {
      a = edges.findIndex(e => e > chosen.from) - 1
      b = edges.findIndex(e => e >= chosen.to) - 1
    }
    const paint = (initial = false) => {
      box.classList.toggle('some', a >= 0)
      cols.forEach((c, i) => c.classList.toggle('on', i >= a && i <= b && a >= 0))
      const positions = initial && chosen && (name === 'Hours' || (name === 'Days' && slice?.minutes === 10080))
        ? [slice.from, slice.to].map((t, i) => {
          const index = i ? b : a
          return index + (t - edges[index]) / (edges[index + 1] - edges[index])
        })
        : [a, b + 1]
      ends.forEach((e, i) => { e.hidden = a < 0; e.style.left = `${100 * positions[i] / count}%` })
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
      document.querySelector(`.strip .cols[aria-label="${name}"]`)?.focus({ preventScroll: true })
    }
    box.append(...ends)
    paint(true)
    return box
  }

  const today = dayOf(now), end = dayOf(now, 1), whole = slice && { from: dayOf(slice.from), to: dayOf(slice.to - 1, 1) }
  // The names above a row, each over its columns: click one for all of it.
  const above = (edges, part, name, next) => {
    const box = el('div', 'months'), count = edges.length - 1
    box.style.gridTemplateColumns = `repeat(${count}, minmax(0, 1fr))`
    for (let i = 0; i < count;) {
      const d = new Date(edges[i]); let n = i
      while (n < count && part(new Date(edges[n])) === part(d)) n++
      const b = el('button', '', name(edges[i], n - i)), s = { from: Math.max(first, next(d, 0)), to: Math.min(end, next(d, 1)) }
      b.type = 'button'; b.onclick = () => pick(s); b.style.gridColumn = `${i + 1} / ${n + 1}`
      box.append(b); i = n
    }
    return box
  }
  const month = (d, add) => new Date(d.getFullYear(), d.getMonth() + add, 1).getTime()
  const quick = (name, s) => { const e = el('button', 'pill', name); e.type = 'button'; e.onclick = () => pick(s); e.setAttribute('aria-pressed', String(s?.from === slice?.from && s?.to === slice?.to)); return e }
  const title = (name, how, ...more) => el('div', 'how', el('b', '', name), how, ...more.filter(Boolean))
  const out = el('div', 'strip', el('div', 'said', what, amounts))
  const quicks = el('div', 'quick', quick('Today', { from: today, to: end }), quick('Last 7 days', { from: Math.max(first, dayOf(now, -6)), to: end }), quick('All time', null)), many = days.length - 1 > FIT

  const hint = unit => active?.windows?.length && (unit === 'month' || !many) ? 'Click or drag to select.' : `Click a ${unit}, or drag across several.`
  // The chosen dates apply to both tabs, but the reset belongs to just one tool.
  if (active?.windows?.length) {
    const menu = el('select', 'pill limits', new Option('Limit windows', ''))
    menu.setAttribute('aria-label', active.name + ' limit windows')
    menu.options[0].disabled = true
    for (const minutes of [300, 10080]) {
      const group = el('optgroup')
      group.label = active.name + (minutes === 300 ? ' · Estimated 5-hour windows' : ' · Estimated weekly windows')
      active.windows.forEach((w, index) => {
        if (w.minutes === minutes) group.append(new Option(named(w) + (w.shortened ? ' (shortened)' : w.to < w.reset ? ' so far' : ''), String(index)))
      })
      if (group.children.length) menu.append(group)
    }
    menu.onchange = () => {
      const chosen = active.windows[menu.value]
      if (!chosen) return
      pick(chosen)
      document.querySelector('.strip .limits')?.focus({ preventScroll: true })
    }
    quicks.prepend(menu)
  }
  if (slice?.reset) {
    const source = history.find(t => t.id === slice.tool)
    const length = slice.minutes === 300 ? '5-hour' : 'weekly'
    const why = slice.shortened ? 'Ends at the next estimated start' : `Logged reset ${date(slice.reset)} at ${hour(slice.reset)}`
    out.append(el('div', 'window-note', `Estimated ${source.name} ${length} window · ${why}`))
  }

  // More days than fit side by side: months first, and under them the days around the chosen time, or the last ones.
  let shown = days
  if (many) {
    const months = [days[0]]
    while (months.at(-1) < end) months.push(Math.min(end, month(new Date(months.at(-1)), 1)))
    const every = Math.ceil((months.length - 1) / 30), of = whole && { from: Math.max(days[0], month(new Date(whole.from), 0)), to: Math.min(end, month(new Date(whole.to - 1), 1)) }
    out.append(title('Cost per month', hint('month'), quicks), above(months, d => d.getFullYear(), t => text(t, { year: 'numeric' }), (d, add) => new Date(d.getFullYear() + add, 0, 1).getTime()),
      row('Months', months, of, (t, i) => i % every ? '' : text(t, { month: 'short' }), pick))
    const inView = whole && view && view.from >= days[0] && whole.from >= view.from && whole.to <= view.to
    if (whole && days.filter(d => d >= whole.from && d < whole.to).length > FIT) shown = null
    else {
      // The days stay where they are while the chosen time is among them, so a clicked day does not move.
      if (!inView) {
        const one = whole && month(new Date(whole.from), 0) === month(new Date(whole.to - 1), 0) && whole.to < dayOf(now, -33)
        const latest = Math.max(...tools.map(t => t.end))
        const recent = latest < dayOf(end, -35) ? dayOf(latest, 1) : end
        const to = one ? month(new Date(whole.from), 1) : whole ? Math.min(end, Math.max(whole.to, dayOf(whole.from, 35))) : recent
        view = { from: Math.max(days[0], one ? month(new Date(whole.from), 0) : Math.min(whole?.from ?? end, dayOf(to, -35))), to }
      }
      shown = days.filter(d => d >= view.from && d <= view.to)
    }
  }
  if (shown) out.append(title('Cost per day', hint('day'), many ? null : quicks), above(shown, d => d.getMonth(), (t, n) => text(t, { month: n > 4 ? 'long' : 'short' }), month), row('Days', shown, whole, t => String(new Date(t).getDate()), pick))
  if (whole && Math.round((whole.to - whole.from) / 864e5) <= 2) {
    const hours = []
    for (let t = whole.from; t <= whole.to; t += 36e5) hours.push(t)
    const every = hours.length > 26 ? 6 : 3, part = slice.from !== whole.from || slice.to !== whole.to
    out.append(title(`Cost per hour, ${named(whole)}`, 'Click an hour, or drag across several.', el('div', 'quick', quick(dayOf(whole.to - 1) === whole.from ? 'Whole day' : 'Both days', whole))),
      row('Hours', hours, part ? slice : null, t => new Date(t).getHours() % every ? '' : new Date(t).getHours() || hours.length < 26 ? hour(t) : date(t), pick))
  }
  say(slice)
  return out
}
