// One prompt: overview, diagram, call list, AI and command time, elapsed time.
import { moneyParts, share } from './costs.mjs'
import { split, total } from './totals.mjs'
import { repeatedRun } from './lens-repeated.mjs'
import { byKey, clock, closed, count, date, dur, esc, items, link, marked, meter, modal, money, ribbon, right, rule, small, spread, stat, state, when } from './lens.mjs'

const KIND = ['Cache reads','Cache writes','New input','Output']
const price = c => c.parts ? money(c.dollars) : 'no price'
const logButton = (label,x,file = x.file,output) => `<button class="btn" data-file="${esc(file)}" data-line="${x.line}"${output ? ` data-output="${esc(output)}"` : ''}>${label}　↗</button>`
const stepName = call => call.tools.length ? esc(call.tools[0].name)+'　'+esc(call.tools[0].argument)+(call.tools.length > 1 ? '　+'+(call.tools.length-1)+' more' : '') : 'Text reply'
const html = x => x.replace(/^<|(?<=\s)</g,'&lt;')

function chain(item) {
  const session = items.filter(i => i.session === item.session && i.provider === item.provider && i.kind === 'prompt').sort((a,b) => a.start-b.start)
  const n = session.indexOf(item)
  const box = (head,i,cls = '') => `<${i && i !== item ? `a href="${link({ trace: i.key, call: undefined, open: undefined })}"` : 'div'} class="${cls}" style="flex:1;min-width:0">${small(head)}<div class="clip">${i ? esc(i.prompt.slice(0,300)) : '—'}</div></${i && i !== item ? 'a' : 'div'}>`
  if (n < 0) return ''
  return '<div class="chain">'+box('Conversation started with',session[0])+'→'+box('Previous prompt',session[n-1])+'→'+box('Selected prompt · '+money(total([item]).dollars),item,'selected')+'</div>'
}

// Calls in order, one bar each.
function graph(calls,peak,current) {
  const max = calls[peak]?.dollars || 1, w = 1030/calls.length, every = Math.ceil(calls.length/12)
  return '<svg viewBox="0 0 1094 224">'+[0,.5,1].map(f => `<path d="M62 ${180-150*f}H1094" stroke="#dededb"/><text x="0" y="${186-150*f}">${html(money(max*f))}</text>`).join('')+
    calls.map((c,i) => { const h = (c.dollars ?? 0)*150/max, x = 63+i*w
      return `<a href="${link({ pane: 'calls', call: i+1 })}"><rect x="${x}" y="30" width="${w}" height="150" fill="transparent"/><rect x="${x}" y="${180-h}" width="${w*.75}" height="${h}" fill="${i === current ? '#9b2518' : '#d86657'}"/></a>`+
        (i%every ? '' : `<text x="${x+w*.4}" y="205" text-anchor="middle">${i+1}</text>`) }).join('')+
    `<text class="peak" x="${Math.max(130,Math.min(1020,63+peak*w))}" y="20" text-anchor="middle">#${peak+1} · ${html(price(calls[peak]))}</text></svg>`
}

function overview(item,calls,peak,sum) {
  if (!calls.length) return '<p>No AI calls are recorded for this prompt.</p>'
  const big = calls[peak], part = sum.dollars ? (big.dollars ?? 0)/sum.dollars : 0
  if (calls.length === 1 || part > .6) return '<h2>One call accounted for <span class="accent">'+share(part,1)+'</span> of this prompt.</h2>'+small(count(calls.length,'AI call'))+
    ribbon([big.dollars ?? 0],sum.dollars-(big.dollars ?? 0))+spread('<b>Call '+(peak+1)+'　'+price(big)+'</b>',calls.length > 1 ? 'Other calls '+money(sum.dollars-big.dollars) : '')+rule+
    spread('<h2>Call '+(peak+1)+'　·　Largest call</h2><div class="clip">'+small(stepName(big))+'</div>',logButton('View log entry',big))+
    '<div class="foot">'+small('Each amount is rounded independently. The prompt total uses unrounded values.')+'</div>'
  return '<h2>The largest call was <span class="accent">'+share(part,1)+'</span> of the cost.</h2>'+small('The other '+count(calls.length-1,'call')+' added up to '+money(sum.dollars-(big.dollars ?? 0))+'. Each bar shows one AI call, in order.')+
    graph(calls,peak,peak)+'<div class="foot">'+spread(`<a class="btn primary" href="${link({ pane: 'calls' })}">Review call list　→</a>`,`<a class="btn" href="${link({ pane: 'calls', call: peak+1 })}">Inspect call ${peak+1}　→</a>`)+'</div>'
}

