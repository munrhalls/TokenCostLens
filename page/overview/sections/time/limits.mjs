// The latest 5-hour and week window of a tool, a line that says where its times come from, and its costs as columns.
// Here a click doesn't choose another time: it opens what the column is made of.
import { dollars, unit, usd } from '/costs/units/amounts.mjs'
import { claudeFive, claudeWeek, codexWindow, columnsOf, wholeMinutes } from '/costs/units/windows.mjs'
import { el } from '/page/overview/elements/dom.mjs'
import { website } from '/page/traces.mjs'

export const LIMITS = { five: '5-hour limit', week: 'Week limit' }
const today = t => new Date(t).toDateString() === new Date().toDateString()
const moment = t =>
  new Date(t).toLocaleString('en-US', {
    ...(today(t) ? {} : { weekday: 'short', month: 'short', day: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
  })

let of = null,
  times = {}
const timesOf = (records, tool) => {
  if (of !== records) [of, times] = [records, {}]
  return (times[tool] ??= records
    .filter(r => r.tool === tool)
    .flatMap(r => r.calls.map(c => c.time))
    .filter(Boolean)
    .sort((a, b) => a - b))
}
// `usage`: what Claude Code saved of its meter, { five, week }. Null without anything to go by; then the week is the last 7 days.
export function windowOf(tool, kind, records, usage) {
  const now = Date.now(),
    d = new Date(now),
    day = add => new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime(),
    all = timesOf(records, tool),
    codex = () => codexWindow(kind, kind === 'five' ? records.flatMap(r => r.readings ?? []) : records.flatMap(r => r.week ?? []), now),
    claude = () =>
      kind === 'five'
        ? claudeFive(
            all,
            records.flatMap(r => r.hits ?? []),
            usage?.five,
            now,
          )
        : claudeWeek(usage?.week, now),
    w = tool === 'codex' ? codex() : claude()
  if (w) return wholeMinutes(w, all)
  return kind === 'week' ? { from: day(-6), to: day(1), source: 'days' } : null
}

export function noteOf(tool, w) {
  const at = moment(w.to),
    resets = w.to <= Date.now() ? `The last one, ended ${at}.` : `Resets ${at}.`
  if (w.source === 'meter') return `${resets} ${w.used}% of your account’s limit used, as of ${moment(w.at)}.`
  if (w.source === 'limit') return `${resets} You reached this limit.`
  if (w.source === 'repeat') return `${resets} That is counted in weeks from the last reset Claude Code saved.`
  if (w.source === 'estimate')
    return (
      `Estimated from your first call: ${w.to <= Date.now() ? 'the last one, ended' : 'resets'} about ${at}. ` +
      (website ? 'The logs don’t have the exact time.' : 'For the exact time, type /usage in Claude Code, then reload this page.')
    )
  if (tool === 'codex') return 'The last 7 days: these Codex logs don’t say when your week resets.'
  return website
    ? 'The last 7 days: the logs don’t say when your week resets.'
    : 'The last 7 days, until Claude Code has saved when your week resets: type /usage in it, then reload this page.'
}

// `open`: the column that was open before the page was drawn again. `contents` gives what a column is made of, `change` shows it.
export function limitChart(kind, w, tool, { open, contents, change }) {
  const cols = columnsOf(kind, w).map(s => ({
      ...s,
      cost: tool.calls.reduce((a, c) => (c.time >= s.from && c.time < s.to ? a + c.cost : a), 0),
    })),
    max = Math.max(...cols.map(c => c.cost)) || 1,
    write = tool.id === unit.tool ? usd : dollars,
    clock = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
    label = t => (kind === 'week' ? `${new Date(t).toLocaleDateString('en-US', { weekday: 'short' })} ${new Date(t).getDate()}` : clock(t)),
    name = c =>
      kind === 'week'
        ? new Date(c.from).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
        : `${clock(c.from)} – ${clock(c.to)}`,
    box = el('div', 'parts'),
    below = el('div', 'contents'),
    now = Date.now()
  const show = c => {
    for (const b of box.children) b.setAttribute('aria-expanded', String(b === c?.button))
    below.replaceChildren(...(c ? [contents(c, `${name(c)}, ${write(c.cost)}`)] : []))
  }
  let shown = null
  for (const c of cols) {
    const bar = el('i')
    bar.style.cssText = `height:${c.cost ? Math.max(3, (88 * c.cost) / max) : 0}px;background:${tool.color}`
    c.button = el('button', c.from > now ? 'later' : '', el('b', '', c.cost ? write(c.cost) : ''), bar, el('small', '', label(c.from)))
    c.button.type = 'button'
    c.button.disabled = !c.cost
    c.button.setAttribute('aria-expanded', 'false')
    c.button.onclick = () =>
      change(() => {
        shown = shown === c ? null : c
        show(shown)
        return shown && { from: c.from, to: c.to }
      }, [box, below])
    box.append(c.button)
  }
  box.style.gridTemplateColumns = `repeat(${cols.length}, minmax(0, 1fr))`
  box.setAttribute('role', 'group')
  box.setAttribute('aria-label', LIMITS[kind])
  shown = cols.find(c => c.from === open?.from && c.to === open?.to && c.cost) ?? null
  if (shown) show(shown)
  return [box, below]
}
