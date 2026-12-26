// Biggest costs, Longest runs and Trend.
import { share } from './costs.mjs'
import { buckets, cut, edges, rank, total } from './totals.mjs'
import { arrow, clock, count, date, dur, esc, items, link, marked, meter, midnight, money, monday, now, panel, period, ribbon, right, rule, small, spread, stat, state, when } from './lens.mjs'

const COST_NOTE = 'Usage at API list prices · Your subscription bill and limits are separate.'
const TIME_NOTE = 'Runtime adds up across prompts. Overlapping runs can count more than once.'
const row = (cells,cls = 'row',tag = 'div',extra = '') => `<${tag} class="${cls}"${extra}>`+cells.map(x => '<div>'+x+'</div>').join('')+`</${tag}>`
const runtime = item => { const t = total([item]); return t.combined ? (t.combined > t.recorded+1 ? '≈' : '')+dur(t.combined) : '—' }
const name = item => item.kind === 'prompt' ? item.prompt : 'Work outside a conversation'+(item.prompt ? ' · first text: '+item.prompt : '')
const project = item => esc(item.project ?? 'Unknown project')
export const open = item => link({ trace: item.key, pane: state.get('tab') === 'time' ? 'time' : 'overview' })
const percent = (n,all) => all ? (100*n/all).toFixed(1).replace(/\.0$/,'')+'%' : '0%'

// At most 60 bars: a longer list shows the largest of each group of neighbours.
function spark(values) {
  const size = Math.ceil(values.length/60) || 1, bars = []
  for (let i = 0; i < values.length; i += size) bars.push(Math.max(...values.slice(i,i+size)))
  const most = Math.max(...bars) || 1
  return '<div class="spark">'+bars.map(x => '<i style="height:'+100*x/most+'%"></i>').join('')+'</div>'
}

function runWindow(item,most) {
  if (!item.runs.length) return small('No recorded duration')
  const from = item.runs[0].from, to = Math.max(...item.runs.map(r => r.to)), recorded = total([item]).combined
  return meter(recorded/most)+small((midnight(from) === midnight(now) ? clock(from) : when(from))+' – '+clock(to)+(to-from > recorded*1.1+6e4 ? ' · '+dur(to-from)+' span' : ''))
}

function promptRow(item,n,time,all,most) {
  const t = total([item]), largest = Math.max(0,...item.calls.map(c => c.dollars ?? 0))
  const detail = time ? runWindow(item,most) : spark(item.calls.map(c => c.dollars ?? 0))+small(count(item.calls.length,'call')+(t.dollars ? ' · Largest '+share(largest,t.dollars) : ''))
  const cost = t.calls && t.calls === t.unpriced ? undefined : t.dollars
  return row([n,'<h3 class="clip">'+esc(name(item).slice(0,300))+'</h3><small class="clip">'+project(item)+'</small>',detail,
    right(time ? money(cost) : runtime(item)),
    right('<span class="value">'+(time ? runtime(item) : money(cost))+'</span>'+(time ? '' : small(share(t.dollars,all)))),arrow],
    'row','a',` data-open="prompt" href="${open(item)}"`)
}

// The same usage by conversation, project or model. A model answers calls, so only its calls and dollars are known.
const GROUPS = { conversation: 'Conversations', project: 'Projects', model: 'Models' }
const NONE = 'Unknown'
function grouped(list,by) {
  const groups = new Map(), put = (key,item) => { key ??= NONE; groups.has(key) ? groups.get(key).push(item) : groups.set(key,[item]) }
  for (const item of list) {
    if (by !== 'model') { put(item[by === 'project' ? 'project' : 'session'],item); continue }
    const models = new Map()
    for (const call of item.calls) models.set(call.model,[...models.get(call.model) ?? [],call])
    for (const [model,calls] of models) put(model,{ ...item, calls, runs: [], estimate: [] })
  }
  return groups
}
function groupName(key,by) {
  if (by !== 'conversation') return key
  const first = items.filter(i => i.session === key).sort((a,b) => (a.kind !== 'prompt')-(b.kind !== 'prompt') || a.start-b.start)[0]
  return first ? name(first) : key
}
const byRow = (by,time) => '<div class="switch">'+[[undefined,'Prompts'],...Object.entries(GROUPS)].filter(([key]) => !(time && key === 'model'))
  .map(([key,label]) => `<a class="${key === by ? 'on' : ''}" href="${link({ by: key, in: undefined, all: undefined })}">${label}</a>`).join('')+'</div>'

