// The Costs page: one screen per tool. Holds what is chosen, loads the traces and draws the page.
// Data: { total, start, end, unpriced?, split, effort, projects, conversations, prompts }. A split is dollars by model, then by kind of cost; effort is a split per level.
import { clearRanges, dollars, unit, usd } from '/costs/units/amounts.mjs'
import { everyCall, priceNews } from '/costs/costs.mjs'
import { built, overview, peakDay, peakHour, TOP } from '/costs/overview/data.mjs'
import { levelOf } from '/costs/overview/spikes-data.mjs'
import { TOOLS as NAMED } from '/costs/words.mjs'
import { codexQuota, convert, quotaOf } from '/costs/units/quota.mjs'
import { TOOLS, charts, effortBars } from '/page/overview/sections/totals/charts.mjs'
import { el } from '/page/overview/elements/dom.mjs'
import { choiceOf, daysOf, keptView, remember } from '/page/overview/kept.mjs'
import { explain, explainCodex } from '/page/overview/sections/quota/explainer.mjs'
import { gaps } from '/page/overview/sections/totals/gaps.mjs'
import { list } from '/page/overview/sections/totals/list.mjs'
import { showQuota, unitBar, unitSwitch } from '/page/overview/sections/quota/quota.mjs'
import { bring, place, smooth, smoothClicks } from '/page/overview/elements/smooth.mjs'
import { details, detailsUrl, section } from '/page/overview/sections/spikes/spikes.mjs'
import { LEVEL, terms } from '/page/overview/elements/terms.mjs'
import { newestTool, readAll, UNREAD, website } from '/page/traces.mjs'
import { LIMITS, limitChart, noteOf, windowOf } from '/page/overview/sections/time/limits.mjs'
import { costIn, date, named, onStrip, strip } from '/page/overview/sections/time/time.mjs'

