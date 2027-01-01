// The Costs page: one screen per tool. Holds what is chosen, loads the traces and draws the page.
// Data: { total, start, end, unpriced?, split, effort, projects, conversations, prompts }. A split is dollars by model, then by kind of cost; effort is a split per level.
import { clearRanges, dollars, unit, usd } from '/costs/amounts.mjs'
import { priceNews } from '/costs/costs.mjs'
import { built, overview, peakDay, peakHour } from '/costs/data.mjs'
import { codexQuota, convert, quotaOf } from '/costs/quota.mjs'
import { TOOLS, charts, effortBars } from '/page/overview/charts.mjs'
import { el, titled } from '/page/overview/dom.mjs'
import { explain, explainCodex } from '/page/overview/explainer.mjs'
import { gaps } from '/page/overview/gaps.mjs'
import { showQuota, unitBar, unitSwitch } from '/page/overview/quota.mjs'
import { bring, smooth, smoothClicks } from '/page/overview/smooth.mjs'
import { details, detailsUrl, section } from '/page/overview/spikes.mjs'
import { projectView, talkView } from '/page/overview/talk.mjs'
import { LEVEL, terms } from '/page/overview/terms.mjs'
import { costIn, date, named, strip } from '/page/overview/time.mjs'

const SHOWN = 5
const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
// When the prices were last checked, and when one last changed.
const moment = t => `${day(t)}, ${new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
const year = t => `${day(t)}, ${new Date(t).getFullYear()}`
function priceLine(tool) {
  const { fresh, checked, since, changed, models } = priceNews(tool)
  return `${fresh ? 'Prices checked' : 'Newer prices could not be loaded. These were checked'} ${moment(checked)} · ${changed ? `last change ${year(changed)}: ${models.length > 2 ? models.length + ' models' : models.join(', ')}, for calls from then on` : `no change since ${year(since)}`}`
}

const together = splits => {
  const all = {}
  for (const s of splits) for (const [m, kinds] of Object.entries(s)) for (const [k, v] of Object.entries(kinds)) (all[m] ??= {})[k] = (all[m][k] ?? 0) + v
  return all
}

function list(tool, title, items, spikes, id) {
  const max = Math.max(...items.map(x => x.cost)), word = title.split(' ').at(-1), section = el('section', 'list', ...titled(title, [LEVEL[word](id), ['Model, Cache and output', items.length > 1 ? `The two charts under the list add up only these ${items.length} ${word}.` : 'The two charts under the list show only this one.']]))
  // A row opens under itself, one at a time in each list.
  let view = null, opened = null
  const close = () => { view?.drop?.(); view?.remove(); opened?.setAttribute('aria-expanded', 'false'); view = opened = null }
  const open = (row, { call, project }) => {
    const again = opened === row
    close()
    if (again) return
    view = project ? projectView(spikes, id, project, close) : talkView(spikes, id, call, close)
    opened = row
    row.after(view)
    row.setAttribute('aria-expanded', 'true')
    bring(row, 'start', view)
  }
  const rows = items.map((x, n) => {
    const name = el('div', 'name', x.name), bar = el('i')
    name.title = x.name
    bar.style.width = `calc(var(--full, 520px) * ${x.cost / max})`
    const row = el('div', 'item', el('div', 'who', name, el('small', '', x.small)), el('div', 'track', bar, el('b', '', usd(x.cost))))
    row.hidden = n >= SHOWN
    row.tabIndex = 0
    row.setAttribute('role', 'button')
    row.setAttribute('aria-expanded', 'false')
    row.onclick = () => open(row, x.open)
    row.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(row, x.open) } }
    return row
  })
  section.append(...rows)
  if (rows.length > SHOWN) {
    const more = el('button', 'more', 'Show more')
    more.type = 'button'
    more.ariaExpanded = 'false'
    more.onclick = () => {
      const open = more.ariaExpanded === 'false'
      close()
      rows.forEach((r, n) => { r.hidden = !open && n >= SHOWN })
      more.ariaExpanded = String(open)
      more.textContent = open ? 'Show less' : 'Show more'
    }
    section.append(more)
  }
  section.append(charts(tool, together(items.map(x => x.split))))
  return section
}

const app = document.querySelector('#app'), folders = {}
let sides = null, progress = '', newest = 'claude', records = [], ever = [], slice = null, opened = ''
// The time slice, one for both tools. It opens under the line that was clicked: the band's or the bar's.
const timebar = el('div', 'timebar')
timebar.hidden = true
document.querySelector('.appbar').after(timebar)
const previous = []
// Every chosen time is a step in the browser's history, kept in the entry itself, so Back, Forward and Reload bring it back.
const same = (a, b) => a?.from === b?.from && a?.to === b?.to
const note = how => history[how + 'State']({ time: slice, previous: [...previous] }, '')
const turn = s => { slice = s; sides = overview(records, slice) }
const select = s => { const other = !same(s, slice); turn(s); if (other) note('push'); show() }
function recall() {
  const { time = null, previous: before = [] } = history.state ?? {}
  previous.splice(0, Infinity, ...before)
  return time
}
history.scrollRestoration = 'manual'
slice = recall()
// `tcl open` asks for today. Only on arrival: after that the browser's history holds the chosen time.
if (!history.state && new URLSearchParams(location.search).get('time') === 'today') {
  const d = new Date(), at = add => new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime()
  slice = { from: at(0), to: at(1) }
}
note('replace')
addEventListener('popstate', () => {
  if (!history.state) return note('replace') // a link: the same time on another page
  const time = recall()
  if (same(time, slice)) return
  // With another address too, the page is drawn by hashchange, which comes right after.
  if (parts().join('/') === shown) smooth(() => { turn(time); show() }); else turn(time)
})
let shown = ''
// Each tab starts in dollars and remembers its own choice.
let plan = ''
const quota = { claude: null, codex: null }, quotaOn = { claude: false, codex: false }
const bar = unitBar(() => setUnit(false), () => unit.codex
  ? explainCodex(unit.codex, built(records).codex)
  : explain(quota.claude, built(records).claude))
const setUnit = on => {
  const id = chosen()
  if (on !== quotaOn[id]) smooth(() => { quotaOn[id] = on; show() })
}
const comparison = () => chosen() === 'codex'
  ? ever.map(t => t.id === 'claude' ? { ...t, color: '#8592c4', labelColor: '#4f5c94' } : t)
  : ever
const pick = s => smooth(() => { previous.length = 0; select(s) })
const when = (place, words) => {
  const b = el('button', 'when', words)
  b.type = 'button'
  b.setAttribute('aria-expanded', String(opened === place))
  b.title = 'Choose a time'
  b.onclick = () => {
    opened = opened === place ? '' : place
    // Keep the open spike, its trace and the scroll position while inspecting the time range.
    if (place === 'bar' && app.querySelector('.details')) {
      b.setAttribute('aria-expanded', String(opened === place))
      timebar.querySelector('.strip')?.remove()
      if (opened) timebar.append(strip(comparison(), slice, pick, follow))
    } else show()
  }
  return b
}
// The way back, beside every chosen time.
const reset = () => { if (!slice) return null; const b = el('button', 'reset', 'Back to all time'); b.type = 'button'; b.onclick = () => pick(null); return b }
const period = () => slice ? named(slice) : 'All time'
// While a range is dragged, the band and the bar already say its name and cost.
const follow = s => {
  const tool = ever.find(t => t.id === chosen()), cost = usd(tool ? costIn(tool, s) : 0)
  for (const b of document.querySelectorAll('.when')) b.textContent = named(s)
  for (const e of document.querySelectorAll('.intro .total, .timebar .sum')) e.textContent = cost
}
// A time in which this tool made no calls.
const none = id => { const other = ever.find(t => t.id !== id && costIn(t, slice)); return el('p', 'none', `No ${id === 'codex' ? 'Codex' : 'Claude Code'} calls in this time.` + (other ? ` ${other.name} cost ${dollars(costIn(other, slice))}.` : '')) }
const away = () => { const band = app.querySelector('.intro, .band'); timebar.hidden = !ever.length || !!progress || !band || band.getBoundingClientRect().bottom > document.querySelector('.appbar').offsetHeight }
addEventListener('resize', away)
addEventListener('scroll', away, { passive: true })
smoothClicks(() => away())
function placeTime(id, total) {
  if (progress || !ever.length) return
  const band = app.querySelector('.intro, .band')
  const timeline = app.querySelector('.timeline')
  if (timeline) {
    if (previous.length) {
      const back = el('button', 'previous pill', 'Back to ' + named(previous.at(-1)))
      back.onclick = () => smooth(() => select(previous.pop()))
      timeline.append(back)
    }
    const calls = sides[id].calls
    if (!opened) timeline.append(strip(ever.filter(t => t.id === id), slice, pick, follow, ever))
    const day = peakDay(calls, slice), hour = peakHour(calls, slice)
    const add = (label, peak) => {
      const button = el('button', 'peak', el('b', '', label), el('span', '', named(peak)), el('b', '', usd(peak.cost)))
      button.onclick = () => smooth(() => {
        opened = ''
        if (slice) previous.push(slice)
        select({ from: peak.from, to: peak.to })
        const result = app.querySelector('.timeline .said')
        result.tabIndex = -1
        result.focus({ preventScroll: true })
        bring(result, 'center', result, 'auto')
      })
      timeline.append(button)
    }
    if (day) add('Most expensive day', day)
    if (hour && (!day || hour.from < day.from || hour.to > day.to || Math.abs(hour.cost - day.cost) > 1e-10)) add('Most expensive 60 minutes', hour)
  }
  if (timeline && timeline.childElementCount === 1) timeline.remove()
  if (opened === 'band') band.after(strip(comparison(), slice, pick, follow))
  timebar.replaceChildren(el('div', 'line', when('bar', slice ? 'Only ' + period() : period()), reset(), el('span', '', TOOLS[id].title + ': ', el('span', 'sum', usd(total)))), ...(opened === 'bar' ? [strip(comparison(), slice, pick, follow)] : []))
  away()
}
// The address: #tool, or #tool/level and #tool/level/number for the cost spikes behind it.
const parts = () => location.hash.slice(1).split('/')
const chosen = () => TOOLS[parts()[0]] ? parts()[0] : newest

function show() {
  clearRanges()
  shown = parts().join('/')
  document.documentElement.toggleAttribute('data-sliced', !!slice)
  const id = chosen(), canQuota = !!quota[id]
  const wasClaude = unit.quota && !unit.codex
  unit.quota = canQuota && quotaOn[id]
  unit.codex = unit.quota && id === 'codex' ? quota.codex : null
  const useClaude = unit.quota && id === 'claude'
  if (wasClaude !== useClaude) {
    convert(built(records).claude, useClaude ? quota.claude : null)
    sides = overview(records, slice)
  }
  bar.hidden = !unit.quota
  const d = sides?.[id], tool = { ...TOOLS[id], slices: TOOLS[id].models(d?.split ?? {}) }
  document.documentElement.dataset.tool = id
  for (const page of ['how', 'about']) document.getElementById(page).href = `/page/${page}.html#${id}`
  document.getElementById('trends').href = '/trends#' + id
  document.title = tool.title + ' · TokenCostLens'
  const some = d?.total > 0, [, level, number] = parts(), inside = ['projects', 'conversations', 'prompts', 'calls'].includes(level)
  for (const a of document.querySelectorAll('.switch a')) {
    a.dataset.tool === id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')
    a.href = inside ? detailsUrl(a.dataset.tool, level) : '#' + a.dataset.tool
  }
  // The spikes compare every cost with the average, so their own page waits for all traces.
  if (inside && some && !progress) {
    const { page, open } = details(d.spikes, id, level)
    app.replaceChildren(page)
    placeTime(id, d.total)
    if (number) open(number - 1)
    return
  }
  const range = progress || (ever.length ? when('band', slice ? period() : `All time, ${date(Math.min(...ever.map(t => t.start)))} – ${date(Date.now())}`) : some ? `${day(d.start)} – ${day(d.end)}, ${new Date(d.end).getFullYear()}` : d?.incomplete.length ? 'No costs to add up. What was found is listed below.' : 'No traces found in ' + (folders[id] ?? []).join(' and '))
  const why = el('a', '', 'Why no quota?')
  why.href = `/page/how.html#${id}-quota`
  why.ariaHasPopup = 'dialog'
  why.onclick = e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); showQuota(id) }
  const unpriced = !progress && (some || slice) && d?.unpriced
    ? el('span', 'unpriced', id === 'codex' && !slice ? d.unpriced : ` · ${d.unpriced}`)
    : null
  const intro = el('div', 'intro', el('h1', '', tool.title), el('div', 'total', some || slice ? usd(d?.total ?? 0) : '\u00a0'), el('div', 'range', range, el('span', 'under', unpriced, progress ? null : reset())), some || slice ? el('div', 'range price', unit.quota ? 'Estimate from list price' : 'API list price', canQuota ? unitSwitch(unit.quota, setUnit) : ' · ', canQuota ? null : why) : null, some && !progress ? el('div', 'checked', priceLine(id)) : null)
  // The longer effort chart of the two tools sets the distances of both, so nothing moves when you switch.
  const rows = Math.max(0, ...Object.values(sides ?? {}).map(s => Object.keys(s.effort).length))
  if (rows) app.style.setProperty('--effort', rows * 60 + 'px')
  app.replaceChildren(el('section', 'top', intro, some ? charts(tool, d.split, terms(id)) : null, some ? effortBars(tool, d.effort) : null, slice && !some && !d?.unpriced ? none(id) : null),
    ...(!progress && ever.some(t => t.id === id) ? [el('section', 'timeline', el('h2', '', 'Cost over time'))] : []),
    ...(some ? [section(d.spikes, id)] : []),
    ...(some ? [['Top 25 projects', d.projects], ['Top 25 conversations', d.conversations], ['Top 25 prompts', d.prompts]].filter(([, l]) => l.length).map(([title, l]) => list(tool, title, l, d.spikes, id)) : []),
    ...(d?.incomplete.length || d?.timeless.length ? [gaps({ groups: d.incomplete, timeless: d.timeless }, d.total, d.spikes, id)] : []))
  placeTime(id, d?.total ?? 0)
}

