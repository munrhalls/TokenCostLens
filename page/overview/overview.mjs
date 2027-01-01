import { priceNews } from '/costs.mjs'
import { built, overview, peakDay, peakHour } from '/page/overview/data.mjs'
import { explain, explainCodex } from '/page/overview/explainer.mjs'
import { gaps } from '/page/overview/gaps.mjs'
import { bring, smooth, smoothClicks } from '/page/overview/smooth.mjs'
import { showQuota, unitBar, unitSwitch } from '/page/overview/quota.mjs'
import { costIn, date, named, strip } from '/page/overview/time.mjs'
import { clearRanges, codexQuota, convert, dollars, quotaOf, unit, usd } from '/page/overview/unit.mjs'
import { el, pct } from '/page/overview/dom.mjs'
import { details, detailsUrl, LEVEL, projectView, section, talkView, terms, titled } from '/page/overview/spikes.mjs'

// The Costs page: one screen per tool.
// Data: { total, start, end, unpriced?, split, effort, projects, conversations, prompts }. A split is dollars by model, then by kind of cost; effort is a split per level.
const TOOLS = {
  claude: {
    title: 'Your Claude Code costs', step: 60,
    // Up to three slices: Opus, Sonnet and Haiku, or the biggest two and the rest when there are more. `label` is the colour of the name beside the pie.
    models: split => {
      const all = [
        { name: 'Opus', color: '#a8431c', has: m => /opus/.test(m) },
        { name: 'Sonnet', color: '#54200b', has: m => /sonnet/.test(m) },
        { name: 'Haiku', color: '#dd8058', label: '#b4532c', has: m => /haiku/.test(m) },
        { name: 'Fable', color: '#7a6a62', has: m => !/opus|sonnet|haiku/.test(m) },
      ]
      const used = all.map(m => [m, costOf(split, m.has)]).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([m]) => m)
      if (!used.includes(all[3])) return all.slice(0, 3)
      if (used.length < 4) return used
      return [...used.slice(0, 2), { name: 'Other', color: '#dd8058', label: '#b4532c', has: m => !used[0].has(m) && !used[1].has(m) }]
    },
    rows: [['Cache write', 'write'], ['Output', 'output'], ['Cache read', 'read'], ['1h cache re-write', 'exp1h'], ['Input, search', 'input', 'search'], ['5min cache re-write', 'exp5m']],
  },
  codex: {
    title: 'Your Codex costs', step: 72,
    // The model that cost the most, and all the others together.
    models: split => {
      const [first = ''] = Object.keys(split).sort((a, b) => costOf(split, m => m === b) - costOf(split, m => m === a))
      const short = first.replace(/^gpt-[\d.]+-/, '').replace(/[^\w.-]/g, '')
      return [
        { name: short.startsWith('gpt') ? short.toUpperCase() : short.charAt(0).toUpperCase() + short.slice(1), color: '#222a5e', has: m => m === first },
        { name: 'Other', color: '#8592c4', label: '#4f5c94', has: m => m !== first },
      ]
    },
    rows: [['Cache read', 'read'], ['Input', 'input'], ['Input re-sent', 'resent'], ['Output', 'output'], ['Cache write', 'write']],
  },
}
const SHOWN = 5, INK = '#191919'