function groupList(inside,by,time,all) {
  const field = time ? 'combined' : 'dollars', fmt = time ? dur : money
  const rows = [...grouped(inside,by)].map(([key,list]) => ({ key, list, sum: total(list) })).sort((a,b) => b.sum[field]-a.sum[field])
  const top = rows.slice(0,3), part = top.reduce((a,g) => a+g.sum[field],0), word = by
  const everything = state.has('all'), shown = everything ? rows : rows.slice(0,8), most = rows[0].sum[field] || 1
  const head = row(['#',GROUPS[by].slice(0,-1),'Share',right('Prompts'),right(time ? 'Runtime ↓' : 'Cost ↓'),''],'row head')
  const list = shown.map(({ key, list, sum },i) => {
    const sub = by === 'conversation' ? project(list[0])+' · '+esc(list[0].provider)+' · '+date(Math.min(...list.flatMap(x => x.calls.map(c => c.time)),list[0].start)) : [...new Set(list.map(x => x.provider))].map(esc).join(' · ')
    const value = !time && sum.calls && sum.calls === sum.unpriced ? undefined : sum[field]
    return row([i+1,'<h3 class="clip">'+esc(groupName(key,by).slice(0,300))+'</h3><small class="clip">'+sub+'</small>',meter(sum[field]/most)+small(count(sum.calls,'call')),
      right(sum.prompts.toLocaleString('en-US')),right('<span class="value">'+(time && sum.combined > sum.recorded+1 ? '≈' : '')+fmt(value)+'</span>'+small(share(sum[field],all))),arrow],'row','a',` data-open="group" href="${link({ in: key, all: undefined })}"`)
  }).join('')
  return { message: !part ? '' : rule+'<h2>'+count(top.length,word)+' accounted for <span class="accent">'+percent(part,all)+'</span> of '+(time ? 'combined runtime' : 'usage')+'.</h2>'+ribbon(top.map(g => g.sum[field]),Math.max(0,all-part)),
    table: panel(head+list,'table')+(rows.length > 8 ? panel(spread('<h3>'+(everything ? 'All ' : 'Other ')+count(everything ? rows.length : rows.length-8,word)+'</h3>',`<a class="btn" href="${link({ all: everything ? undefined : 1 })}">${everything ? 'Show fewer　⌃' : 'Show all　⌄'}</a>`)) : '') }
}

