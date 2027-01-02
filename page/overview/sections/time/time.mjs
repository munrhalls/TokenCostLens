// The time slice: one for both tools. A strip of days, and of hours once one or two days are chosen.
// Click a column for that day, drag for a range, pull an end to change it.
import { el } from '/page/overview/elements/dom.mjs'
import { dollars, unit, usd } from '/costs/units/amounts.mjs'
import { within } from '/costs/overview/data.mjs'
import { spentOf } from '/costs/units/quota.mjs'

const dayOf = (t, add = 0) => {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime()
}
const text = (t, o) => new Date(t).toLocaleString('en-US', o)
const year = t => (new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) // named only when it isn't this one
export const date = t => text(t, { month: 'short', day: 'numeric', ...year(t) })
function hour(t, zone = false) {
  const d = new Date(t)
  return text(t, {
    hour: 'numeric',
    ...(d.getMinutes() || d.getSeconds() || d.getMilliseconds() ? { minute: '2-digit' } : {}),
    ...(d.getSeconds() || d.getMilliseconds() ? { second: '2-digit' } : {}),
    ...(zone ? { timeZoneName: 'shortOffset' } : {}),
  })
}
const long = t => text(t, { weekday: 'short', month: 'short', day: 'numeric', ...year(t) })
const FIT = 45 // days side by side with room for their numbers
let nudged = false // the ends move once per visit, to show that they can be pulled
let view = null // the days shown when there are more

export function named({ from, to }) {
  const last = dayOf(to - 1),
    whole = dayOf(from) === from && dayOf(to) === to
  if (whole) return dayOf(from) === last ? long(from) : `${date(from)} – ${date(last)}`
  const zone = new Date(from).getTimezoneOffset() !== new Date(to).getTimezoneOffset()
  return dayOf(from) === dayOf(to)
    ? `${long(from)}, ${hour(from, zone)} – ${hour(to, zone)}`
    : `${date(from)}, ${hour(from, zone)} – ${date(to)}, ${hour(to, zone)}`
}

