// Compare: complete periods of one unit, matched by how many prompts were typed in them.
import { buckets, cut, edges, total } from './totals.mjs'
import { arrow, count, date, dur, esc, items, link, marked, meter, midnight, modal, money, now, panel, period, rule, small, spread, state, title } from './lens.mjs'

const UNITS = { hours: ['hour','hour','Hours'], days: ['day','day','Days'], weeks: ['week','workweek','Weeks'], months: ['month','month','Months'] }
const KIND = ['Cache reads','Cache writes','New input','Output']
const TIMED = .9

const setting = () => {
  const unit = UNITS[state.get('unit')] ? state.get('unit') : 'days', time = state.get('tab') === 'time'
  const [step,word,label] = UNITS[unit]
  return { unit, step, word, label, time, fmt: time ? long : money, field: time ? 'recorded' : 'dollars' }
}
// Durations to the second: small differences must show.
function long(ms) {
  const s = Math.round(ms/1000), h = Math.floor(s/3600), m = Math.floor(s/60)%60, two = n => String(n).padStart(2,'0')
  return h ? h.toLocaleString('en-US')+'h '+two(m)+'m '+two(s%60)+'s' : m ? m+'m '+two(s%60)+'s' : s+'s'
}
const signed = (n,fmt) => (!n ? '±' : n > 0 ? '+' : '−')+fmt(Math.abs(n))
const name = (p,unit) => unit === 'hours' ? date(p.from)+' '+new Date(p.from).toLocaleTimeString('en-GB',{ hour: '2-digit', minute: '2-digit' })
  : unit === 'weeks' ? date(p.from)+' – '+date(p.to-1) : unit === 'months' ? new Date(p.from).toLocaleDateString('en-GB',{ month: 'short', year: 'numeric' }) : new Date(p.from).toLocaleDateString('en-GB',{ weekday: 'short', day: 'numeric', month: 'short' })

// When each item first and last did something, so a period only looks at what can be in it.
const extents = new WeakMap()
function extent(item) {
  if (!extents.has(item)) {
    let a = Infinity, b = -Infinity
    for (const c of item.calls) { a = Math.min(a,c.time); b = Math.max(b,c.time) }
    for (const s of [...item.runs,...item.estimate]) { a = Math.min(a,s.from); b = Math.max(b,s.to) }
    extents.set(item,[a,b])
  }
  return extents.get(item)
}
const inWindow = (list,from,to) => cut(list.filter(i => { const [a,b] = extent(i); return a < to && b >= from }),{ from, to })

// A week is its workdays, Monday to Friday.
function span(start,next,unit) {
  if (unit !== 'weeks') return { from: start, to: next }
  return { from: start, to: midnight(start,5) }
}
// Only periods that lie wholly inside the chosen dates and have ended.
function periods(s,typedOnly) {
  const p = period(), end = Math.min(p.to,now), all = edges(p.from,end,s.step), found = []
  const source = typedOnly ? items.filter(i => i.kind === 'prompt') : items
  for (let i = 0; i+1 < all.length; i++) {
    const { from, to } = span(all[i],all[i+1],s.unit)
    if (from < p.from || to > end) continue
    const inside = inWindow(source,from,to), sum = total(inside)
    const days = s.unit === 'weeks' ? buckets(inside,edges(from,to,'day')).filter(b => b.calls || b.combined).length : 0
    found.push({ from, to, inside, sum, days, timed: inside.filter(x => x.kind === 'prompt' && x.runs.length).length })
  }
  return found
}

function filters(list) {
  const counts = list.filter(p => p.sum.prompts).map(p => p.sum.prompts).sort((a,b) => a-b), n = counts.length
  const median = n ? (counts[Math.floor((n-1)/2)]+counts[Math.floor(n/2)])/2 : 0
  const number = (key,fallback) => { const v = Number(state.get(key) ?? NaN); return Number.isFinite(v) && v >= 0 ? v : fallback }
  return { gap: number('gap',20), least: number('least',Math.max(1,Math.ceil(median/2))) }
}
const gapOf = (a,b) => 1-Math.min(a.sum.prompts,b.sum.prompts)/Math.max(a.sum.prompts,b.sum.prompts)
const timedShare = p => p.sum.prompts ? p.timed/p.sum.prompts : 0