export function biggest() {
  const time = state.get('tab') === 'time', p = period()
  const by = GROUPS[state.get('by')] && !(time && state.get('by') === 'model') ? state.get('by') : undefined, only = by && state.get('in')
  let inside = cut(items,p)
  if (only) inside = grouped(inside,by).get(only) ?? []
  const sum = total(inside), chip = !only ? '' : `<div class="chip"><b class="clip">${GROUPS[by].slice(0,-1)}: ${esc(groupName(only,by).slice(0,300))}</b><a href="${link({ in: undefined, all: undefined })}">All ${GROUPS[by].toLowerCase()}　×</a></div>`
  if (!inside.length) return chip+'<p class="empty">No usage in this period.</p>'
  const field = time ? 'combined' : 'dollars'
  const typed = inside.filter(i => i.kind === 'prompt'), outside = rank(inside.filter(i => i.kind !== 'prompt'),field)
  const ranked = rank(time ? typed.filter(i => i.runs.length) : typed,field)
  const shown = ranked.slice(0,time ? 9 : 8), values = shown.map(i => total([i])[field])
  const all = time ? sum.combined : sum.dollars, part = values.reduce((a,b) => a+b,0), rest = Math.max(0,all-part)
  const fmt = time ? dur : money, approx = sum.combined > sum.recorded+1 ? '≈' : ''
  const prompts = marked('period.prompts',sum.prompts,sum.prompts.toLocaleString('en-US'))
  const figure = time ? approx+marked('period.combined',sum.combined,dur(sum.combined)) : marked('period.dollars',sum.dollars,money(sum.dollars))
  const other = time
    ? stat(marked('period.dollars',sum.dollars,money(sum.dollars)),'At API list prices')
    : stat(approx+marked('period.combined',sum.combined,dur(sum.combined)),'Combined runtime')
  const hero = spread('<div class="figure">'+figure+'</div>'+small(time ? 'Combined runtime' : 'Usage at API list prices'),
    '<div class="summary">'+stat(prompts,sum.prompts === 1 ? 'Prompt' : 'Prompts')+other+'</div>')
  const groups = by && !only ? groupList(inside,by,time,all) : undefined
  const message = groups ? groups.message : !shown.length || !part ? '' : rule+'<h2>'+count(shown.length,'prompt')+' accounted for <span class="accent">'+percent(part,all)+'</span> of '+(time ? 'combined runtime' : 'usage')+'.</h2>'+
    ribbon(values,rest)+spread('<b>'+fmt(part)+'</b> · '+count(shown.length,time ? 'longest run' : 'costliest prompt'),fmt(rest)+' · Everything else')
  const missing = typed.filter(i => !i.runs.length).length
  const top = panel(hero+message+'<div class="foot">'+small(time ? TIME_NOTE+(approx ? ' ≈ includes estimates.' : '') : 'Your subscription bill and usage limits are separate.　<a href="/how-it-works">How costs are calculated ↗</a>')+'</div>')
  const most = values[0] || 1, everything = state.has('all')
  const head = row(['#','Prompt',time ? 'Run window' : 'Cost by AI call',right(time ? 'List price' : 'Runtime'),right(time ? 'Runtime ↓' : 'Cost ↓'),''],'row head')
  const list = (everything ? ranked : shown).map((item,i) => promptRow(item,i+1,time,all,most)).join('')
  const groupRows = (everything ? outside : outside.slice(0,3)).map((item,i) => promptRow(item,i+1,time,all,most)).join('')
  const group = !outside.length ? '' : '<div class="row group">Not part of a conversation · '+fmt(total(outside)[time ? 'combined' : 'dollars'])+(time ? ' combined' : '')+'</div>'+groupRows
  const hidden = ranked.length-shown.length, more = hidden+Math.max(0,outside.length-3)
  const bottom = !more && !(time && missing) ? '' : panel(spread('<h3>'+(hidden ? (everything ? 'All' : 'Other')+' '+count(everything ? ranked.length : hidden,'prompt') : 'All rows')+'</h3>'+(time && missing ? small(count(missing,'prompt')+' without a recorded duration: —') : ''),
    more ? `<a class="btn" href="${link({ all: everything ? undefined : 1 })}">${everything ? 'Show fewer　⌃' : 'Show all　⌄'}</a>` : ''))
  const heading = spread('<h2>'+(time ? 'Longest runs' : groups ? 'Costliest '+GROUPS[by].toLowerCase() : 'Costliest prompts')+'</h2>',byRow(by,time),'title')
  if (groups) return top+heading+groups.table
  return chip+top+heading+panel(head+list+group,'table')+bottom
}

// The shortest run of neighbouring bars with at least half of the total.
function highlight(values) {
  const all = values.reduce((a,b) => a+b,0)
  if (!all) return []
  for (let n = 1; n <= values.length; n++) {
    let best = -1, sum = 0
    for (let i = 0; i+n <= values.length; i++) {
      const s = values.slice(i,i+n).reduce((a,b) => a+b,0)
      if (s > sum) { sum = s; best = i }
    }
    if (sum >= all/2) return Array.from({ length: n },(_,i) => best+i)
  }
  return []
}

// Round steps for the value axis.
function axis(max,time) {
  const steps = time ? [1e3,5e3,15e3,3e4,6e4,3e5,6e5,18e5,36e5,72e5,18e6,36e6,72e6,18e7,36e7] : []
  if (!time) for (let p = .001; p < 1e7; p *= 10) steps.push(p,2*p,5*p)
  const step = steps.find(s => max/s <= 4) ?? max/4
  return Array.from({ length: 5 },(_,i) => i*step).filter(v => v <= max*1.1)
}