// tools: [{ name, color, calls: [{ time, cost }] }]. `follow` gets the slice while it is being dragged, `pick` the one chosen.
export const costIn = (tool, slice) => tool.calls.reduce((a, c) => (within(slice, c.time) ? a + c.cost : a), 0)
// A window can begin before the first day on the strip and reset after the last one: the time picked is the part on it.
const firstOf = tools => dayOf(tools.reduce((a, t) => Math.min(a, t.start), Date.now()))
export const onStrip = (tools, w) => ({ from: Math.max(firstOf(tools), w.from), to: Math.min(dayOf(Date.now(), 1), w.to) })
// `limits`: the buttons for the usage limits, { name, on, note, pick, whole, chart }. With a `chart`, the one that is on shows its own columns.
export function strip(tools, slice, pick, follow, limits = [], history = tools) {
  const now = Date.now()
  const first = firstOf(history),
    days = [first]
  while (days.at(-1) <= now) days.push(dayOf(days.at(-1), 1))
  const what = el('b'),
    amounts = el('span', 'amounts')
  // The time the amounts belong to: what the pointer is on, or else what is chosen.
  const say = s => {
    what.textContent = s ? named(s === slice ? (on?.whole ?? s) : s) : 'All time'
    amounts.replaceChildren(
      ...tools.map(t => {
        const e = el('span', '', `${t.name} ${(t.id === unit.tool ? usd : dollars)(costIn(t, s))}`)
        e.style.color = t.labelColor ?? t.color
        return e
      }),
    )
  }

  // The bars can hold both tools, so under Codex they stay in dollars while its amounts are in units.
  const height = c => (unit.tool === 'codex' ? spentOf(c) : c).cost
  function row(name, edges, chosen, label, change) {
    const count = edges.length - 1,
      sums = edges.slice(1).map(() => tools.map(() => 0))
    tools.forEach((t, k) => {
      for (const c of t.calls)
        if (c.time >= edges[0] && c.time < edges[count]) {
          let a = 0,
            b = count
          while (b - a > 1) {
            const m = (a + b) >> 1
            c.time < edges[m] ? (b = m) : (a = m)
          }
          sums[a][k] += height(c)
        }
    })
    const max = Math.max(...sums.map(s => s.reduce((a, b) => a + b))) || 1
    const cols = sums.map((s, i) => {
      const bars = el(
        'div',
        'bars',
        ...s.map((v, k) => {
          const b = el('i')
          b.style.cssText = `height:${v ? Math.max(3, (64 * v) / max) : 0}px;background:${tools[k].color}`
          return b
        }),
      )
      return el('div', 'col', bars, el('small', '', label(edges[i], i)))
    })
    const box = el('div', 'cols', ...cols),
      ends = [el('u'), el('u')]
    box.style.gridTemplateColumns = `repeat(${count}, minmax(0, 1fr))`
    box.tabIndex = 0
    box.setAttribute('role', 'group')
    box.setAttribute('aria-label', name)
    let anchor = null,
      a = -1,
      b = -1
    if (chosen) {
      a = edges.findIndex(e => e > chosen.from) - 1
      b = edges.findIndex(e => e >= chosen.to) - 1
    }
    const paint = (initial = false) => {
      box.classList.toggle('some', a >= 0)
      box.classList.toggle('all', a < 0)
      cols.forEach((c, i) => c.classList.toggle('on', i >= a && i <= b && a >= 0))
      // The ends stand where the chosen time begins and ends, also inside a column.
      const place = t => {
        const i = Math.min(
          count - 1,
          edges.findLastIndex(e => e <= t),
        )
        return i + (t - edges[i]) / (edges[i + 1] - edges[i])
      }
      const positions = a < 0 ? [0, count] : initial && chosen ? [chosen.from, chosen.to].map(place) : [a, b + 1]
      ends.forEach((e, i) => {
        e.style.left = `${(100 * positions[i]) / count}%`
      })
    }
    const at = e => {
      const r = box.getBoundingClientRect()
      return Math.max(0, Math.min(count - 1, Math.floor(((e.clientX - r.left) / r.width) * count)))
    }
    const to = i => {
      a = Math.min(anchor, i)
      b = Math.max(anchor, i)
      paint()
      const s = { from: edges[a], to: edges[b + 1] }
      say(s)
      follow(s)
    }
    box.onpointerdown = e => {
      e.preventDefault()
      box.setPointerCapture(e.pointerId)
      const end = ends.indexOf(e.target)
      anchor = end < 0 ? at(e) : end ? Math.max(a, 0) : b < 0 ? count - 1 : b
      if (end < 0) to(anchor)
    }
    box.onpointermove = e => {
      if (anchor !== null) to(at(e))
      else {
        const i = at(e)
        say({ from: edges[i], to: edges[i + 1] })
      }
    }
    box.onpointerleave = () => {
      if (anchor === null) say(slice)
    }
    box.onpointerup = () => {
      if (anchor === null) return
      anchor = null
      if (a < 0) return
      change({ from: edges[a], to: edges[b + 1] })
    }
    box.onkeydown = e => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!step) return
      e.preventDefault()
      const n = Math.max(0, Math.min(count - 1, (b < 0 ? count : b) + step))
      if (e.shiftKey && a >= 0) b = Math.max(a, n)
      else a = b = n
      change({ from: edges[a], to: edges[b + 1] })
      document.querySelector(`.strip .cols[aria-label="${name}"]`)?.focus({ preventScroll: true })
    }
    box.append(...ends)
    if (!nudged)
      new IntersectionObserver(
        ([e], seen) => {
          if (!e.isIntersecting) return
          seen.disconnect()
          if (!nudged) {
            nudged = true
            box.classList.add('nudge')
          }
        },
        { threshold: 1 },
      ).observe(box)
    paint(true)
    return box
  }

  const today = dayOf(now),
    end = dayOf(now, 1),
    whole = slice && { from: dayOf(slice.from), to: dayOf(slice.to - 1, 1) }
  // The names above a row, each over its columns: click one for all of it.
  const above = (edges, part, name, next) => {
    const box = el('div', 'months'),
      count = edges.length - 1
    box.style.gridTemplateColumns = `repeat(${count}, minmax(0, 1fr))`
    for (let i = 0; i < count;) {
      const d = new Date(edges[i])
      let n = i
      while (n < count && part(new Date(edges[n])) === part(d)) n++
      const b = el('button', '', name(edges[i], n - i)),
        s = { from: Math.max(first, next(d, 0)), to: Math.min(end, next(d, 1)) }
      b.type = 'button'
      b.onclick = () => pick(s)
      b.style.gridColumn = `${i + 1} / ${n + 1}`
      box.append(b)
      i = n
    }
    return box
  }
  const month = (d, add) => new Date(d.getFullYear(), d.getMonth() + add, 1).getTime()
  const quick = (name, s) => {
    const e = el('button', 'pill', name)
    e.type = 'button'
    e.onclick = () => pick(s)
    e.setAttribute('aria-pressed', String(!slice?.limit && s?.from === slice?.from && s?.to === slice?.to))
    return e
  }
  const title = (name, how, ...more) => el('div', 'how', el('b', '', name), how, ...more.filter(Boolean))
  const out = el('div', 'strip', el('div', 'said', what, amounts))
  const limit = l => {
    const e = quick(l.name, null)
    e.onclick = l.pick
    e.setAttribute('aria-pressed', String(l.on))
    return e
  }
  const on = limits.find(l => l.on)
  if (on) out.append(el('p', 'limit', on.note))
  const quicks = el(
      'div',
      'quick',
      ...limits.map(limit),
      quick('Today', { from: today, to: end }),
      quick('Last 7 days', { from: Math.max(first, dayOf(now, -6)), to: end }),
      quick('All time', null),
    ),
    many = days.length - 1 > FIT

  if (on?.chart) {
    out.append(title(`Cost per ${on.part}`, 'Click a column to see what it is made of.', quicks), ...on.chart())
    say(slice)
    return out
  }

  // More days than fit side by side: months first, and under them the days around the chosen time, or the last ones.
  let shown = days
  if (many) {
    const months = [first]
    while (months.at(-1) < end) months.push(Math.min(end, month(new Date(months.at(-1)), 1)))
    const every = Math.ceil((months.length - 1) / 20),
      of = whole && { from: Math.max(first, month(new Date(whole.from), 0)), to: Math.min(end, month(new Date(whole.to - 1), 1)) }
    out.append(
      title('Cost per month', 'Click a month, or drag across several.', quicks),
      above(
        months,
        d => d.getFullYear(),
        t => text(t, { year: 'numeric' }),
        (d, add) => new Date(d.getFullYear() + add, 0, 1).getTime(),
      ),
      row('Months', months, of, (t, i) => (i % every ? '' : text(t, { month: 'short' })), pick),
    )
    const inView = whole && view && view.from >= first && whole.from >= view.from && whole.to <= view.to
    if (whole && days.filter(d => d >= whole.from && d < whole.to).length > FIT) shown = null
    else {
      // The days stay where they are while the chosen time is among them, so a clicked day does not move.
      if (!inView) {
        const one = whole && month(new Date(whole.from), 0) === month(new Date(whole.to - 1), 0) && whole.to < dayOf(now, -33)
        const latest = Math.max(...tools.map(t => t.end))
        const recent = latest < dayOf(end, -35) ? dayOf(latest, 1) : end
        const to = one ? month(new Date(whole.from), 1) : whole ? Math.min(end, Math.max(whole.to, dayOf(whole.from, 35))) : recent
        view = { from: Math.max(first, one ? month(new Date(whole.from), 0) : Math.min(whole?.from ?? end, dayOf(to, -35))), to }
      }
      shown = days.filter(d => d >= view.from && d <= view.to)
    }
  }
  if (shown)
    out.append(
      title('Cost per day', 'Click a day, or drag across several.', many ? null : quicks),
      above(
        shown,
        d => d.getMonth(),
        (t, n) => text(t, { month: n > 4 ? 'long' : 'short' }),
        month,
      ),
      row('Days', shown, whole && whole.to - whole.from > 2.5 * 864e5 ? slice : whole, t => String(new Date(t).getDate()), pick),
    )
  if (whole && Math.round((whole.to - whole.from) / 864e5) <= 2) {
    const hours = []
    for (let t = whole.from; t <= whole.to; t += 36e5) hours.push(t)
    const every = hours.length > 26 ? 6 : 3,
      part = slice.from !== whole.from || slice.to !== whole.to
    out.append(
      title(
        `Cost per hour, ${named(whole)}`,
        'Click an hour, or drag across several.',
        el('div', 'quick', quick(dayOf(whole.to - 1) === whole.from ? 'Whole day' : 'Both days', whole)),
      ),
      row(
        'Hours',
        hours,
        part ? slice : null,
        t => (new Date(t).getHours() % every ? '' : new Date(t).getHours() || hours.length < 26 ? hour(t) : date(t)),
        pick,
      ),
    )
  }
  say(slice)
  return out
}