function match(s,list,f) {
  const active = list.filter(p => p.sum.prompts), big = active.filter(p => p.sum.prompts >= f.least), pairs = []
  let closest
  for (let i = 0; i < big.length; i++) for (let j = i+1; j < big.length; j++) {
    const a = big[i], b = big[j], gap = gapOf(a,b)
    if (s.unit === 'weeks' && Math.abs(a.days-b.days) > 1) continue
    if (s.time && (timedShare(a) < TIMED || timedShare(b) < TIMED)) continue
    if (!closest || gap < closest.gap) closest = { a, b, gap }
    if (gap <= f.gap/100+1e-9) pairs.push({ a, b, diff: b.sum[s.field]-a.sum[s.field] })
  }
  pairs.sort((x,y) => Math.abs(y.diff)-Math.abs(x.diff) || y.b.from-x.b.from)
  return { active, big, pairs, closest }
}

const id = pair => pair.a.from+'-'+pair.b.from
const bar = (x,most,text,quiet) => `<div class="vbar"><i class="${quiet ? 'quiet' : ''}" style="width:${most ? Math.max(.5,100*x/most) : 0}%"></i><b>${text}</b></div>`
const table = (cls,rows) => '<div class="data '+cls+'">'+rows.map((r,i) => '<div class="tr'+(i ? '' : ' th')+'">'+r.map(x => '<div>'+x+'</div>').join('')+'</div>').join('')+'</div>'
const pairRows = (s,pairs) => '<div class="data pairs"><div class="tr th"><div>'+s.label+'</div><div>Prompts</div><div>'+(s.time ? 'Recorded runtime' : 'List price')+'</div><div>Difference</div><div></div></div>'+
  pairs.map(p => `<a class="tr" data-open="pair" href="${link({ open: id(p) })}"><div>${name(p.a,s.unit)}　→　${name(p.b,s.unit)}</div><div>${p.a.sum.prompts.toLocaleString('en-US')} → ${p.b.sum.prompts.toLocaleString('en-US')}</div><div>${s.fmt(p.a.sum[s.field])} → ${s.fmt(p.b.sum[s.field])}</div><div>${signed(p.diff,s.fmt)}</div>${arrow}</a>`).join('')+'</div>'

function hero(s,pairs) {
  const p = pairs[0], most = Math.max(p.a.sum[s.field],p.b.sum[s.field])
  const rows = [p.a,p.b].map((x,i) => [name(x,s.unit),x.sum.prompts.toLocaleString('en-US'),s.time ? x.timed+' of '+x.sum.prompts : x.sum.calls.toLocaleString('en-US'),bar(x.sum[s.field],most,s.fmt(x.sum[s.field]),!i)])
  const more = pairs.slice(1).filter(q => [q.a.from,q.b.from].includes(p.b.from))
  const calls = p.b.sum.calls-p.a.sum.calls, prompts = p.b.sum.prompts-p.a.sum.prompts
  const change = (n,word) => n ? Math.abs(n).toLocaleString('en-US')+' '+(n > 0 ? 'more ' : 'fewer ')+word+(Math.abs(n) === 1 ? '' : 's') : 'Same number of '+word+'s'
  const perRun = x => x.timed ? long(x.sum.recorded/x.timed) : '—'
  const note = s.time ? 'Per timed run　·　'+perRun(p.a)+' → '+perRun(p.b)+'　·　Without a duration: '+(p.a.sum.prompts-p.a.timed)+' and '+(p.b.sum.prompts-p.b.timed) : change(prompts,'typed prompt')+'　·　'+change(calls,'AI call')
  return panel(spread('<div class="eyebrow">Largest '+(s.time ? 'recorded time' : 'cost')+' difference　/　'+name(p.a,s.unit)+' → '+name(p.b,s.unit)+'</div><div class="amount">'+marked('compare.difference',p.diff,signed(p.diff,s.fmt))+'</div>',
      `<a class="btn primary" data-open="pair" href="${link({ open: id(p) })}">See breakdown　→</a>`)+
    table('hero',[[s.word[0].toUpperCase()+s.word.slice(1),'Typed prompts',s.time ? 'Timed runs' : 'AI calls',s.time ? 'Recorded runtime' : 'List price'],...rows])+
    '<div class="tail">'+small(note)+'</div>'+
    (more.length ? '<details class="tail"><summary>'+count(more.length,'more comparison')+' with '+name(p.b,s.unit)+'</summary><div class="flat panel">'+pairRows(s,more)+'</div></details>' : ''))
}