const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
// When the prices were last checked, and when one last changed.
const moment = t => `${day(t)}, ${new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
const year = t => `${day(t)}, ${new Date(t).getFullYear()}`
function priceLine(tool) {
  const { fresh, checked, since, changed, models } = priceNews(tool)
  return `${fresh ? 'Prices checked' : 'Newer prices could not be loaded. These were checked'} ${moment(checked)} · ${changed ? `last change ${year(changed)}: ${models.length > 2 ? models.length + ' models' : models.join(', ')}, for calls from then on` : `no change since ${year(since)}`}`
}

const app = document.querySelector('#app'),
  folders = {}
let sides = null,
  progress = '',
  newest = 'claude',
  records = [],
  ever = [],
  slice = null,
  opened = ''
// What was left last time. The kept time is for a new arrival only, and waits until every log is read.
const view = keptView()
let later = history.state || new URLSearchParams(location.search).get('time') === 'today' ? null : view.time,
  seen
// The time slice, one for both tools. It opens under the line that was clicked: the band's or the bar's.
const timebar = el('div', 'timebar')
timebar.hidden = true
document.querySelector('.appbar').after(timebar)
const previous = []
// Every chosen time is a step in the browser's history, kept in the entry itself, so Back, Forward and Reload bring it back.
const same = (a, b) => a?.from === b?.from && a?.to === b?.to && a?.limit === b?.limit
const note = how => {
  if (how === 'push') left[here] = scrollY
  const { id = Math.random(), y = scrollY } = (how === 'replace' && history.state) || {}
  history[how + 'State']({ time: slice, previous: [...previous], id, y }, '')
  here = id
}
// So is the place on the page: saved when scrolling stops, and before a click that may lead away.
// Back and Forward don't wait for that: when they come, the page still stands where it was left.
const left = {} // the place of every step left since the page was loaded
let here = null,
  resting = 0,
  back = null // the place to return to, when Back or Forward brought us here
const keep = () => {
  clearTimeout(resting)
  if (history.state && history.state.y !== scrollY) history.replaceState({ ...history.state, y: scrollY }, '')
}
addEventListener('scroll', () => {
  clearTimeout(resting)
  resting = setTimeout(keep, 100)
})
addEventListener('click', keep, true)
// Both tools as they are shown: in dollars, or the chosen one in quota units.
let inUnits = null
const shownSides = () => inUnits ?? built(records)
const turn = s => {
  slice = s
  sides = overview(records, slice, shownSides())
}
const select = s => {
  const other = !same(s, slice)
  turn(s)
  if (other) note('push')
  show()
}
function recall() {
  const { time = null, previous: before = [] } = history.state ?? {}
  previous.splice(0, Infinity, ...before)
  return time
}
history.scrollRestoration = 'manual'
slice = recall()
// `tcl open` asks for today. Only on arrival: after that the browser's history holds the chosen time.
if (!history.state && new URLSearchParams(location.search).get('time') === 'today') {
  const d = new Date(),
    at = add => new Date(d.getFullYear(), d.getMonth(), d.getDate() + add).getTime()
  slice = { from: at(0), to: at(1) }
}
note('replace')
addEventListener('popstate', () => {
  clearTimeout(resting)
  left[here] = scrollY
  back = history.state && (left[history.state.id] ?? history.state.y)
  if (!history.state) return note('replace') // a link: the same time on another page
  here = history.state.id
  const time = recall()
  if (same(time, slice)) return
  // With another address too, the page is drawn by hashchange, which comes right after.
  if (parts().join('/') === shown)
    smooth(() => {
      turn(time)
      show()
    })
  else turn(time)
})
let shown = ''
// Each tool starts in dollars, or as it was left, and remembers its own choice.
const quota = { claude: null, codex: null },
  quotaOn = { ...view.quota }
const bar = unitBar(
  () => setUnit(false),
  () => (chosen() === 'codex' ? explainCodex(quota.codex, built(records).codex) : explain(quota.claude, built(records).claude)),
)
const setUnit = on => {
  const id = chosen()
  if (on !== quotaOn[id])
    smooth(() => {
      quotaOn[id] = on
      show()
    })
}
const comparison = () =>
  chosen() === 'codex' ? ever.map(t => (t.id === 'claude' ? { ...t, color: '#8592c4', labelColor: '#4f5c94' } : t)) : ever
const pick = s =>
  smooth(() => {
    previous.length = 0
    column = null
    select(s)
  })
// The latest window of each usage limit. A slice with `limit` always means the window of the tool on the page, as it is now.
let usage = null,
  column = null // the open column of a window
const limitSlice = kind => {
  const w = windowOf(chosen(), kind, records, usage)
  return w && { ...onStrip(ever, w), limit: kind }
}
const limits = charted => {
  const id = chosen(),
    tool = comparison().find(t => t.id === id)
  return Object.keys(LIMITS)
    .map(kind => ({ kind, whole: windowOf(id, kind, records, usage) }))
    .filter(l => l.whole)
    .map(({ kind, whole }) => ({
      name: LIMITS[kind],
      on: slice?.limit === kind,
      note: noteOf(id, whole),
      pick: () => pick(limitSlice(kind)),
      whole,
      part: kind === 'week' ? 'day' : 'half hour',
      chart:
        charted && tool
          ? () =>
              limitChart(kind, whole, tool, {
                open: column,
                contents: (s, name) => {
                  const d = overview(records, s, shownSides())[id]
                  return list(
                    { ...TOOLS[id], slices: TOOLS[id].models(d.split) },
                    `${name}: ${d.conversations.length < TOP ? '' : `top ${TOP} `}conversations`,
                    d.conversations,
                    d.spikes,
                    id,
                    d.split,
                  )
                },
                change: (act, [first, to]) =>
                  smooth(() => {
                    column = act()
                    if (column) bring(first, 'nearest', to)
                  }),
              })
          : null,
    }))
}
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
      if (opened) timebar.append(strip(comparison(), slice, pick, follow, limits()))
    } else show()
  }
  return b
}
// The way back, beside every chosen time.
const reset = () => {
  if (!slice) return null
  const b = el('button', 'reset', 'Back to all time')
  b.type = 'button'
  b.onclick = () => pick(null)
  return b
}
const period = () =>
  slice?.limit && ever.length
    ? `${LIMITS[slice.limit]}: ${named(windowOf(chosen(), slice.limit, records, usage) ?? slice)}`
    : slice
      ? named(slice)
      : 'All time'
// While a range is dragged, the band and the bar already say its name and cost.
const follow = s => {
  const tool = ever.find(t => t.id === chosen()),
    cost = usd(tool ? costIn(tool, s) : 0)
  for (const b of document.querySelectorAll('.when')) b.textContent = named(s)
  for (const e of document.querySelectorAll('.intro .total, .timebar .sum')) e.textContent = cost
  // The conversation is that of the time before, until the new one is picked.
  for (const e of document.querySelectorAll('.topone')) e.style.visibility = 'hidden'
}
// A time in which this tool made no calls.
const none = id => {
  const other = ever.find(t => t.id !== id && costIn(t, slice))
  return el(
    'p',
    'none',
    `No ${NAMED[id].name} calls in this time.` + (other ? ` ${other.name} cost ${dollars(costIn(other, slice))}.` : ''),
  )
}
// No traces of this tool at all: what to do next, and the way to the other tool if it has costs.
const start = id => {
  const other = ever.find(t => t.id !== id),
    link = other && el('a', '', `See your ${other.name} costs`)
  if (link) link.href = '#' + other.id
  if (website) {
    const add = el('button', 'pill', `Add ${NAMED[id].name}`)
    add.type = 'button'
    add.onclick = () => website.add(id)
    return el('p', 'none', `No ${NAMED[id].name} logs opened yet. `, add, ' ', link ?? null)
  }
  return el(
    'p',
    'none',
    `${other ? `No ${NAMED[id].name} logs found. ` : ''}Use ${NAMED[id].name} in the terminal, then reload this page. `,
    link ?? null,
  )
}
const away = () => {
  const band = app.querySelector('.intro, .band')
  timebar.hidden =
    !ever.length || !!progress || !band || band.getBoundingClientRect().bottom > document.querySelector('.appbar').offsetHeight
}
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
    if (!opened)
      timeline.append(
        strip(
          ever.filter(t => t.id === id),
          slice,
          pick,
          follow,
          limits(true),
          ever,
        ),
      )
    // In a limit's window the columns already show its peaks.
    const day = slice?.limit ? null : peakDay(calls, slice),
      hour = slice?.limit ? null : peakHour(calls, slice)
    const add = (label, peak) => {
      const button = el('button', 'peak', el('b', '', label), el('span', '', named(peak)), el('b', '', usd(peak.cost)))
      button.onclick = () =>
        smooth(() => {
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
    if (hour && (!day || hour.from < day.from || hour.to > day.to || Math.abs(hour.cost - day.cost) > 1e-10))
      add('Most expensive 60 minutes', hour)
  }
  if (timeline && timeline.childElementCount === 1) timeline.remove()
  if (opened === 'band') band.after(strip(comparison(), slice, pick, follow, limits()))
  timebar.replaceChildren(
    el(
      'div',
      'line',
      when('bar', slice && !slice.limit ? 'Only ' + period() : period()),
      reset(),
      el('span', '', TOOLS[id].title + ': ', el('span', 'sum', usd(total))),
    ),
    ...(opened === 'bar' ? [strip(comparison(), slice, pick, follow, limits())] : []),
  )
  away()
}
// The address: #tool, or #tool/level and #tool/level/number for the cost spikes behind it.
const parts = () => location.hash.slice(1).split('/')
const chosen = () => (TOOLS[parts()[0]] ? parts()[0] : (view.tool ?? newest))

const firstDay = () => new Date(Math.min(...ever.map(t => t.start))).setHours(0, 0, 0, 0)
function comeBack() {
  if (!later || progress || !ever.length) return
  const s = later === 'five' || later === 'week' ? limitSlice(later) : daysOf(later, firstDay())
  later = null
  if (s && !slice) {
    turn(s)
    note('replace')
  }
}
// The choices only. While logs are read, only a tool named by the address is certain.
function rememberView(id) {
  if (progress && !TOOLS[parts()[0]]) return
  remember({ tool: id, quota: { ...keptView().quota, [id]: quotaOn[id] } })
  if (progress || !ever.length || slice === seen) return
  seen = slice
  remember({ time: choiceOf(slice, firstDay()) })
}

// The most expensive conversation, beside the total. It is the first of its spikes.
function topOne(id, d) {
  const { name, cost } = levelOf(d.spikes, 'conversations').shown[0]
  const a = el('a', 'topone', el('span', '', 'Most expensive conversation'), el('b', 'name', name), el('b', '', usd(cost)))
  a.href = detailsUrl(id, 'conversations', 0)
  a.title = name
  return a
}

// Below 900 px this stands in for the page: the total and the 3 most expensive conversations. A wider window leaves it empty.
const narrow = matchMedia('(width < 900px)')
narrow.addEventListener('change', () => brief(chosen(), sides?.[chosen()]))
function brief(id, d) {
  const box = document.querySelector('#small .brief'),
    title = el('h1', '', TOOLS[id].title)
  if (!narrow.matches) return box.replaceChildren()
  if (progress) return box.replaceChildren(title, el('p', 'reading', progress))
  const time = el('p', '', period()),
    left = [d?.unread ? `${d.unread}: press Update` : null, d?.unpriced].filter(Boolean).map(s => el('p', '', s))
  if (!(d?.total > 0)) {
    const why =
      ever.some(t => t.id === id) && slice
        ? `No ${NAMED[id].name} costs in this time.`
        : d?.incomplete.length || d?.unpriced
          ? 'No costs to add up.'
          : `No ${NAMED[id].name} logs found.`
    return box.replaceChildren(title, time, el('p', '', why), ...left)
  }
  const rows = d.conversations.slice(0, 3).map(c => el('li', '', el('span', '', c.name), el('b', '', usd(c.cost))))
  box.replaceChildren(
    title,
    time,
    el('div', 'amount', usd(d.total)),
    el('p', '', unit.quota ? 'Quota units, estimated from list price' : 'API list price'),
    ...left,
    el('h2', '', 'Most expensive conversations'),
    el('ol', '', ...rows),
  )
}

function show() {
  comeBack()
  clearRanges()
  shown = parts().join('/')
  document.documentElement.toggleAttribute('data-sliced', !!slice)
  const id = chosen(),
    canQuota = !!quota[id]
  if (slice?.limit && ever.length) {
    const s = limitSlice(slice.limit)
    if (!same(s, slice)) {
      turn(s)
      note('replace')
    }
  }
  const use = quotaOn[id] ? quota[id] : null
  if (use !== unit.quota) {
    inUnits = use && { ...built(records), [id]: convert(built(records)[id], use) }
    sides = overview(records, slice, shownSides())
    ever = ever.map(t => ({ ...t, calls: everyCall(shownSides()[t.id]) }))
  }
  Object.assign(unit, { quota: use, tool: id })
  bar.hidden = !unit.quota
  const d = sides?.[id],
    tool = { ...TOOLS[id], slices: TOOLS[id].models(d?.split ?? {}) }
  document.documentElement.dataset.tool = id
  rememberView(id)
  brief(id, d)
  for (const page of ['how', 'about']) document.getElementById(page).href = `/page/${page}.html#${id}`
  document.getElementById('trends').href = '/simple#' + id
  document.title = tool.title + ' · TokenCostLens'
  const some = d?.total > 0,
    [, level, number] = parts(),
    inside = Object.hasOwn(LEVEL, level)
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
  const range =
    progress ||
    (ever.length
      ? when('band', slice ? period() : `All time, ${date(Math.min(...ever.map(t => t.start)))} – ${date(Date.now())}`)
      : some
        ? `${day(d.start)} – ${day(d.end)}, ${new Date(d.end).getFullYear()}`
        : d?.incomplete.length
          ? 'No costs to add up. What was found is listed below.'
          : 'No logs found in ' + (folders[id] ?? []).join(' and '))
  // Quota is worked out from all traces, so nothing is said about it before the last one.
  const why = el('a', '', 'Why no quota?')
  why.href = `/page/how.html#${id}-quota`
  why.ariaHasPopup = 'dialog'
  why.onclick = e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault()
    showQuota(
      id,
      website &&
        (() => {
          website.pro()
          claudeQuota('claude_pro')
          setUnit(true)
        }),
    )
  }
  const unpriced =
    !progress && (some || slice) && d?.unpriced ? el('span', 'unpriced', id === 'codex' && !slice ? d.unpriced : ` · ${d.unpriced}`) : null
  const unread = !progress && d?.unread ? el('b', 'unread', d.unread + UNREAD.act) : null
  const intro = el(
    'div',
    'intro',
    el('h1', '', tool.title + (progress && some ? ' so far' : '')),
    el('div', 'total', some || slice ? usd(d?.total ?? 0) : '\u00a0'),
    el('div', 'range', range, el('span', 'under', unread, unpriced, progress ? null : reset())),
    some || slice
      ? el(
          'div',
          'range price',
          unit.quota ? 'Estimate from list price' : 'API list price',
          canQuota ? unitSwitch(!!unit.quota, setUnit) : progress ? null : ' · ',
          canQuota || progress ? null : why,
        )
      : null,
    some && !progress ? el('div', 'checked', priceLine(id)) : null,
    some && !progress ? topOne(id, d) : null,
  )
  // The longer effort chart of the two tools sets the distances of both, so nothing moves when you switch.
  const rows = Math.max(0, ...Object.values(sides ?? {}).map(s => Object.keys(s.effort).length))
  if (rows) app.style.setProperty('--effort', rows * 60 + 'px')
  app.replaceChildren(
    el(
      'section',
      'top',
      intro,
      some ? charts(tool, d.split, terms(id)) : null,
      some ? effortBars(tool, d.effort) : null,
      slice && !some && !d?.unpriced ? none(id) : null,
      !progress && !slice && !some && !d?.unpriced && !d?.incomplete.length && !d?.timeless.length ? start(id) : null,
    ),
    ...(!progress && ever.some(t => t.id === id) ? [el('section', 'timeline', el('h2', '', 'Cost over time'))] : []),
    ...(some ? [section(d.spikes, id)] : []),
    ...(some
      ? [
          [`Top ${TOP} projects`, d.projects],
          [`Top ${TOP} conversations`, d.conversations],
          [`Top ${TOP} prompts`, d.prompts],
        ]
          .filter(([, l]) => l.length)
          .map(([title, l]) => list(tool, title, l, d.spikes, id))
      : []),
    ...(d?.incomplete.length || d?.timeless.length ? [gaps({ groups: d.incomplete, timeless: d.timeless }, d.total, d.spikes, id)] : []),
  )
  placeTime(id, d?.total ?? 0)
}