// The app sends one line of JSON per trace, newest first. After 3 seconds the page shows what has been read so far.
async function load() {
  const reader = (await fetch('/traces')).body.pipeThrough(new TextDecoderStream()).getReader(), begin = performance.now()
  let files = 0, tail = '', complete = false
  const update = () => {
    const last = tool => records.reduce((t, r) => r.tool === tool && r.end > t ? r.end : t, 0)
    newest = last('codex') > last('claude') ? 'codex' : 'claude'
    sides = overview(records, slice)
    show()
  }
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    const lines = (tail + value).split('\n')
    tail = lines.pop()
    for (const line of lines) {
      const r = JSON.parse(line)
      if (r.done) { complete = true; Object.assign(folders, r.folders); plan = r.plan } else if ('files' in r) files = r.files
      else records.push(r)
    }
    progress = `Reading your traces: ${records.length} of ${files}`
    if (!sides && !complete && performance.now() - begin > 3000) update()
    const at = document.querySelector('.range')
    if (at) at.textContent = progress
  }
  if (!complete) throw Error('stopped early')
  progress = ''
  const all = overview(records)
  quota.codex = codexQuota(built(records).codex, records.flatMap(r => r.readings ?? []))
  quota.claude = quotaOf(built(records).claude, records.flatMap(r => r.hits ?? []), plan)
  ever = [['claude', 'Claude Code', '#a8431c'], ['codex', 'Codex', '#222a5e']].map(([k, name, color]) => ({ id: k, name, color, calls: all[k].calls, start: all[k].start, end: all[k].end })).filter(t => t.calls.length)
  update()
}
// From the details of a spike back to the section they were opened from, any other way to the top.
addEventListener('hashchange', e => {
  const was = new URL(e.oldURL).hash.split('/'), now = parts()
  smooth(() => {
    scrollTo(0, 0)
    show()
    if (was.length > 1 && now.length < 2 && was[0] === '#' + now[0]) app.querySelector('.spikes')?.scrollIntoView()
  })
})
progress = 'Reading your traces'
show()
load().catch(() => { progress = 'The app stopped before every trace was read. Start it again and reload this page.'; show() })
