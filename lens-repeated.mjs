// Repeated: the same exact prompt, command or file path in at least two typed runs that started in the period.
import { cut, rank, total } from './totals.mjs'
import { arrow, byKey, clock, closed, count, date, esc, items, link, marked, meter, panel, period, rule, small, spread, stat, state } from './lens.mjs'

const usd = v => v === undefined ? 'no price' : v > 0 && v < .005 ? '&lt;1¢' : '$'+v.toLocaleString('en-US',{ minimumFractionDigits: 2, maximumFractionDigits: 2 })
const num = n => n.toLocaleString('en-US')
const time = ms => {
  if (ms === undefined) return '—'
  const t = Math.round(ms/1000)
  return t >= 3600 ? num(Math.floor(t/3600))+'h '+Math.floor(t%3600/60)+'m' : t >= 60 ? Math.floor(t/60)+'m '+String(t%60).padStart(2,'0')+'s' : ms > 0 && !t ? '<1s'.replace('<','&lt;') : t+'s'
}
const row = (cells,cls = '',open = '') => `<${open ? 'a' : 'div'} class="rr ${cls}"${open}>`+cells.map(x => '<div>'+x+'</div>').join('')+`</${open ? 'a' : 'div'}>`
const table = (type,head,rows) => panel(row([...head,''],'th')+rows,'list '+type)
const opens = (what,changes) => ` data-open="${what}" href="${link(changes)}"`
const clip = text => '<div class="clip" title="'+esc(text.slice(0,600))+'">'+esc(text.trim().split('\n')[0].slice(0,300))+'</div>'
const daysOf = runs => new Set(runs.map(i => new Date(i.start).toDateString())).size
const cost = t => t.calls && t.calls === t.unpriced ? undefined : t.dollars
const recorded = item => item.runs.length ? total([item]).recorded : undefined
const HOW = { prompts: 'Runs count as repeats when their typed text is exactly the same and at least two of them started in the chosen period.',
  tools: 'A request counts when its full text is exactly the same, in at least two typed prompt runs of the chosen period. Claude Code requests only.' }
const how = text => '<details><summary class="link">How repeats are counted</summary><p>'+text+'</p></details>'

// How many rows of a list are open.
const STEP = 6
const some = list => list.slice(0,Number(state.get('more')) || STEP)
const end = (all,what) => { const n = some(all).length; return spread(small((n ? '1–'+num(n) : '0')+' of '+num(all.length)+' '+what),n < all.length ? `<a class="btn" href="${link({ more: n+STEP*4 })}">Show more　⌄</a>` : '','end') }

// Every typed run that started in the period, with only its use inside the period.
let runs, runsFor
function started() {
  const p = period(), name = p.from+'-'+p.to+state.get('tool')
  if (runsFor !== name) { runsFor = name; runs = cut(items.filter(i => i.kind === 'prompt' && i.start >= p.from && i.start < p.to),p); lists = {} }
  return runs
}
let lists = {}
const summary = (runs,text) => ({ text, runs, days: daysOf(runs), total: total(runs), timed: runs.filter(i => i.runs.length).length })
function repeats() {
  const groups = new Map()
  for (const i of started()) if (i.prompt.trim()) groups.has(i.prompt) ? groups.get(i.prompt).push(i) : groups.set(i.prompt,[i])
  return lists.prompts ??= [...groups].filter(([,g]) => g.length > 1).map(([text,g]) => summary(g,text))
}
// Commands (Bash) or files (Read), by their full text: `argId` is one number for each different text.
function requests(name,among = started()) {
  const make = () => {
    const groups = new Map()
    for (const i of among) if (i.provider === 'Claude Code') for (const c of i.calls) for (const t of c.tools) if (t.name === name && t.argument) {
      const g = groups.get(t.argId) ?? { text: t.argument, id: t.id, times: 0, runs: new Map() }
      g.times++
      g.runs.set(i,(g.runs.get(i) ?? 0)+1)
      groups.set(t.argId,g)
    }
    return [...groups.values()].filter(g => g.runs.size > 1).map(g => ({ ...g, days: daysOf([...g.runs.keys()]), distinct: new Set([...g.runs.keys()].map(i => i.prompt)).size })).sort((a,b) => b.runs.size-a.runs.size || b.times-a.times)
  }
  return among === runs ? lists[name] ??= make() : make()
}