function plot(values,ticks,fmt,time,selected,previous,hrefs) {
  const max = Math.max(...values,...previous) || 1, w = 1015/values.length, h = x => x*215/max
  const gap = Math.min(previous.length ? 18 : 16,w*.11), every = Math.ceil(values.length/10)
  const short = v => !v ? (time ? '0' : '$0') : !time && Number.isInteger(v) ? '$'+v.toLocaleString('en-US') : fmt(v)
  return '<svg viewBox="0 0 1094 308">'+axis(max,time).map(v => `<path d="M76 ${262-h(v)}H1090" stroke="#e5e5e2"/><text x="68" y="${268-h(v)}" text-anchor="end">${short(v)}</text>`).join('')+
    values.map((v,i) => {
      const x = 76+w*i, act = selected.includes(i), width = w-2*gap, shift = previous.length ? width*.5+2 : 0
      const label = v && (v === max || previous.length)
      return (previous[i] ? `<rect x="${x+gap}" y="${262-h(previous[i])}" width="${width-shift}" height="${h(previous[i])}" fill="#cececa"/>` : '')+
        `<a href="${hrefs[i]}"><rect x="${x}" y="47" width="${w}" height="215" fill="transparent"/><rect x="${x+gap+shift}" y="${262-h(v)}" width="${width-shift}" height="${h(v)}" fill="${act ? 'var(--c)' : previous.length ? '#e79b91' : '#cececa'}"/></a>`+
        (label ? `<text class="${act ? 'peak' : 'ink'}" x="${Math.min(1050,x+w/2+shift/2)}" y="${250-h(v)}" text-anchor="middle">${fmt(v)}</text>` : '')+
        (i%every ? '' : `<text x="${x+w/2}" y="290" text-anchor="middle">${ticks[i]}</text>`)
    }).join('')+'</svg>'
}

