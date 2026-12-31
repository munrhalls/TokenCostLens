// The unit of the amounts on the Costs page: dollars, or quota units. No page access when it is loaded.
// One quota unit is 1% of the 5-hour window. A trace says when that window was used up: its dollars up to then are 100 units.
// An amount takes the median of the 3 limit hits closest to it in time, because the limits change.
// SPREAD held 11 of 12 limit hits, each left out in turn, and 95% of 97 meter readings of one Claude Pro account, November and December 2026.
export const SPREAD = .55
const WINDOW = 5 * 3600000, NEAR = 3
// What $1 counts for by where the call came from. Subagents count like a chat: no data yet says otherwise.
export const WEIGHT = { chat: 1, print: 1.5, agent: 1 }
// Without enough hits of your own: the middle of the meter readings of that Pro account, 23 to 31 December 2026.
const PRO = 1.98
export const unit = { quota: false, codex: null }

const median = l => { const s = [...l].sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2 }

// side: Claude Code from build(). found: the limit hits of all traces, { time, reset }.
// Gives { hits, at(time, without): units per $1 of a chat, `without` one of the hits }, or null when there is nothing to go by.
export function quotaOf(side, found, plan) {
  const calls = side.priced.flatMap(c => [...c.calls, ...c.noPrompt]).filter(c => c.time), hits = []
  for (const h of [...found].sort((a, b) => a.time - b.time)) {
    // Every call after the limit is refused as well: only the first refusal of a window counts.
    if (hits.some(x => Math.abs(x.reset - h.reset) < 1800000)) continue
    const inside = calls.filter(c => c.time > h.reset - WINDOW && c.time <= h.time), by = { chat: 0, print: 0, agent: 0 }
    for (const c of inside) by[c.by ?? 'chat'] += (c.spent ?? c).cost
    const weighed = Object.keys(by).reduce((t, k) => t + by[k] * WEIGHT[k], 0)
    if (weighed > 0) hits.push({ ...h, by, weighed, per: 100 / weighed })
  }
  const pro = plan === 'claude_pro'
  if (hits.length < (pro ? NEAR : 1)) return pro ? { hits: [], at: () => PRO } : null
  return { hits, at: (time, without) => median(hits.filter(h => h !== without).sort((a, b) => Math.abs(a.time - time) - Math.abs(b.time - time)).slice(0, NEAR).map(h => h.per)) }
}

// A Codex meter belongs to the account, even when many threads record it.
// Work across all files before filtering by project or time. Reset times drift by seconds.
export function codexQuota(side, readings) {
  if (!readings[0]?.plan || new Set(readings.map(r => r.plan)).size !== 1) return null
  const windows = []
  for (const r of readings.sort((a, b) => a.reset - b.reset)) {
    if (!windows.length || r.reset - windows.at(-1).reset > 60000)
      windows.push({ reset: r.reset, first: r, last: r })
    const w = windows.at(-1)
    if (r.time < w.first.time) w.first = r
    if (r.time > w.last.time) w.last = r
  }

  // build() already removes duplicate calls. Use each interval once, including calls with no prompt.
  const calls = side.priced.flatMap(c => [...c.calls, ...c.noPrompt]).filter(c => c.time).sort((a, b) => a.time - b.time)
  const samples = []
  let i = 0, end = 0
  for (const { first, last } of windows) {
    const rise = last.used - first.used
    if (rise < 10 || first.time < end || last.time <= first.time) continue
    while (i < calls.length && calls[i].time <= first.time) i++
    let cost = 0
    while (i < calls.length && calls[i].time <= last.time) cost += calls[i++].cost
    end = last.time
    if (cost > 0 && Number.isFinite(rise / cost)) samples.push({ first, last, rise, cost, per: rise / cost })
  }
  if (samples.length < 3) return null
  const rates = samples.map(s => s.per)
  return { samples, per: median(rates), low: Math.min(...rates), high: Math.max(...rates) }
}

// Puts the amounts of every Claude Code call in quota units, or back in the very dollars they had.
export function convert(side, quota) {
  const known = new Map(), at = time => { const hour = Math.floor(time / 3600000); if (!known.has(hour)) known.set(hour, quota.at(time)); return known.get(hour) }
  for (const c of new Set(side.priced.flatMap(c => [...c.calls, ...c.noPrompt]))) {
    const from = c.spent ??= { cost: c.cost, dollars: c.dollars }
    c.per = quota ? at(c.time ?? 0) * (WEIGHT[c.by] ?? 1) : null
    c.cost = quota ? from.cost * c.per : from.cost
    c.dollars = quota ? from.dollars.map(v => v * c.per) : from.dollars
  }
  for (const x of side.incomplete.noCall) {
    const from = x.spent ??= { cost: x.cost, own: x.own }, per = quota ? at(x.time ?? 0) : 1
    x.cost = from.cost * per
    x.own = from.own * per
  }
}

export const dollars = v => v > 0 && v < .005 ? '<$0.01' : '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const number = v => { const d = v >= 100 || !v ? 0 : v >= 10 ? 1 : 2; return v > 0 && v < .005 ? '<0.01' : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) }
// Quota amounts stand between two invisible marks, so that their ranges can take their place without drawing the page again.
const MARK = '\u2063', AMOUNT = /\u2063<?[\d,.]+ units\u2063+/g
const ranges = new Map()
export const clearRanges = () => ranges.clear()
// Calculate the endpoints before rounding the displayed middle. Two equal labels
// can have different ranges, so give the second one an extra invisible mark.
export function usd(v) {
  if (!unit.quota) return dollars(v)
  const q = unit.codex
  const low = q?.low ?? 1 - SPREAD, high = q?.high ?? 1 + SPREAD
  const range = v ? `${number(v * low)}–${number(v * high)}` : '0'
  let label = `${MARK}${number(v * (q?.per ?? 1))} units${MARK}`
  while (ranges.has(label) && ranges.get(label) !== range) label += MARK
  ranges.set(label, range)
  return label
}
export const ranged = s => s.replace(AMOUNT, label => ranges.get(label) ?? label)

// Shows the range of every amount on the page, and returns how to go back.
export function showRanges() {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), changed = []
  while (walk.nextNode()) { const node = walk.currentNode, was = node.data, now = ranged(was); if (now !== was) changed.push([node, was, now]) }
  for (const [node, , now] of changed) node.data = now
  return () => { for (const [node, was, now] of changed) if (node.data === now) node.data = was }
}