function ranking() {
  const timeTab = state.get('tab') === 'time', byRuns = state.get('sort') === 'runs', several = state.get('days') === '2'
  const all = repeats().filter(g => !several || g.days > 1), sum = total(all.flatMap(g => g.runs)), n = all.reduce((a,g) => a+g.runs.length,0)
  const more = all.filter(g => g.days > 1), timed = all.reduce((a,g) => a+g.timed,0)
  if (!all.length) return '<p class="empty">No prompt was repeated in this period.</p>'
  const value = g => timeTab ? g.total.recorded : g.total.dollars
  const sorted = [...all].sort((a,b) => byRuns && b.runs.length-a.runs.length || value(b)-value(a) || b.runs.length-a.runs.length), most = Math.max(...all.map(value)) || 1
  const nRuns = marked('repeated.runs',n,num(n)), prompts = marked('repeated.prompts',all.length,num(all.length))
  const figure = timeTab ? marked('repeated.recorded',sum.recorded,time(sum.recorded)) : byRuns ? nRuns : marked('repeated.dollars',sum.dollars,usd(sum.dollars))
  const hero = spread('<div class="figure">'+figure+'</div>'+small(timeTab ? 'Recorded runtime' : byRuns ? 'Runs with repeated text' : 'Usage at API list prices'),
    '<div class="summary">'+stat(prompts,'Repeated prompts')+(timeTab ? stat(num(timed)+' / '+nRuns,'Runs with recorded time') : byRuns ? stat(num(more.length),'On multiple days') : stat(nRuns,'Runs'))+'</div>')
  const note = timeTab ? 'Only recorded durations count. Overlapping runs add up.' :
    count(more.length,'prompt')+' appeared on multiple days and accounted for <b>'+usd(total(more.flatMap(g => g.runs)).dollars)+'</b> of '+usd(sum.dollars)+'.'
  const range = g => { const v = g.runs.map(i => cost(total([i]))).filter(x => x !== undefined), a = usd(Math.min(...v)), b = usd(Math.max(...v)); return v.length ? a === b ? a : a+' – '+b : 'no price' }
  const sort = (name,to,on) => `<a href="${link({ sort: to, more: undefined })}">${name}${on ? ' ↓' : ''}</a>`
  const rows = some(sorted).map(g => row(['<b>'+clip(g.text)+'</b>',byRuns ? '<b>'+num(g.runs.length)+'</b>' : num(g.runs.length),g.days,timeTab ? num(g.timed)+' / '+num(g.runs.length) : range(g),
    '<div class="measured">'+meter(value(g)/most)+'<strong>'+(timeTab ? time(g.timed ? value(g) : undefined) : usd(cost(g.total)))+'</strong></div>',arrow],'',opens('prompt',{ open: 'p:'+g.runs[0].key, more: undefined }))).join('')
  return panel(hero+spread(note,how(HOW.prompts),'fine'))+spread('<h2>Repeated prompts</h2>',small('Exact text　·　At least two runs'),'sectionTitle')+
    table('ranks',['Prompt',sort('Runs','runs',byRuns),'Days',timeTab ? 'Timed runs' : 'Cost per run',sort(timeTab ? 'Recorded time' : 'Total cost',undefined,!byRuns)],rows)+end(sorted,'prompts')+
    '<footer>'+small(timeTab ? num(all.filter(g => g.timed === g.runs.length).length)+' of '+count(all.length,'prompt')+' have recorded time for every run.' : count(started().length,'run')+' with typed text were checked.　Subscription bills and limits are separate.')+'</footer>'
}