function callList(item,calls,peak) {
  const current = Math.min(calls.length-1,Math.max(0,Number(state.get('call') ?? peak+1)-1 || 0)), max = calls[peak]?.dollars || 1
  const opened = new Set((state.get('open') ?? '').split(',').filter(Boolean).map(Number))
  const shown = new Set([0,1,2,3,4,5,peak-1,peak,peak+1,current-1,current,current+1,calls.length-1])
  const step = (i) => {
    const c = calls[i], line = `<a class="step" href="${link({ call: i+1 })}"><div>${i+1}</div><div class="clip">${stepName(c)}${i === peak ? '　·　Largest call' : ''}</div>${meter((c.dollars ?? 0)/max)}${right(price(c))}</a>`
    if (i !== current) return line
    const parts = c.parts ? moneyParts(c.parts,c.dollars).map((v,k) => KIND[k]+' '+(c.parts[k] > 0 && c.parts[k] < .01 ? '&lt;1¢' : html(v))).join('　/　') : 'No list price for '+esc(c.model ?? 'this model')
    const tools = c.tools.map(t => '<div class="spread" style="margin-top:8px"><div class="clip">'+small(esc(t.name)+'　'+esc(t.argument))+'</div><div>'+(t.end === undefined ? '' : logButton('View command output',t,c.file,t.id))+'</div></div>').join('')
    return '<div class="selected" style="padding:0 12px">'+line+'</div><div style="padding:14px 12px">'+spread(small(parts)+small(esc(c.model ?? '')+(c.effort ? ' · '+esc(c.effort)+' effort' : '')+' · '+when(c.time)),logButton('View log entry',c))+tools+'</div>'
  }
  let rows = ''
  for (let i = 0; i < calls.length;) {
    let j = i
    while (j < calls.length && !shown.has(j)) j++
    if (j-i > 2 && !opened.has(i)) {
      const group = calls.slice(i,j)
      rows += `<a class="step" href="${link({ open: [...opened,i].join(',') })}"><div>⌄</div><div>Calls ${i+1}–${j}　·　Show ${j-i} calls</div><div></div>${right(money(group.reduce((a,c) => a+(c.dollars ?? 0),0)))}</a>`
      i = j
    } else { for (const end = Math.max(j,i+1); i < end; i++) rows += step(i) }
  }
  return '<div style="margin-top:22px">'+(rows || '<p>No AI calls are recorded for this prompt.</p>')+'</div>'
}

function diagram(item,calls,peak,sum) {
  if (!sum.dollars) return '<p>No priced AI calls to draw.</p>'
  const width = 872, left = 222, big = calls[peak]
  const session = items.filter(i => i.session === item.session && i.provider === item.provider).sort((a,b) => a.start-b.start)
  const costs = session.map(i => total([i]).dollars), whole = costs.reduce((a,b) => a+b,0)
  const xs = list => { const all = list.reduce((a,b) => a+b,0) || 1; let x = left; return list.map(v => { const at = x, w = v*width/all; x += w; return [at,w] }) }
  const top = xs(costs), mid = xs(calls.map(c => c.dollars ?? 0)), bottom = xs(big.parts ?? [])
  const link2 = ([x,w],y) => `<path fill="#fae8e4" d="M${x} ${y} C${x} ${y+38} ${left} ${y+30} ${left} ${y+74}H1094 C1094 ${y+30} ${x+w} ${y+38} ${x+w} ${y}Z"/>`
  const label = (x,y,text,cls = 'ink',anchor = 'middle') => `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${html(text)}</text>`
  const box = (x,y,w,h,fill) => `<rect x="${x}" y="${y}" width="${Math.max(.3,w-Math.min(1.5,w/8))}" height="${h}" fill="${fill}" rx="2"/>`
  const side = (y,a,b) => label(0,y,a,'ink','start')+label(0,y+27,b,'','start')
  const at = session.indexOf(item), colors = ['#282827','#bc392d','#9f9e99','#6d6c68']
  const svg = link2(top[at],102)+link2(mid[peak],258)+
    side(64,'Conversation',money(whole)+' · '+count(session.length,'item'))+side(212,'Selected prompt',money(sum.dollars)+' · '+count(calls.length,'AI call'))+side(370,'Call '+(peak+1),price(big)+' · Largest call')+
    session.map((s,i) => { const [x,w] = top[i]; return `<a href="${link({ trace: s.key, call: undefined, open: undefined })}">`+box(x,32,w,70,s === item ? '#bc392d' : '#ebeae7')+'</a>'+(w > 90 ? label(x+w/2,20,clock(s.start))+label(x+w/2,74,money(costs[i]),s === item ? 'white' : 'money') : '') }).join('')+
    calls.map((c,i) => { const [x,w] = mid[i]; return `<a href="${link({ pane: 'calls', call: i+1 })}">`+box(x,176,w,82,i === peak ? '#ab2b22' : '#e7aaa1')+'</a>' }).join('')+
    (mid[peak][1] > 40 ? label(mid[peak][0]+mid[peak][1]/2,224,String(peak+1),'white') : '')+
    label(left,284,when(item.start),'','start')+label(1094,284,when(calls.at(-1).time),'','end')+
    bottom.map(([x,w],k) => box(x,332,w,73,colors[k])+(w > 270 ? label(x+16,376,KIND[k]+' · '+money(big.parts[k])+' · '+share(big.parts[k],big.dollars)+' of this call','white','start') : '')).join('')+
    label(1094,440,big.parts.map((v,k) => KIND[k]+' '+money(v)).join('　/　'),'ink','end')
  return spread('',`<a class="btn" href="${link({ pane: 'calls', call: peak+1 })}">Open call ${peak+1}　→</a>`)+'<svg style="margin:30px 0 16px" viewBox="0 0 1094 452">'+svg+'</svg>'+
    '<div class="annotation"><div><b>'+share(big.dollars,sum.dollars)+' of the prompt</b>　Call '+(peak+1)+' was the largest. The remaining '+count(calls.length-1,'call')+' added up to '+money(sum.dollars-big.dollars)+'.</div></div>'+
    '<div class="foot">'+small('Width shows the share of cost within each row. Select a prompt or call to see its breakdown.')+'</div>'
}

