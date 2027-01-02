// What a new tab opens with: the tool, dollars or quota units for each, and the choice of time. Never amounts, names or prompts.
const KEY = 'tokencostlens-view'
const TOOLS = ['claude', 'codex']
const CHOICES = ['today', 'days', 'five', 'week'] // Today, Last 7 days and the two limit windows

// Storage can be blocked, or hold anything: then nothing was kept.
export function keptView() {
  let v = null
  try {
    v = JSON.parse(localStorage.getItem(KEY))
  } catch {}
  return {
    tool: TOOLS.includes(v?.tool) ? v.tool : null,
    quota: { claude: v?.quota?.claude === true, codex: v?.quota?.codex === true },
    time: CHOICES.includes(v?.time) ? v.time : null,
  }
}
export function remember(changes) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...keptView(), ...changes }))
  } catch {}
}

const day = add => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime()
}
// A choice of days, worked out for today. `first`: the first day with logs; the last 7 days don't begin before it.
export const daysOf = (choice, first) =>
  choice === 'today' ? { from: day(0), to: day(1) } : { from: Math.max(first, day(-6)), to: day(1) }
// The choice behind a time. None for days picked by hand.
export const choiceOf = (slice, first) =>
  slice?.limit ??
  ['today', 'days'].find(c => {
    const s = daysOf(c, first)
    return s.from === slice?.from && s.to === slice?.to
  }) ??
  null