function tools(cmd) {
  const all = requests(cmd ? 'Bash' : 'Read'), what = cmd ? 'command' : 'file', most = all[0]?.runs.size
  if (!all.length) return '<p class="empty">No '+what+' was repeated in this period.</p>'
  const rows = some(all).map(g => row(['<div class="code">'+(cmd ? clip(g.text) : '<div class="clip tail" title="'+esc(g.text)+'"><bdi>'+esc(g.text)+'</bdi></div>')+'</div>',g.days,g.distinct,num(g.times),'<div class="measured">'+meter(g.runs.size/most)+'<strong>'+num(g.runs.size)+'</strong></div>',arrow],'',opens(what,{ open: what[0]+':'+g.id, more: undefined }))).join('')
  return panel(spread('<h2>'+marked('repeated.'+what+'s',all.length,num(all.length))+' repeated '+what+(all.length === 1 ? '' : 's')+'</h2>'+small(cmd ? 'Identical command text in at least two prompt runs.' : 'The same absolute path in at least two prompt runs.'),how(HOW.tools)),'explainer')+
    spread('<h3>Across all eligible prompts</h3>',small('A run can contain several requests.'),'sectionTitle')+
    table('toolsList',[cmd ? 'Command' : 'File path','Days','Distinct prompts','Requests','Runs ↓'],rows)+end(all,what+'s')+
    '<footer>'+small('Open a row to see the prompts that contain these requests. Cost and runtime belong to each prompt run.')+'</footer>'
}

// The page under the tabs.
export function repeated() {
  const at = ['prompts','commands','files'].indexOf(state.get('list') ?? 'prompts'), several = state.get('days') === '2'
  const names = ['Prompts','Commands','Files'].map((name,i) => `<a class="${i === at ? 'on' : ''}" href="${link({ ...closed, list: name.toLowerCase(), sort: undefined, more: undefined })}">${name}</a>`).join('')
  return '<div class="rep">'+spread('<div class="switch">'+names+'</div>',at > 0 ? small('Claude Code　·　'+(at === 1 ? 'Bash requests' : 'Read requests')) : `<a class="btn" href="${link({ days: several ? undefined : 2, more: undefined })}">${several ? 'On multiple days' : 'Any number of days'}　⌄</a>`,'subnav')+
    (at === 1 ? tools(true) : at === 2 ? tools(false) : ranking())+'</div>'
}

const shut = () => link({ ...closed, more: undefined, from: undefined, only: undefined })
const pop = (shows,back,href,heading,sub,body) => `<div class="rep" data-shows="${shows}"><div class="backdrop"><div class="modal">`+
  spread(`<a class="crumb" href="${href}">←　${back}</a>`,`<a class="close" aria-label="Close" href="${shut()}">×</a>`)+heading+small(sub)+body+'</div></div></div>'
const heading = text => { const t = text.trim(); return t.length > 90 || t.includes('\n') ? '<div class="full long">'+esc(t)+'</div>' : '<h1>'+esc(t)+'</h1>' }
const run = item => ({ trace: item.key, pane: 'overview', call: undefined, from: state.get('open'), more: undefined, open: undefined })
const when = i => date(i.start)+'　'+clock(i.start)