const recordedMark = sum => marked('prompt.recorded',sum.recorded,dur(sum.recorded))

function runTime(item,calls,sum) {
  if (!item.runs.length) return '<h2>No recorded duration: —</h2>'+small('The log holds no duration for this prompt, so AI time and command time are not known.'+(sum.combined ? ' Estimated runtime ≈'+dur(sum.combined)+'.' : ''))
  // split() gets the whole prompt, never one cut to a period.
  const { ai, command, steps } = split(item)
  let done = item.runs[0].from
  const rows = steps.map(s => {
    if (s.type === 'command') { const t = s.tool, ms = t.end === undefined ? undefined : t.end-t.start; done = Math.max(done,t.end ?? done); return { ...s, ms, label: esc(t.name)+'　'+esc(t.argument), file: s.tool.file } }
    const run = item.runs.find(r => s.time >= r.from && s.time <= r.to+1000), ms = run ? Math.max(0,s.time-Math.max(done,run.from)) : undefined
    done = Math.max(done,s.time)
    return { ...s, ms, label: s.call.tools.length ? 'Request　'+esc(s.call.tools[0].argument || s.call.tools[0].name) : 'Text reply' }
  })
  const timed = rows.filter(r => r.ms !== undefined), longest = timed.reduce((a,r) => r.ms > (a?.ms ?? -1) ? r : a,undefined), max = longest?.ms || 1
  const fileOf = tool => calls.find(c => c.tools.includes(tool)).file
  const view = !longest ? '' : longest.type === 'command' ? logButton('View command output',longest.tool,fileOf(longest.tool),longest.tool.id) : logButton('View log entry',longest.call)
  const all = state.get('open') === 'all', first = all ? 0 : Math.max(0,rows.length-6)
  return '<h2>Commands took <span class="accent">'+share(command,sum.recorded)+'</span> of '+(sum.combined > sum.recorded+1 ? 'the recorded part' : 'this run')+'.</h2>'+(sum.combined > sum.recorded+1 ? small('The log holds a duration for '+dur(sum.recorded)+' of this prompt. The rest, ≈'+dur(sum.combined-sum.recorded)+', is estimated.') : '')+ribbon([ai],command,true)+
    spread('<b>'+dur(ai)+'</b>　AI working','Commands running　<b>'+dur(command)+'</b>')+
    (longest ? rule+spread('<h2>Longest step　·　'+dur(longest.ms)+'</h2><div class="clip">'+small(longest.label)+'</div>',view) : '')+
    (rows.length > 6 ? `<div class="foot"><a href="${link({ open: all ? undefined : 'all' })}">${small(all ? '⌃　Show the last steps only' : '⌄　Show '+count(first,'earlier step'))}</a></div>` : '')+
    rows.slice(first).map((r,i) => `<div class="step"><div>${first+i+1}</div><div class="clip">${r.label}${small(r.type === 'ai' ? 'AI' : 'Command')}</div>${meter((r.ms ?? 0)/max,r.type === 'ai' ? '#14284b' : '#98abc5')}${right(r.ms === undefined ? '—' : dur(r.ms))}</div>`).join('')
}

