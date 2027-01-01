// How an amount is written: in dollars, or in quota units with their range. No page access.
import { SPREAD } from './quota.mjs'

export const unit = { quota: false, codex: null }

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