function promptDetail(g) {
  const t = g.total, claude = g.runs.filter(i => i.provider === 'Claude Code'), other = g.runs.length-claude.length, prices = g.runs.map(i => cost(total([i]))).filter(x => x !== undefined)
  const inside = (what,name) => {
    const all = requests(name,claude)
    return '<div class="inner">'+spread('<h3>'+count(all.length,what)+'</h3>',small('Runs ↓'))+(all.slice(0,3).map(x => `<a class="pair" href="${link({ open: what[0]+':'+x.id, only: g.runs[0].key, more: undefined })}"><span class="clip">${esc(x.text.split('\n')[0])}</span>${meter(x.runs.size/claude.length)}<b>${x.runs.size} / ${claude.length}</b><span>→</span></a>`).join('') || small('None in at least two of these runs.'))+'</div>'
  }
  const ranked = rank(g.runs,state.get('tab') === 'time' ? 'recorded' : 'dollars'), timeTab = state.get('tab') === 'time'
  const rows = some(ranked).map(i => row([when(i),esc(i.provider),num(i.calls.length),timeTab ? '<b>'+time(recorded(i))+'</b>' : time(recorded(i)),timeTab ? usd(cost(total([i]))) : '<b>'+usd(cost(total([i])))+'</b>',arrow],'',opens('run',run(i)))).join('')
  return pop('prompt','Repeated prompts',link({ open: undefined, more: undefined }),heading(g.text),esc(period().label)+'　 /　 '+count(g.runs.length,'run')+' on '+count(g.days,'day')+'　 /　 '+count(t.calls,'AI call'),
    '<div class="metrics">'+stat(usd(cost(t)),'At API list prices')+stat(prices.length ? usd(Math.min(...prices))+' – '+usd(Math.max(...prices)) : 'no price','Cost per run')+stat(time(g.timed ? t.recorded : undefined),'Recorded · '+g.timed+' of '+count(g.runs.length,'run'))+'</div>'+
    spread('<h2>Repeated within these runs</h2>',small(count(claude.length,'Claude Code run')+' checked'+(other ? '　·　'+count(other,'Codex run')+' excluded' : '')))+
    '<div class="duo">'+inside('command','Bash')+inside('file','Read')+'</div>'+
    spread('<h2>All '+count(g.runs.length,'run')+'</h2>',small('Each row opens its trace'),'sectionTitle')+table('runs',['Started','Tool','AI calls',timeTab ? 'Runtime ↓' : 'Runtime',timeTab ? 'Cost' : 'Cost ↓'],rows)+end(ranked,'runs'))
}

function toolDetail(cmd,g) {
  const what = cmd ? 'command' : 'file', only = state.get('only') && byKey.get(state.get('only'))?.prompt, prompts = new Map()
  for (const i of g.runs.keys()) prompts.set(i.prompt,[...prompts.get(i.prompt) ?? [],i])
  const groups = [...prompts].filter(([text]) => !only || text === only).sort((a,b) => b[1].length-a[1].length), matching = groups.flatMap(([,list]) => list).sort((a,b) => b.start-a.start)
  const rows = some(matching).map(i => row([when(i),clip(i.prompt),num(g.runs.get(i)),time(recorded(i)),'<b>'+usd(cost(total([i])))+'</b>',arrow],'',opens('run',run(i)))).join('')
  return pop(what,'Repeated '+what+'s',link({ open: undefined, only: undefined, more: undefined }),'<div class="full long code">'+esc(g.text)+'</div>',esc(period().label)+'　 /　 Claude Code　 /　 '+(cmd ? 'Bash · Exact command text' : 'Read · Exact absolute path'),
    '<div class="metrics">'+stat(num(g.times),'Requests')+stat(num(g.runs.size),'Prompt runs')+stat(num(g.distinct),'Distinct prompts')+stat(g.days,g.days === 1 ? 'Day' : 'Days')+'</div>'+
    spread('<h2>Prompts containing this '+(cmd ? 'command' : 'file path')+'</h2>',only ? `<a class="btn only" href="${link({ only: undefined, more: undefined })}"><span class="clip">${esc(only.trim().split('\n')[0].slice(0,40))}</span>　×</a>` : small('All prompts'))+
    groups.slice(0,3).map(([text,list]) => `<a class="pair aggregate" href="${link({ only: list[0].key, more: undefined })}"><b class="clip">${esc(text.trim().split('\n')[0].slice(0,200))}</b>${meter(list.length/g.runs.size)}<b>${list.length} of ${count(g.runs.size,'run')}</b><span>→</span></a>`).join('')+
    spread('<h2>'+(only ? count(matching.length,'matching run') : 'Where it appeared')+'</h2>',small('Cost and time cover the full prompt run.'),'sectionTitle')+
    table('where',['Started ↓','Prompt','Requests','Run time','Run cost'],rows)+end(matching,'runs')+'<footer>'+small('Each arrow opens the trace.　—　No recorded duration.')+'</footer>')
}