const sum = l => l.reduce((a, b) => a + b, 0)
const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
// When the prices were last checked, and when one last changed.
const moment = t => `${day(t)}, ${new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
const year = t => `${day(t)}, ${new Date(t).getFullYear()}`
function priceLine(tool) {
  const { fresh, checked, since, changed, models } = priceNews(tool)
  return `${fresh ? 'Prices checked' : 'Newer prices could not be loaded. These were checked'} ${moment(checked)} · ${changed ? `last change ${year(changed)}: ${models.length > 2 ? models.length + ' models' : models.join(', ')}, for calls from then on` : `no change since ${year(since)}`}`
}
const text = (x, y, s, at = '') => `<text x="${x}" y="${y}" ${at}>${s}</text>`
const svg = (box, w, h, label, body) => {
  const e = el('div')
  e.innerHTML = `<svg viewBox="${box}" width="${w}" height="${h}" role="img" aria-label="${label}">${body}</svg>`
  return e
}

// Where the slices and their labels go. Labels stand in one column right of the pie, so every slice must reach the right side.
// First choice: the biggest slice's label at the top, the others below. If that doesn't fit the shares, the smallest slice
// faces right with the bigger ones above and below it: that works for any shares.
const R = 165, TURN = 2 * Math.PI, THIN = .12, DEG = Math.PI / 180
const within = (angle, s) => (((angle - s.from) % TURN) + TURN) % TURN < s.to - s.from - .07
function place(slices) {
  const lay = (order, start) => { let at = start; return order.map(s => ({ ...s, from: at, to: at += TURN * s.share })) }
  const aim = (s, y) => { // the point on the slice's edge that its label line starts from
    const slot = y == null ? null : Math.acos(-y / (R - 2))
    const level = slot !== null && (s.share > .9999 || within(slot, s))
    const angle = level ? slot : (s.from + s.to) / 2
    return { ...s, level, x: (R - 2) * Math.sin(angle), edge: -(R - 2) * Math.cos(angle) }
  }
  const only = slices.find(s => s.share > .9999)
  if (only) return lay([only], 0).map(s => { const a = aim(s, -153); return { ...a, y: a.edge } })
  const [big, mid, small] = slices
  const height = s => s.share < THIN ? 108 : 76
  let floor = -Infinity
  const first = lay([mid, small, big].filter(s => s?.share), Math.max(31, Math.floor(124 - 360 * (1 - big.share))) * DEG).map(s => {
    const a = aim(s, s === big || s.name === big.name ? -153 : s.name === mid?.name && slices.length > 2 ? -33 : null)
    if (s.name === big.name) return { ...a, y: a.edge }
    const y = Math.max(a.level ? -33 : a.edge, floor)
    floor = y + height(s)
    return { ...a, y }
  })
  const down = [...first].sort((a, b) => a.y - b.y)
  const fits = down.every((s, i) => s.x > 20 && s.y > -R && s.y + height(s) - 30 <= R + 16 && (!i || s.y >= down[i - 1].y + height(down[i - 1])))
  if (fits) return first

  const [top, next, least] = slices.filter(s => s.share).sort((a, b) => b.share - a.share)
  const facing = least ?? next, order = least ? [least, next, top] : [next, top]
  return lay(order, Math.max(35 * DEG, Math.PI / 2 - Math.PI * facing.share)).map(s => {
    if (s.name === facing.name) { const a = aim(s, null); return { ...a, y: -34 } }
    const y = s.name === top.name ? -153 : 84, a = aim(s, y)
    if (a.level) return { ...a, y }
    const angle = s.name === top.name ? s.to - .12 : s.from + .12
    return { ...a, x: (R - 2) * Math.sin(angle), edge: -(R - 2) * Math.cos(angle), y }
  })
}

const costOf = (split, has) => sum(Object.entries(split).filter(([k]) => has(k)).map(([, kinds]) => sum(Object.values(kinds))))
const byModel = (tool, split) => tool.slices.map(m => ({ ...m, v: costOf(split, m.has) }))

function modelPie(tool, split) {
  const models = byModel(tool, split), t = sum(models.map(m => m.v)), X = R + 46
  const placed = place(models.map(m => ({ ...m, share: m.v / t })))
  const at = (a, r) => [r * Math.sin(a), -r * Math.cos(a)]
  const biggest = Math.max(...placed.map(s => s.v))
  let pie = '', over = '', labels = ''
  for (const s of placed) {
    const full = s.share > .9999, thin = s.share < THIN, middle = (s.from + s.to) / 2, p = pct(s.v, t)
    pie += full ? `<circle r="${R}" fill="${s.color}"/>`
      : `<path d="M0 0 L${at(s.from, R)} A${R} ${R} 0 ${s.to - s.from > Math.PI ? 1 : 0} 1 ${at(s.to, R)} Z" fill="${s.color}" stroke="${thin && models.length < 3 ? s.color : '#fff'}" stroke-width="3"/>`
    // A sliver would vanish between its neighbours' white edges.
    if (thin && models.length < 3) over += `<path d="M0 0 L${at(middle, R)}" stroke="${s.color}" stroke-width="4"/>`
    labels += `<path d="M${s.x} ${s.edge} ${s.y === s.edge ? '' : `L${X - 44} ${s.y}`} H${X - 14}" fill="none" stroke="#8c8c8c" stroke-width="1.5"/><circle cx="${s.x}" cy="${s.edge}" r="3.5" fill="#8c8c8c"/>`
      + text(X, s.y + 8, s.name, `font-weight="${s.v === biggest ? 700 : 500}" fill="${s.label ?? s.color}"`) + text(X, s.y + 40, usd(s.v))
    const [x, y] = full ? [0, 0] : at(middle, R * .56)
    labels += thin ? text(X, s.y + 72, p) : text(x, y + 8, p, 'text-anchor="middle" fill="#fff"')
  }
  const h = 2 * R + 32
  return el('div', 'model', el('h3', '', 'Model'), svg(`${-R - 2} ${-R - 16} 536 ${h}`, 536, h, models.map(m => `${m.name} ${usd(m.v)}`).join(', '), pie + over + labels))
}

function costBars(tool, split, words) {
  const rows = tool.rows.map(([name, ...kinds]) => [name, sum(Object.values(split).flatMap(m => kinds.map(k => m[k] ?? 0)))]).sort((a, b) => b[1] - a[1])
  const t = sum(rows.map(r => r[1])), max = rows[0][1] || 1, LEFT = 240, W = 536, H = (rows.length - 1) * tool.step + 60
  const body = rows.map(([name, v], i) => {
    const y = i * tool.step, w = 170 * v / max, p = pct(v, t), on = w >= 85
    return text(0, y + 36, name, i ? '' : 'font-weight="700"') + `<rect x="${LEFT}" y="${y + 10}" width="${w}" height="38" fill="#4a4a4a"/>`
      + (on ? text(LEFT + w / 2, y + 37, p, 'text-anchor="middle" fill="#fff"') : '')
      + text(LEFT + w + 10, y + 36, on ? usd(v) : `${usd(v)}<tspan dx="8" fill="#777">/</tspan><tspan dx="8">${p}</tspan>`)
  }).join('') + `<path d="M${LEFT - .5} 0 V${H}" stroke="${INK}"/>`
  return el('div', 'cache', ...(words ? titled('Cache and output', words, 'h3') : [el('h3', '', 'Cache and output')]), svg(`0 0 ${W} ${H}`, W, H, rows.map(([name, v]) => `${name} ${usd(v)}`).join(', '), body))
}
// The levels of both tools, highest first. A level that isn't here yet is shown under its own name, after these.
const LEVELS = { persistent: 'Persistent', ultra: 'Ultra', max: 'Max', xhigh: 'Extra high', high: 'High', medium: 'Medium', low: 'Low', minimal: 'Minimal', none: 'None' }
const EFFORT = [
  ['Thinking effort', 'How much the model is asked to think before it answers. Each call is counted at the level written in its trace.'],
  ['Amount', 'The whole cost of the calls at that level, not only their thinking.'],
]
function effortBars(tool, effort) {
  const known = Object.keys(LEVELS), others = Object.keys(effort).filter(k => k && !known.includes(k))
  const rows = [...known, ...others, ''].filter(k => effort[k]).map(k => {
    const models = byModel(tool, effort[k])
    return { name: LEVELS[k] ?? (k.replace(/[^\w.-]/g, '').slice(0, 11) || 'Not recorded'), models, v: sum(models.map(m => m.v)) }
  }).filter(r => r.v)
  const t = sum(rows.map(r => r.v)), max = Math.max(...rows.map(r => r.v)), LEFT = 162, W = 1072, H = rows.length * 60
  const body = rows.map((r, i) => {
    const y = i * 60
    let x = LEFT, bar = ''
    for (const m of r.models) {
      const w = 660 * m.v / max
      bar += `<rect x="${x}" y="${y + 10}" width="${w}" height="38" fill="${m.color}"><title>${m.name}, ${r.name}: ${usd(m.v)}</title></rect>`
      if (w > 110) bar += text(x + w / 2, y + 37, m.name, 'text-anchor="middle" fill="#fff" pointer-events="none"')
      x += w
    }
    return text(0, y + 36, r.name, r.v === max ? 'font-weight="700"' : '') + bar + text(x + 10, y + 36, `${usd(r.v)}<tspan dx="8" fill="#777">/</tspan><tspan dx="8">${pct(r.v, t)}</tspan>`)
  }).join('') + `<path d="M${LEFT - .5} 0 V${H}" stroke="${INK}"/>`
  return el('div', 'effort', ...titled('Thinking effort', effort[''] ? [...EFFORT, ['Not recorded', 'Calls whose trace names no level.']] : EFFORT, 'h3'), svg(`0 0 ${W} ${H}`, W, H, rows.map(r => `${r.name} ${usd(r.v)}`).join(', '), body))
}
const charts = (tool, split, words) => el('div', 'pies', modelPie(tool, split), costBars(tool, split, words))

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
