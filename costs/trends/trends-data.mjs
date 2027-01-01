// Days, weeks and months next to the ones before. Every dollar comes from build() in costs.mjs. No page access.
import { sum, turnOf } from '../costs.mjs'
import { kinds } from '../kinds.mjs'

// Calendar periods in local time; a week starts on Monday. `back` 0 is the one that is still running.
function start(kind, now, back) {
  const d = new Date(now), y = d.getFullYear(), m = d.getMonth()
  if (kind === 'month') return new Date(y, m - back, 1).getTime()
  return new Date(y, m, d.getDate() - (kind === 'week' ? (d.getDay() + 6) % 7 + 7 * back : back)).getTime()
}
export const period = (kind, now, back) => ({ kind, back, from: start(kind, now, back), to: start(kind, now, back - 1) })

// What a period is drawn from: a day by 4 hours, a week by its days, a month by days 1–7, 8–14, 15–21, 22–28 and the rest.
// Counted from the 1st, so the same week of two months has the same length.
export function parts(p) {
  const f = new Date(p.from), day = p.kind === 'day', step = { day: 4, week: 1, month: 7 }[p.kind], all = []
  const at = n => new Date(f.getFullYear(), f.getMonth(), f.getDate() + (day ? 0 : n), day ? n : 0).getTime()
  for (let n = 0; at(n) < p.to; n += step) all.push({ from: at(n), to: Math.min(p.to, at(n + step)) })
  return all
}

// The moment in an earlier period that is as far into it as now is into this one. A shorter month stops at its end.
export function samePoint(p, now) {
  const n = new Date(now), f = new Date(p.from), days = p.kind === 'week' ? (n.getDay() + 6) % 7 : p.kind === 'month' ? n.getDate() - 1 : 0
  return Math.min(p.to, new Date(f.getFullYear(), f.getMonth(), f.getDate() + days, n.getHours(), n.getMinutes(), n.getSeconds(), n.getMilliseconds()).getTime())
}

// The prompts you typed, each at the time of its first call. Codex's reader counts them per call, because one of its turns can hold several.
// `queued`: how many you sent while Claude worked, that this call is the first to answer.
export function typed(calls) {
  const turns = new Map(), counted = []
  for (const c of calls) {
    if (c.typed !== undefined) { if (c.time) counted.push(...Array(c.typed).fill(c.time)); continue }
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
  const l = calls.filter(c => c.time >= from && c.time < to), cost = sum(l, c => c.cost), count = prompts.filter(t => t >= from && t < to).length
  const split = {}, effort = {}
  for (const c of l) {
    const m = split[c.model] ??= {}
    for (const [k, v] of Object.entries(kinds(c, tool))) m[k] = (m[k] ?? 0) + v
    effort[c.effort] = (effort[c.effort] ?? 0) + c.cost
  }
  return { cost, calls: l.length, prompts: count, each: count ? cost / count : null, split, effort }
}