const claudeQuota = plan => {
  quota.claude = quotaOf(
    built(records).claude,
    records.flatMap(r => r.hits ?? []),
    plan,
  )
}

// After 3 seconds the page shows what has been read so far.
async function load() {
  const update = (ready = overview(records, slice, shownSides())) => {
    newest = newestTool(records)
    sides = ready
    show()
  }
  const end = await readAll(now => {
    records = now.records
    progress = `Reading your logs: ${records.length} of ${now.files}`
    if (now.late && !sides) update()
    for (const at of document.querySelectorAll('.range, .reading')) at.textContent = progress
  })
  records = end.records
  Object.assign(folders, end.folders)
  progress = ''
  const all = overview(records)
  quota.codex = codexQuota(
    built(records).codex,
    records.flatMap(r => r.readings ?? []),
  )
  claudeQuota(end.plan)
  usage = end.usage ?? null
  ever = Object.entries(NAMED)
    .map(([k, tool]) => ({ id: k, ...tool, calls: all[k].calls, start: all[k].start, end: all[k].end }))
    .filter(t => t.calls.length)
  update(slice || inUnits ? undefined : all)
  // After a reload, or Back from another page. The website first adds its line about the saved logs.
  setTimeout(() => history.state?.y && scrollTo({ top: history.state.y, behavior: 'instant' }))
}
// Back and Forward return to the place that was left. A link leads to the top, and from the details of a spike to their section.
addEventListener('hashchange', e => {
  const was = new URL(e.oldURL).hash.split('/'),
    now = parts(),
    y = back
  back = null
  smooth(() => {
    scrollTo(0, 0)
    show()
    if (y !== null) place(y)
    else if (was.length > 1 && now.length < 2 && was[0] === '#' + now[0]) app.querySelector('.spikes')?.scrollIntoView()
  })
})
progress = 'Reading your logs'
show()
const stopped = e => {
  console.error(e)
  progress = 'The app stopped before every log was read. Start it again and reload this page.'
  show()
}
if (website)
  website.again = () => {
    progress = 'Reading your logs'
    show()
    load().catch(stopped)
  }
load().catch(stopped)
