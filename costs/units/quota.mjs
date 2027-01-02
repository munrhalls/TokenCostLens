// Turns dollars into quota units, from the limits found in the traces.
import { everyCall, sum } from '../costs.mjs'
import { median } from '../words.mjs'

// One quota unit is 1% of the 5-hour window. A trace says when that window was used up: its dollars up to then are 100 units.
// An amount takes the median of the 3 limit hits closest to it in time, because the limits change.
// SPREAD comes from the measurements of one Claude Pro account, November and December 2026, each limit hit left out in turn.
export const MEASURED = { held: '11 of 12 limit hits and 93 of 97 meter readings', middle: '23 to 31 December 2026' }
export const SPREAD = 0.55
const WINDOW = 5 * 3600000
// What an estimate needs: limit hits near a moment, or windows in which a Codex meter rose by so many points.
export const NEEDS = { hits: 3, rise: 10, windows: 3 }
// What $1 counts for by where the call came from. Subagents count like a chat: no data yet says otherwise.
export const WEIGHT = { chat: 1, print: 1.5, agent: 1 }
// Without enough hits of your own: the middle of the meter readings of that Pro account.
const PRO = 1.98

// What a call cost in dollars, also while its amounts are in units. What $1 of it counts for.
export const spentOf = c => c.spent ?? c
export const perOf = (at, c) => at(c.time ?? 0) * (WEIGHT[c.by] ?? 1)

// The quota of either tool keeps one promise: at(time) gives the units per $1 of a chat, and `low` and `high`
// are the ends of the range, as parts of that middle.
const ESTIMATE = { low: 1 - SPREAD, high: 1 + SPREAD }
// side: Claude Code from build(). found: the limit hits of all traces, { time, reset }.
// Also gives the hits, and at() can leave out one of them. null when there is nothing to go by.
export function quotaOf(side, found, plan) {
  const calls = everyCall(side).filter(c => c.time),
    hits = []
  for (const h of [...found].sort((a, b) => a.time - b.time)) {
    // Every call after the limit is refused as well: only the first refusal of a window counts.
    if (hits.some(x => Math.abs(x.reset - h.reset) < 1800000)) continue
    const inside = calls.filter(c => c.time > h.reset - WINDOW && c.time <= h.time),
      by = { chat: 0, print: 0, agent: 0 }
    for (const c of inside) by[c.by ?? 'chat'] += c.cost
    const weighed = Object.keys(by).reduce((t, k) => t + by[k] * WEIGHT[k], 0)
    if (weighed > 0) hits.push({ ...h, by, weighed, per: 100 / weighed })
  }
  const pro = plan === 'claude_pro'
  if (hits.length < (pro ? NEEDS.hits : 1)) return pro ? { ...ESTIMATE, hits: [], at: () => PRO } : null
  return {
    ...ESTIMATE,
    hits,
    at: (time, without) =>
      median(
        hits
          .filter(h => h !== without)
          .sort((a, b) => Math.abs(a.time - time) - Math.abs(b.time - time))
          .slice(0, NEEDS.hits)
          .map(h => h.per),
      ),
  }
}

// A Codex meter belongs to the account, even when many threads record it.
// Work across all files before filtering by project or time. Reset times drift by seconds.
export function codexQuota(side, readings) {
  if (!readings[0]?.plan || new Set(readings.map(r => r.plan)).size !== 1) return null
  const windows = []
  for (const r of readings.sort((a, b) => a.reset - b.reset)) {
    if (!windows.length || r.reset - windows.at(-1).reset > 60000) windows.push({ reset: r.reset, first: r, last: r })
    const w = windows.at(-1)
    if (r.time < w.first.time) w.first = r
    if (r.time > w.last.time) w.last = r
  }

  // build() already removes duplicate calls. Use each interval once, including calls with no prompt.
  const calls = everyCall(side)
    .filter(c => c.time)
    .sort((a, b) => a.time - b.time)
  const samples = []
  let i = 0,
    end = 0
  for (const { first, last } of windows) {
    const rise = last.used - first.used
    if (rise < NEEDS.rise || first.time < end || last.time <= first.time) continue
    while (i < calls.length && calls[i].time <= first.time) i++
    let cost = 0
    while (i < calls.length && calls[i].time <= last.time) cost += calls[i++].cost
    end = last.time
    if (cost > 0 && Number.isFinite(rise / cost)) samples.push({ first, last, rise, cost, per: rise / cost })
  }
  if (samples.length < NEEDS.windows) return null
  const rates = samples.map(s => s.per),
    per = median(rates),
    least = Math.min(...rates),
    most = Math.max(...rates)
  return { low: least / per, high: most / per, at: () => per, samples, per, least, most }
}

// One tool's side of build() with every amount in quota units. A copy: `side` keeps its dollars, and each copied call holds them in `spent`.
// Without `jumps`, which compare dollars.
export function convert({ jumps, ...side }, quota) {
  const known = new Map(),
    at = time => {
      const hour = Math.floor(time / 3600000)
      if (!known.has(hour)) known.set(hour, quota.at(time))
      return known.get(hour)
    }
  // Calls and conversations stand in several lists: each is copied once, so they stay the same ones everywhere.
  const once = copy => {
    const all = new Map()
    return x => {
      if (!all.has(x)) all.set(x, copy(x))
      return all.get(x)
    }
  }
  const call = once(c => {
    const per = perOf(at, c)
    const biggestResult = c.biggestResult && { ...c.biggestResult, cost: c.biggestResult.cost * per }
    return {
      ...c,
      spent: { cost: c.cost, dollars: c.dollars },
      per,
      cost: c.cost * per,
      dollars: c.dollars.map(v => v * per),
      biggestResult,
    }
  })
  const conversation = once(c => {
    const calls = c.calls.map(call)
    return { ...c, calls, noPrompt: c.noPrompt.map(call), total: sum(calls, x => x.cost) }
  })
  const projects = side.projects.map(p => {
    const conversations = p.conversations.map(conversation)
    return { ...p, conversations, total: sum(conversations, c => c.total) }
  })
  const noCall = side.incomplete.noCall.map(x => {
      const per = at(x.time ?? 0)
      return { ...x, cost: x.cost * per, own: x.own * per }
    }),
    noPrompt = side.incomplete.noPrompt.map(call)
  const calls = side.calls.map(call),
    total = sum(calls, c => c.cost),
    missing = sum(noCall, x => x.cost) + sum(noPrompt, c => c.cost)
  return {
    ...side,
    found: total + missing,
    total,
    projects,
    conversations: side.conversations.map(conversation),
    priced: side.priced.map(conversation),
    calls,
    incomplete: { ...side.incomplete, total: missing, noCall, noPrompt },
  }
}