// Which condition left no pair.
function reason(s,f,m) {
  const units = s.word+'s'
  if (m.active.length < 2) return ['No two complete '+units+' to compare','Typed prompts were found in '+count(m.active.length,'complete '+s.word)+' of this period.']
  if (m.big.length < 2) return ['Fewer than two '+units+' have '+f.least.toLocaleString('en-US')+'+ prompts',m.big.length+' of '+m.active.length+' active '+units+' reach that count.']
  if (!m.closest) return ['No '+units+' pass the other filters',(s.time ? 'Both sides need a recorded duration for at least 90% of runs.' : '')+(s.unit === 'weeks' ? ' Active days may differ by one at most.' : '')]
  const { a, b, gap } = m.closest, [low,high] = [a.sum.prompts,b.sum.prompts].sort((x,y) => x-y)
  return ['No '+units+' match at '+f.gap+'%','The closest prompt counts were '+low.toLocaleString('en-US')+' and '+high.toLocaleString('en-US')+', a '+Math.ceil(100*gap)+'% gap.']
}

// Every period in date order: a table of workweeks, or a chart.
function chronological(s,list,choose) {
  const value = p => p.sum[s.time && !choose ? 'combined' : s.field], fmt = s.time && !choose ? dur : s.fmt
  const to = p => link({ view: 'biggest', period: p.from+'-'+p.to, unit: undefined, mode: undefined })
  const sel = state.get('sel')
  const action = p => !choose ? `<a class="arrow" aria-label="View these prompts" href="${to(p)}">→</a>`
    : sel && +sel !== p.from ? `<a class="btn" data-open="pair" href="${link({ open: [+sel,p.from].sort((a,b) => a-b).join('-'), sel: undefined })}">Compare</a>`
    : `<a class="btn" href="${link({ sel: sel ? undefined : p.from })}">${sel ? 'Chosen' : 'Choose'}</a>`
  if (s.unit === 'weeks') {
    const days = list.map(p => buckets(p.inside,edges(p.from,p.to,'day')).map(b => b[s.time && !choose ? 'combined' : s.field]))
    const most = Math.max(...days.flat(),0), top = Math.max(...list.map(value),0), rgb = s.time ? '20,40,75' : '188,57,45'
    return '<div class="flat panel">'+table('weeks',[['Week','Prompts','Mon','Tue','Wed','Thu','Fri',s.time ? 'Runtime' : 'List price',''],
      ...list.map((p,i) => [name(p,s.unit),p.sum.prompts.toLocaleString('en-US'),
        ...days[i].map(v => `<div class="heat" style="background:rgba(${rgb},${(.03+.82*(most ? v/most : 0)).toFixed(3)});color:${v > most*.6 ? 'white' : 'inherit'}">${fmt(v)}</div>`),
        '<b>'+fmt(value(p))+'</b>'+meter(value(p)/(top || 1)),action(p)])])+'</div>'
  }
  if (choose) {
    const top = Math.max(...list.map(value),0)
    return '<div class="flat panel">'+table('list',[[s.label,'Prompts',s.time ? 'Recorded runtime' : 'List price',''],
      ...list.filter(p => p.sum.prompts).map(p => [name(p,s.unit),p.sum.prompts.toLocaleString('en-US'),bar(value(p),top,fmt(value(p))),action(p)])])+'</div>'
  }
  const chart = (heading,field,format,color) => {
    const values = list.map(p => p.sum[field]), most = Math.max(...values) || 1, w = 1080/values.length, every = Math.ceil(values.length/8)
    return '<h3>'+heading+'</h3><svg viewBox="0 0 1094 196">'+values.map((v,i) => {
      const x = 7+i*w, h = v*130/most
      return `<a href="${to(list[i])}"><rect x="${x}" y="30" width="${w}" height="130" fill="transparent"/><rect x="${x+w*.18}" y="${160-h}" width="${w*.64}" height="${h}" fill="${color}"/></a>`+
        (v && (values.length <= 10 || v === most) ? `<text class="ink" x="${Math.max(60,Math.min(1034,x+w/2))}" y="${150-h}" text-anchor="middle">${format(v)}</text>` : '')+
        (i%every ? '' : `<text x="${x+w/2}" y="185" text-anchor="middle">${s.unit === 'hours' ? name(list[i],s.unit) : s.unit === 'days' ? date(list[i].from) : name(list[i],s.unit)}</text>`)
    }).join('')+'<path d="M7 160H1087" stroke="#ccc"/></svg>'
  }
  return chart('At API list prices','dollars',money,'#bc392d')+chart('Combined runtime','combined',dur,'#14284b')
}