// What `open` names. Undefined when it is not in this period: then the list shows.
export function repeatedOpen() {
  const [,kind,id] = (state.get('open') ?? '').match(/^([pcf]):(.+)$/s) ?? []
  if (kind === 'p') { const g = repeats().find(g => g.runs.some(i => i.key === id)); return g && promptDetail(g) }
  if (!kind) return
  started()
  const same = requests(kind === 'c' ? 'Bash' : 'Read').find(g => g.id === id) ?? requests(kind === 'c' ? 'Bash' : 'Read').find(g => [...g.runs.keys()].some(i => i.calls.some(c => c.tools.some(t => t.id === id && t.argument === g.text))))
  return same && toolDetail(kind === 'c',same)
}

// One run opened from here: its costs call by call, and the way back.
export function repeatedRun(item,panes) {
  const from = state.get('from'), back = from?.startsWith('p:') ? repeats().find(g => g.runs.some(i => i.key === item.key)) : undefined, t = total([item]), calls = item.calls
  const peak = calls.reduce((a,c,i) => (c.dollars ?? 0) > (calls[a].dollars ?? 0) ? i : a,0), most = calls[peak]?.dollars || 1, few = calls.length <= 14
  const bars = '<div class="costBars'+(few ? '' : ' many')+'">'+calls.map((c,i) => `<a href="${link({ pane: 'calls', call: i+1 })}"><div style="height:${Math.round(148*(c.dollars ?? 0)/most)}px" class="${i === peak ? 'emphasis' : ''}">${few ? '<b>'+usd(c.dollars)+'</b>' : ''}</div>${few ? small(i+1) : ''}</a>`).join('')+'</div>'+(few ? '' : spread(small('Call 1'),small('Call '+calls.length)))
  const kinds = t.parts.map((v,i) => [['Cache reads','Cache writes','New input','Output'][i],v]).sort((a,b) => b[1]-a[1])
  return pop('run',back ? '<span class="clip">'+esc(item.prompt.trim().split('\n')[0].slice(0,60))+'</span>　 /　 '+count(back.runs.length,'run') : 'Back to the list',link({ trace: undefined, pane: undefined, call: undefined, from: undefined, open: from }),heading(item.prompt),
    when(item)+'　 /　 '+esc(item.provider)+'　 /　 '+(item.runs.length ? time(t.recorded)+' recorded' : 'No recorded duration')+'　 /　 '+usd(cost(t))+' at API list prices',
    rule+spread(panes,small(count(calls.length,'AI call')+'　·　In order'))+(calls.length ? spread('<h2>Cost by AI call</h2>',few ? '' : small('Largest · Call '+(peak+1)+' · '+usd(calls[peak].dollars)),'sectionTitle')+bars+
    spread('<h2>Token costs for this run</h2>','<b>'+usd(cost(t))+'</b>','sectionTitle')+'<div class="tokenRows">'+kinds.map(([name,v]) => '<div class="token">'+name+meter(v/(t.dollars || 1))+'<b>'+usd(v)+'</b></div>').join('')+'</div>'+
    spread(small('Amounts are rounded separately.'),`<a class="btn" href="${link({ pane: 'calls', call: peak+1 })}">Inspect call ${peak+1}　→</a>`,'end') : '<p>No AI calls are recorded for this run.</p>'))
}
