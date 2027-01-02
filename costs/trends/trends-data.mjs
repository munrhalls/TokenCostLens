// Days, weeks and months next to the ones before. Every dollar comes from build() in costs.mjs. No page access.
import { sum, turnOf } from '../costs.mjs'
import { claudeModels, codexFamilies, LEVELS, ROWS } from '../groups.mjs'
import { kinds } from '../kinds.mjs'
import { dollars } from '../units/amounts.mjs'

// Calendar periods in local time; a week starts on Monday. `back` 0 is the one that is still running.
function start(kind, now, back) {
  const d = new Date(now),
    y = d.getFullYear(),
    m = d.getMonth()
  if (kind === 'month') return new Date(y, m - back, 1).getTime()
  return new Date(y, m, d.getDate() - (kind === 'week' ? ((d.getDay() + 6) % 7) + 7 * back : back)).getTime()
}
export const period = (kind, now, back) => ({ kind, back, from: start(kind, now, back), to: start(kind, now, back - 1) })
// What tcl today, week, month and all cover, the same days as on the page: `to` is not in it any more.
export const sliceOf = (name, now) =>
  name === 'all' ? null : { from: start(name === 'today' ? 'day' : name, now, 0), to: start('day', now, -1) }

// What a period is drawn from: a day by 4 hours, a week by its days, a month by days 1–7, 8–14, 15–21, 22–28 and the rest.
// Counted from the 1st, so the same week of two months has the same length.
export function parts(p) {
  const f = new Date(p.from),
    day = p.kind === 'day',
    step = { day: 4, week: 1, month: 7 }[p.kind],
    all = []
  const at = n => new Date(f.getFullYear(), f.getMonth(), f.getDate() + (day ? 0 : n), day ? n : 0).getTime()
  for (let n = 0; at(n) < p.to; n += step) all.push({ from: at(n), to: Math.min(p.to, at(n + step)) })
  return all
}

// The moment in an earlier period that is as far into it as now is into this one. A shorter month stops at its end.
export function samePoint(p, now) {
  const n = new Date(now),
    f = new Date(p.from),
    days = p.kind === 'week' ? (n.getDay() + 6) % 7 : p.kind === 'month' ? n.getDate() - 1 : 0
  return Math.min(
    p.to,
    new Date(
      f.getFullYear(),
      f.getMonth(),
      f.getDate() + days,
      n.getHours(),
      n.getMinutes(),
      n.getSeconds(),
      n.getMilliseconds(),
    ).getTime(),
  )
}

// The prompts you typed, each at the time of its first call. Codex's reader counts them per call, because one of its turns can hold several.
// `queued`: how many you sent while Claude worked, that this call is the first to answer.
export function typed(calls) {
  const turns = new Map(),
    counted = []
  for (const c of calls) {
    if (c.typed !== undefined) {
      if (c.time) counted.push(...Array(c.typed).fill(c.time))
      continue
    }
    if (c.queued && c.time) counted.push(...Array(c.queued).fill(c.time))
    const key = turnOf(c)
    if (!key || !c.time) continue
    const t = turns.get(key) ?? { time: c.time, you: false }
    t.time = Math.min(t.time, c.time)
    t.you ||= c.prompt?.from === 'you'
    turns.set(key, t)
  }
  return [...counted, ...[...turns.values()].filter(t => t.you).map(t => t.time)]
}

export function measure(tool, calls, prompts, from, to) {
  const l = calls.filter(c => c.time >= from && c.time < to),
    cost = sum(l, c => c.cost),
    count = prompts.filter(t => t >= from && t < to).length
  const split = {},
    effort = {}
  for (const c of l) {
    const m = (split[c.model] ??= {})
    for (const [k, v] of Object.entries(kinds(c, tool))) m[k] = (m[k] ?? 0) + v
    effort[c.effort] = (effort[c.effort] ?? 0) + c.cost
  }
  return { cost, calls: l.length, prompts: count, each: count ? cost / count : null, split, effort }
}