function allPeriods(s) {
  const list = periods(s,false)
  if (!list.length) return nothing(s)
  const field = s.time ? 'combined' : 'dollars', fmt = s.time ? dur : money, sum = list.reduce((a,p) => a+p.sum[field],0)
  const last = list.at(-1).sum[field], before = list.slice(0,-1), mean = before.length ? before.reduce((a,p) => a+p.sum[field],0)/before.length : 0
  const headline = s.unit === 'weeks' && last && mean
    ? 'The week of '+date(list.at(-1).from)+' had '+(last/mean).toFixed(1)+'× the '+(s.time ? 'runtime' : 'usage')+' of the '+(before.length === 1 ? 'week' : before.length+' weeks’ average')+' before.'
    : fmt(sum)+' in '+count(list.length,'complete '+s.word)+'.'
  return panel(small('Complete '+s.word+'s only, through '+date(list.at(-1).to-1)+'　·　All usage')+rule+'<h2>'+headline+'</h2>'+small(s.unit === 'weeks' ? fmt(sum)+' Monday to Friday in all' : 'Cost at API list prices and combined runtime')+
    '<div style="margin:28px 0 0">'+chronological(s,list,false)+'</div>')+'<div class="foot">'+small(s.time ? 'Runtime adds up across prompts and can include estimates. Overlapping runs can count more than once.' : 'Usage at API list prices · Your subscription bill and limits are separate.')+'</div>'
}

const nothing = s => panel('<h2>No complete '+s.word+' in this period</h2>'+small('A '+s.word+' counts once it has ended and lies wholly inside the chosen dates.')+
  `<div class="foot"><a class="btn" href="${link({ period: '30d', unit: 'days' })}">Compare days of the last 30　→</a></div>`)