function elapsed(item,calls,sum) {
  const last = Math.max(item.start,...calls.flatMap(c => [c.time,...c.tools.map(t => t.end ?? t.start)]),...item.runs.map(r => r.to))
  const span = last-item.start, recorded = item.runs.length && sum.combined <= sum.recorded+1, ran = sum.combined
  const amount = recorded ? recordedMark(sum) : ran ? '≈'+dur(ran) : '—'
  return '<h2><span class="accent">'+amount+'</span> of '+(recorded ? 'recorded' : 'estimated')+' runtime in a '+dur(span)+' span.</h2>'+
    '<div class="numbers">'+stat(clock(item.start),'Prompt submitted · '+date(item.start))+stat(clock(last),'Last recorded step · '+date(last))+stat(dur(span),'Elapsed time')+'</div>'+rule+
    '<h3>Elapsed time</h3>'+ribbon([ran],Math.max(0,span-ran))+spread('<b>'+(recorded ? '' : '≈')+dur(ran)+'</b>　'+(recorded ? 'Recorded' : 'Estimated')+' runtime','Outside runtime　<b>≈'+dur(Math.max(0,span-ran))+'</b>')+
    rule+'<h3>How runtime is measured</h3><p style="margin:10px 0 24px">The duration in the log is used when it is there. Otherwise it is estimated from the prompt to the last step, leaving out gaps of 15 minutes or more. Estimates are marked ≈.</p>'+
    `<a class="btn primary" href="${link({ pane: 'calls' })}">Inspect the ${count(calls.length,'AI call')}　→</a>`
}

const PANES = [['overview','Overview'],['diagram','Diagram'],['calls','Call list'],['time','AI and command time'],['elapsed','Elapsed time']]
export function trace(found) {
  const item = byKey.get(found.key), calls = item.calls, sum = total([item])
  const peak = calls.reduce((best,c,i) => (c.dollars ?? 0) > (calls[best].dollars ?? 0) ? i : best,0)
  const pane = PANES.some(p => p[0] === state.get('pane')) ? state.get('pane') : 'overview'
  const text = item.kind === 'prompt' ? item.prompt : 'Work outside a conversation'+(item.prompt ? '\nFirst text: '+item.prompt : '')
  const runtime = item.runs.length ? (pane === 'time' || pane === 'elapsed' ? recordedMark(sum) : dur(sum.recorded))+' recorded runtime'+(sum.combined > sum.recorded+1 ? ', ≈'+dur(sum.combined)+' in all' : '') : sum.combined ? '≈'+dur(sum.combined)+' estimated runtime' : 'Runtime —'
  const sub = [esc(item.project ?? 'Unknown project'),esc(item.provider),when(item.start),runtime,
    marked('prompt.calls',sum.calls,sum.calls.toLocaleString('en-US'))+' AI call'+(sum.calls === 1 ? '' : 's'),
    marked('prompt.dollars',sum.dollars,money(sum.dollars))+' at API list prices'+(sum.unpriced ? ' · '+count(sum.unpriced,'call')+' without a price' : '')].join(' <span class="sep">/</span> ')
  const tabs = '<div class="switch" style="display:inline-flex;margin-bottom:22px">'+PANES.map(([key,label]) => `<a class="${key === pane ? 'on' : ''}" href="${link({ pane: key, open: undefined })}">${label}</a>`).join('')+'</div>'
  // A run opened from Repeated keeps the way back.
  if (state.has('from') && pane === 'overview') return repeatedRun(item,tabs)
  const body = pane === 'time' ? runTime(item,calls,sum) : pane === 'elapsed' ? elapsed(item,calls,sum) : pane === 'calls' ? callList(item,calls,peak) : pane === 'diagram' ? diagram(item,calls,peak,sum) : overview(item,calls,peak,sum)
  return modal(`<div class="full${text.length > 90 ? ' long' : ''}">${esc(text)}</div>`,sub,chain(item)+tabs+'<div data-shows="prompt">'+body+'</div>'+`<div class="foot"><a class="whole" href="/conversation?${esc(new URLSearchParams({ session: item.session, at: item.start }))}">${small('Open the whole conversation　→')}</a></div>`,link({ ...closed }))
}