// How a period and its parts are named, in local time.
export const say = (t, how) => new Date(t).toLocaleDateString('en-US', how)
export const short = t => say(t, { month: 'short', day: 'numeric' })
export const span = (a, b) => `${short(a)}–${new Date(a).getMonth() === new Date(b).getMonth() ? new Date(b).getDate() : short(b)}`
export const hour = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric' })
export const clock = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const named = p =>
  p.back === 0
    ? { day: 'Today', week: 'This week', month: 'This month' }[p.kind]
    : p.kind === 'month'
      ? say(p.from, { month: 'long' })
      : p.kind === 'week'
        ? span(p.from, p.to - 1)
        : p.back === 1
          ? 'Yesterday'
          : say(p.from, { weekday: 'short', month: 'short', day: 'numeric' })
export const label = (kind, x) => {
  const a = new Date(x.from).getDate(),
    b = new Date(x.to - 1).getDate()
  return kind === 'day'
    ? hour(x.from).replace(/\s/, '')
    : kind === 'week'
      ? say(x.from, { weekday: 'short' })
      : a === b
        ? String(a)
        : `${a}–${b}`
}
// What a period is compared with. One that still runs: the one before, up to the same point.
export const before = (p, now) => {
  const prev = period(p.kind, now, p.back + 1),
    end = samePoint(prev, now) - 1,
    day = t => say(t, { weekday: 'short' })
  if (p.back) return p.kind === 'month' ? say(prev.from, { month: 'long' }) : p.kind + ' before'
  if (p.kind === 'day') return `yesterday by ${clock(now)}`
  const [from, to] = p.kind === 'week' ? [day(prev.from), day(end)] : [short(prev.from), new Date(end).getDate()]
  return (p.kind === 'week' ? 'last ' : '') + (new Date(prev.from).getDate() === new Date(end).getDate() ? from : `${from}–${to}`)
}

// A period, `a`, next to the one before, `b`, up to the time `until`. `b` is null when the traces don't reach back to its start.
// `first` is the time of the first call there is, `at` measures a stretch of time. `whole`: the traces hold every call since then.
// `since` is the later of the two: a call from before it may be one of a few that are left.
export function compare(kind, now, back, { first, at, whole = -Infinity }) {
  const p = period(kind, now, back),
    prev = period(kind, now, back + 1),
    until = back ? prev.to : samePoint(prev, now)
  const since = Math.max(first, whole),
    full = since <= prev.from || (kind === 'day' && since < prev.to)
  return { p, prev, until, since, a: at(p.from, p.to), b: full ? at(prev.from, until) : null }
}

// Claude Code deletes a log that nothing was written to for `days`, 30 unless its settings say otherwise. Codex keeps its logs.
export const wholeSince = (tool, now, days) => (tool === 'claude' ? now - (days ?? 30) * 24 * 3600000 : -Infinity)

export const difference = (a, b) =>
  a == null || b == null
    ? ''
    : Math.abs(a - b) < 0.005
      ? 'the same'
      : `${a > b ? '▲' : '▼'} ${dollars(Math.abs(a - b))} ${a > b ? 'more' : 'less'}`

// What two measured times are made of: rows with the amount now, `v`, and before, `was`. The biggest first; thinking levels keep their own order.
export function made(id, a, b) {
  const total = split => has =>
    Object.entries(split)
      .filter(([m]) => has(m))
      .reduce((t, [, k]) => t + Object.values(k).reduce((x, y) => x + y, 0), 0)
  const kind = (s, keys) => Object.values(s.split).reduce((t, m) => t + keys.reduce((x, k) => x + (m[k] ?? 0), 0), 0)
  const union = Object.fromEntries([...Object.entries(b?.split ?? {}), ...Object.entries(a.split)])
  const levels = [...new Set([...Object.keys(LEVELS), ...Object.keys(a.effort), ...Object.keys(b?.effort ?? {})])]
  const used = l => l.filter(x => x.v > 0 || x.was > 0),
    down = (x, y) => y.v - x.v || y.was - x.was
  return {
    models: used(
      (id === 'codex' ? codexFamilies : claudeModels)(union).map(m => ({
        name: m.name,
        color: m.color,
        v: total(a.split)(m.has),
        was: total(b?.split ?? {})(m.has),
      })),
    ).sort(down),
    efforts: used(levels.map(k => ({ name: LEVELS[k] ?? (k || 'Not recorded'), v: a.effort[k] ?? 0, was: b?.effort[k] ?? 0 }))),
    sorts: used(ROWS[id].map(([name, ...keys]) => ({ name, v: kind(a, keys), was: b ? kind(b, keys) : 0 }))).sort(down),
  }
}