function differences(s) {
  const list = periods(s,true), f = filters(list), m = match(s,list,f)
  const select = (key,value,values,text) => `<select class="btn" data-state="${key}" aria-label="${key}">`+[...new Set([...values,value])].sort((a,b) => a-b).map(v => `<option value="${v}"${v === value ? ' selected' : ''}>${text(v)}</option>`).join('')+'</select>'
  const bar1 = '<div class="spread match"><div class="flex wrap"><b>Prompt counts</b>'+select('gap',f.gap,[0,10,20,30,50],v => 'Gap ≤ '+v+'%')+select('least',f.least,[1,5,10,20,50,100],v => v.toLocaleString('en-US')+'+ prompts')+
    (s.time ? '<span class="badge">90%+ timed</span>' : '')+(s.unit === 'weeks' ? '<span class="badge">Active days ±1</span>' : '')+'</div><div><details class="how"><summary>'+small('How matching works')+'</summary><p>'+small('Two complete '+s.word+'s are compared when both have at least the chosen number of typed prompts and the smaller count is within the chosen gap of the larger. By default the number is half the median of the active ones. Weeks may differ by one active day. Time needs recorded durations for 90% of runs on each side. Similar counts say nothing about the work being alike.')+'</p></details></div></div>'
  if (!list.length) return bar1+nothing(s)
  if (!m.pairs.length) {
    const [head,text] = reason(s,f,m)
    return bar1+panel(spread('<h2>'+head+'</h2><p>'+text+'</p>'+small('Choose two '+s.word+'s below to compare them anyway, or use another unit.'),
      `<a class="btn primary" href="${link({ unit: s.unit === 'days' ? 'weeks' : 'days', sel: undefined })}">Compare ${s.unit === 'days' ? 'weeks' : 'days'}　→</a>`))+
      title('All '+s.word+'s','Complete '+s.word+'s only · Typed prompts')+chronological(s,list.filter(p => p.sum.prompts),true)
  }
  const [first,...rest] = m.pairs, used = new Set([first.a.from,first.b.from])
  // Each date once in the summary. With one other pair, that pair is shown.
  const once = rest.length === 1 ? rest : rest.filter(p => { if (used.has(p.a.from) || used.has(p.b.from)) return false; used.add(p.a.from); used.add(p.b.from); return true }).slice(0,3)
  const all = state.has('all'), shown = all ? m.pairs : once
  return bar1+hero(s,m.pairs)+(shown.length ? title(all ? 'All matching pairs' : shown.length === 1 ? 'One other matching pair' : 'Other differences','Largest absolute difference first'+(all ? '' : ' · Each date shown once'))+'<div class="flat panel">'+pairRows(s,shown)+'</div>' : '')+
    '<div class="tail">'+spread(small(s.time ? 'Recorded time can overlap. Missing time is excluded.' : 'Typed prompts only · API list prices'),
      rest.length > once.length || all ? `<a class="btn" href="${link({ all: all ? undefined : 1 })}">${all ? 'Show fewer' : 'View all '+count(m.pairs.length,'pair')}　→</a>` : '')+'</div>'
}

export function compare() {
  const s = setting(), all = state.get('mode') === 'all'
  const units = '<div class="switch">'+Object.entries(UNITS).map(([key,u]) => `<a class="${key === s.unit ? 'on' : ''}" href="${link({ unit: key, sel: undefined, all: undefined, least: undefined })}">${u[2]}</a>`).join('')+'</div>'
  const modes = '<div class="switch">'+[[undefined,'Biggest differences'],['all','All periods']].map(([v,label]) => `<a class="${(v === 'all') === all ? 'on' : ''}" href="${link({ mode: v, sel: undefined, all: undefined })}">${label}</a>`).join('')+'</div>'
  return spread('<h1>Compare '+s.word.replace('workweek','week')+'s</h1>',units,'titleRow')+spread(modes,'<span class="badge">'+(all ? 'All usage' : 'Typed prompts')+'</span>','modes')+(all ? allPeriods(s) : differences(s))
}