const UNITS = [['hours','Hours'],['day','Day'],['week','Week'],['month','Month']]
export function trend() {
  const time = state.get('tab') === 'time', p = period(), inside = cut(items,p), sum = total(inside)
  const field = time ? 'combined' : 'dollars', fmt = time ? dur : money, value = t => t[field]
  const length = p.to-p.from, step = length <= 6*36e5 ? '10min' : length <= 2*864e5 ? 'hour' : length <= 100*864e5 ? 'day' : 'month'
  const unit = state.get('unit') ?? { '10min': 'hours', hour: 'day', day: length <= 8*864e5 ? 'week' : 'month', month: 'month' }[step]
  const all = edges(p.from,p.to,step), bars = buckets(inside,all), values = bars.map(value)
  const selected = highlight(values), part = selected.reduce((a,i) => a+values[i],0)
  const tick = t => step === '10min' || step === 'hour' ? clock(t) : step === 'day' ? date(t) : new Date(t).toLocaleString('en-GB',{ month: 'short', year: '2-digit' })
  const bounds = i => [Math.round(Math.max(p.from,all[i])),Math.round(Math.min(p.to,all[i+1]))]
  const hrefs = values.map((_,i) => link({ view: 'biggest', period: bounds(i).join('-'), unit: undefined }))

  // Hours opens the busiest three hours of the last 24.
  const busiest = () => {
    const day = edges(now-864e5,now,'hour'), v = buckets(cut(items,{ from: now-864e5, to: now }),day).map(value)
    let best = 0, most = -1
    for (let i = 0; i+3 <= v.length; i++) { const s = v[i]+v[i+1]+v[i+2]; if (s > most) { most = s; best = i } }
    return day[best]+'-'+Math.min(now,day[best+3])
  }
  const units = '<div class="switch">'+UNITS.map(([key,label]) => `<a class="${key === unit ? 'on' : ''}" href="${link({ unit: key, period: key === 'hours' ? busiest() : key === 'day' ? '24h' : key })}">${label}</a>`).join('')+'</div>'

  // This week is also compared with the same full weekdays of the week before.
  const week = unit === 'week' && p.name === 'week' && step === 'day'
  let previous = [], compared
  if (week) {
    const before = edges(monday(midnight(p.from,-7)),p.from,'day'), old = buckets(cut(items,{ from: before[0], to: p.from }),before).map(value)
    const days = Math.min(5,Math.round((midnight(now)-p.from)/864e5))
    const a = values.slice(0,days).reduce((x,y) => x+y,0), b = old.slice(0,days).reduce((x,y) => x+y,0)
    previous = old.slice(0,values.length)
    if (days && a && b) compared = { a, b, days }
  }

  const figure = time ? (sum.combined > sum.recorded+1 ? '≈' : '')+marked('period.combined',sum.combined,dur(sum.combined)) : marked('period.dollars',sum.dollars,money(sum.dollars))
  const metric = spread('<div class="figure">'+figure+'</div>'+small(time ? 'Combined runtime' : 'Usage at API list prices · '+marked('period.prompts',sum.prompts,sum.prompts.toLocaleString('en-US'))+' prompt'+(sum.prompts === 1 ? '' : 's')),units)
  const size = { '10min': '10 minutes', hour: 'hour', day: 'day', month: 'month' }[step]
  const amount = step === '10min' ? selected.length*10+' minutes' : count(selected.length,size)
  const headline = compared
    ? (compared.days === 1 ? 'Monday' : 'Monday to '+['','','Tuesday','Wednesday','Thursday','Friday'][compared.days])+' '+(time ? 'runtime' : 'usage')+' was '+(compared.a/compared.b).toFixed(1)+'× last week’s.'
    : selected.length ? share(part,value(sum))+' of '+(time ? 'runtime' : 'usage')+' fell within '+amount+'.' : 'Nothing to chart in this period.'
  const desc = compared ? fmt(compared.a)+' vs '+fmt(compared.b) : selected.length ? tick(all[selected[0]])+' – '+tick(step === 'day' || step === 'month' ? all[selected.at(-1)] : all[selected.at(-1)+1])+'　·　'+fmt(part) : ''
  const legend = '<div class="legend"><i class="dot"></i>'+(week ? 'This week' : 'Highlighted period')+'<i class="dot grey"></i>'+(week ? 'Previous week' : 'Other')+'</div>'
  const highlighted = week ? `<a class="btn" href="${link({ view: 'compare', unit: 'weeks' })}">Compare more weeks　→</a>` : selected.length ? `<a class="btn" href="${link({ view: 'biggest', period: bounds(selected[0])[0]+'-'+bounds(selected.at(-1))[1], unit: undefined })}">View highlighted prompts　→</a>` : ''
  const chart = panel(metric+rule+spread('<h2>'+headline+'</h2>'+small(desc),legend)+
    plot(values,all.slice(0,-1).map(t => step === 'day' && week ? new Date(t).toLocaleString('en-GB',{ weekday: 'short', day: 'numeric' })+(new Date(t).getDay()%6 ? '' : ' *') : tick(t)),fmt,time,week ? values.map((_,i) => i) : selected,previous,hrefs)+
    spread(small(esc(when(p.from)+' – '+when(p.to))+(week ? '<br>* Excluded from the comparison' : '')),highlighted))

  const typed = inside.filter(i => i.kind === 'prompt')
  const ranked = rank(time ? typed.filter(i => i.runs.length) : typed,time ? 'combined' : 'dollars').slice(0,4)
  const most = ranked.length ? total([ranked[0]])[time ? 'combined' : 'dollars'] : 0
  const promptItem = item => { const v = total([item])[time ? 'combined' : 'dollars']; return row(['<div class="clip">'+esc(item.prompt.slice(0,300))+'</div>',meter(v/most),right(time ? runtime(item) : fmt(v))],'item','a',` data-open="prompt" href="${open(item)}"`) }
  const list = panel('<h3>'+(time ? 'Longest runs · Full selection' : 'Costliest prompts · Full selection')+'</h3>'+(ranked.length ? ranked.map(promptItem).join('') : small('No typed prompts in this period.')))
  const kinds = ['Cache reads','Cache writes','New input','Output'].map((label,i) => [label,sum.parts[i]]).sort((a,b) => b[1]-a[1])
  const bottom = time ? list : '<div class="duo">'+list+panel('<h3>Token costs · Full selection</h3>'+kinds.map(([k,v]) => row([k,meter(v/(sum.dollars || 1)),right(money(v))],'item')).join(''))+'</div>'
  return chart+bottom+'<div class="foot">'+small(time ? TIME_NOTE : COST_NOTE)+'</div>'
}
