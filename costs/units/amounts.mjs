// How an amount is written: in dollars, or in quota units with their range. No page access.

// The quota that the amounts of one tool are in now, or null for dollars. The other tool stays in dollars.
export const unit = { quota: null, tool: '' }

export const dollars = v =>
  v > 0 && v < 0.005 ? '<$0.01' : '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const pct = (v, t) => {
  const p = (100 * v) / t
  return v > 0 && p < 0.05 ? '<0.1%' : v > 0 ? (p > 99.95 ? '100' : p.toFixed(1)) + '%' : '0%'
}
export const number = v => {
  const d = v >= 100 || !v ? 0 : v >= 10 ? 1 : 2
  return v > 0 && v < 0.005 ? '<0.01' : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
}
// Quota amounts stand between two invisible marks, so that their ranges can take their place without drawing the page again.
const MARK = '\u2063',
  AMOUNT = /\u2063<?[\d,.]+ units\u2063+/g
const ranges = new Map()
export const clearRanges = () => ranges.clear()
// Calculate the endpoints before rounding the displayed middle. Two equal labels
// can have different ranges, so give the second one an extra invisible mark.
export function usd(v) {
  if (!unit.quota) return dollars(v)
  const { low, high } = unit.quota
  const range = v ? `${number(v * low)}–${number(v * high)}` : '0'
  let label = `${MARK}${number(v)} units${MARK}`
  while (ranges.has(label) && ranges.get(label) !== range) label += MARK
  ranges.set(label, range)
  return label
}
export const ranged = s => s.replace(AMOUNT, label => ranges.get(label) ?? label)