export function comparePair() {
  const s = setting(), [a,b] = String(state.get('open')).split('-').map(Number)
  const list = periods(s,true), x = list.find(p => p.from === a), y = list.find(p => p.from === b)
  const close = link({ open: undefined, runs: undefined })
  if (!x || !y) return modal('<h1>Comparison</h1>','These two '+s.word+'s are not in the chosen period.','',close)
  const n = v => v.toLocaleString('en-US'), dec = v => v.toFixed(2)
  const row = (label,u,v,fmt) => [label,u === undefined ? '—' : fmt(u),v === undefined ? '—' : fmt(v),'','<b>'+(u === undefined || v === undefined ? '—' : signed(v-u,fmt))+'</b>']
  const per = (p,top,bottom) => bottom ? top/bottom : undefined
  const texts = p => new Set(p.inside.map(i => i.prompt)).size
  const facts = [['',name(x,s.unit),name(y,s.unit),'','Change'],
    row('Typed prompts',x.sum.prompts,y.sum.prompts,n),row('Distinct prompt texts',texts(x),texts(y),n),row('AI calls',x.sum.calls,y.sum.calls,n),
    row('Calls per prompt',per(x,x.sum.calls,x.sum.prompts),per(y,y.sum.calls,y.sum.prompts),dec),
    ...s.time ? [row('Timed runs',x.timed,y.timed,n),row('Recorded runtime',x.sum.recorded,y.sum.recorded,long),row('Per timed run',per(x,x.sum.recorded,x.timed),per(y,y.sum.recorded,y.timed),long)]
      : [row('Average cost per call',per(x,x.sum.dollars,x.sum.calls-x.sum.unpriced),per(y,y.sum.dollars,y.sum.calls-y.sum.unpriced),money)]]
  const diff = y.sum[s.field]-x.sum[s.field]
  let parts = ''
  if (!s.time) {
    const changes = KIND.map((k,i) => [k,x.sum.parts[i],y.sum.parts[i],y.sum.parts[i]-x.sum.parts[i]]).sort((p,q) => Math.abs(q[3])-Math.abs(p[3])), most = Math.abs(changes[0][3])
    parts = title(money(Math.abs(diff))+' difference by token type','By token type')+table('parts',[['Token type',name(x,s.unit),name(y,s.unit),'Change'],
      ...changes.map(([k,u,v,d]) => [k,money(u),money(v),bar(Math.abs(d),most,signed(d,money))]),['Total',money(x.sum.dollars),money(y.sum.dollars),'<b>'+signed(diff,money)+'</b>']])
  }
  const outside = p => total(inWindow(items.filter(i => i.kind !== 'prompt'),p.from,p.to))
  const excluded = s.time ? 'Missing durations are excluded: '+(x.sum.prompts-x.timed)+' and '+(y.sum.prompts-y.timed)+' runs.' : 'Work not part of a conversation is excluded: '+money(outside(x).dollars)+' and '+money(outside(y).dollars)+'.'
  const runs = state.has('runs')
  const column = p => '<div class="panel"><h3>'+name(p,s.unit)+'</h3>'+[...p.inside].map(i => [i,total([i])]).sort((u,v) => v[1][s.field]-u[1][s.field]).slice(0,20)
    .map(([i,t]) => `<a class="item" data-open="prompt" href="${link({ trace: i.key, pane: s.time ? 'time' : 'overview' })}"><div class="clip">${esc(i.prompt.slice(0,300))}</div><div></div><div class="right">${s.time && !i.runs.length ? '—' : s.fmt(t[s.field])}</div></a>`).join('')+
    (p.inside.length > 20 ? small('20 highest of '+p.inside.length.toLocaleString('en-US')) : '')+'</div>'
  return modal(`<a href="${close}">${small('←　Biggest differences')}</a>`+'<h1>'+name(x,s.unit)+' vs '+name(y,s.unit)+'</h1>','Typed prompts　·　'+(s.time ? 'Recorded runtime' : 'API list prices'),
    '<div data-shows="pair"><div class="amount">'+signed(diff,s.fmt)+'</div>'+table('breakdown',facts)+parts+
    '<div class="tail">'+spread(small(excluded),`<a class="btn primary" href="${link({ runs: runs ? undefined : 1 })}">${runs ? 'Hide prompts' : 'Compare prompts　→'}</a>`)+'</div>'+
    (runs ? '<div class="duo sides">'+column(x)+column(y)+'</div>' : '')+'</div>',close)
}
