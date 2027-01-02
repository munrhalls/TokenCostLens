// The latest window of a usage limit: when it began, when it resets, and where these times come from.
// Only times here: what the window cost is added up like that of any other time.
export const LENGTH = { five: 5 * 3600000, week: 7 * 24 * 3600000 }
// Claude Code's 5-hour windows begin on a full 10 minutes.
const STEP = 600000,
  MINUTE = 60000
const newest = list => list.reduce((a, b) => (!a || b.time >= a.time ? b : a), null)
const ending = (kind, to, source, more) => ({ from: to - LENGTH[kind], to, source, ...more })

// Codex writes its meter into the log with every answer. The newest one counts, also when a window was reset early.
export function codexWindow(kind, readings, now) {
  const r = newest(readings.filter(r => r.time <= now))
  return r && ending(kind, r.reset, 'meter', { used: r.used, at: r.time })
}

// Claude Code's traces have a reset time only when the 5-hour limit was reached. `meter` { time, reset, used } is what Claude Code
// saved when it last showed the usage. Without either, a window begins with the first call after the one before: an estimate,
// because use outside these traces can begin one too.
export function claudeFive(times, hits, meter, now) {
  const resets = new Map(hits.filter(h => h.time <= now).map(h => [h.reset, h])),
    known = [...resets.values()].map(h => ({ time: h.time, w: ending('five', h.reset, 'limit') }))
  if (meter && meter.time <= now)
    known.push({ time: meter.time, w: ending('five', meter.reset, 'meter', { used: meter.used, at: meter.time }) })
  let w = null
  for (const t of times) {
    if (t > now) break
    if (!w || t >= w.to) w = ending('five', Math.floor(t / STEP) * STEP + LENGTH.five, 'estimate')
    w = newest(known.filter(k => t >= k.w.from && t < k.w.to))?.w ?? w
  }
  // The meter already ran, by use that is not in these traces.
  const last = known.at(-1)?.w
  return last?.source === 'meter' && last.to > now && !(w?.to > last.to) ? last : w
}

// The week comes back every 7 days after a reset that Claude Code saved.
export function claudeWeek(meter, now) {
  if (!meter) return null
  if (now < meter.reset) return ending('week', meter.reset, 'meter', { used: meter.used, at: meter.time })
  return ending('week', meter.reset + (Math.floor((now - meter.reset) / LENGTH.week) + 1) * LENGTH.week, 'repeat')
}

// Codex resets at some second. Whole minutes read better, and are taken only where no call changes sides by it.
export function wholeMinutes(w, times) {
  const from = Math.floor(w.from / MINUTE) * MINUTE,
    to = Math.ceil(w.to / MINUTE) * MINUTE,
    between = (a, b) => times.some(t => t >= a && t < b)
  return { ...w, from: between(from, w.from) ? w.from : from, to: between(w.to, to) ? w.to : to }
}

// The window in columns: days from midnight to midnight, or half hours. The first and the last one are cut by the window.
export function columnsOf(kind, { from, to }) {
  const edges = [from],
    next = t => {
      const d = new Date(t)
      return kind === 'week'
        ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
        : new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes() < 30 ? 30 : 60).getTime()
    }
  while (edges.at(-1) < to) {
    const t = next(edges.at(-1))
    // When the clocks go back, the same half hour comes twice: time still has to move on.
    edges.push(Math.min(to, t > edges.at(-1) ? t : edges.at(-1) + 1800000))
  }
  return edges.slice(1).map((t, i) => ({ from: edges[i], to: t }))
}
