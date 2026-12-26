// Do the screens show the right numbers? Opens all 29 with real logs, compares every marked number with
// totals.mjs, and looks for cut-off text, empty screens, sketch leftovers and page errors.
//   node check-screens.mjs [words in screen names]     SHOTS=<folder> also saves a picture of each
// CLAUDE_CONFIG_DIR and CODEX_HOME choose the logs. Builders run it, never edit it.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { readPrompts } from './prompts.mjs'
import { cut, rank, total } from './totals.mjs'

const lib = createRequire(join(homedir(),'work/global/annotate/render.mjs'))('puppeteer-core')
const port = 4400+process.pid%500, home = `http://127.0.0.1:${port}/`
const server = spawn(process.execPath,['server.mjs',String(port)],{ stdio:['ignore','ignore','inherit'] })
process.on('exit',() => server.kill())
const reading = readPrompts()
// One reading of the logs for every screen: the server moves `now` on after a minute.
let now, usage
for (let i = 0; i<120 && !now; i++) { try { usage = await (await fetch(home+'usage.json')).text(); now = JSON.parse(usage).now } catch { await new Promise(r => setTimeout(r,250)) } }
if (!now) { server.kill(); throw Error('No /usage.json') }
const items = await reading

const midnight = (t,days = 0) => { const d = new Date(t); return +new Date(d.getFullYear(),d.getMonth(),d.getDate()+days) }
const d = new Date(now), monday = midnight(now,-((d.getDay()+6)%7))
const periods = { '24h':[now-864e5,now], '30d':[midnight(now,-29),now], week:[monday,now], month:[+new Date(d.getFullYear(),d.getMonth(),1),now] }
const day = cut(items,{ from:periods['24h'][0], to:now }), typed = day.filter(i => i.kind==='prompt')
const top = rank(typed,'dollars')[0]
const longest = rank(typed.filter(i => i.runs.length),'recorded')[0]
const one = rank(typed.filter(i => i.calls.length>1 && i.calls.some(c => c.dollars/total([i]).dollars>.6)),'dollars')[0] ?? top
const sum = (from,to) => total(cut(items,{ from, to }))
const hour = (() => { const best = [...Array(24)].map((_,i) => [now-(i+1)*36e5,now-i*36e5]).sort((a,b) => sum(...b).dollars-sum(...a).dollars)[0]; return [best[0]-36e5,Math.min(now,best[1]+36e5)] })()
const trace = (i,pane) => `trace=${encodeURIComponent(i.key)}&pane=${pane}`
const whole = i => { const t = total([items.find(x => x.key===i.key)]); return { 'prompt.dollars':t.dollars, 'prompt.calls':t.calls } }
const period = p => { const t = sum(...periods[p]); return { 'period.dollars':t.dollars, 'period.prompts':t.prompts } }
const time = p => ({ 'period.combined':sum(...periods[p]).combined })
// Repeated prompts, worked out here on their own: same exact text, at least two runs that started in the period.
const [a30,b30] = periods['30d'], groups = new Map()
for (const i of items) if (i.kind==='prompt' && i.start>=a30 && i.start<b30 && i.prompt.trim()) groups.set(i.prompt,[...groups.get(i.prompt) ?? [],i])
const repeated = [...groups.values()].filter(g => g.length>1), flat = cut(repeated.flat(),{ from:a30, to:b30 })
// Commands and files: the same full text, in at least two of those runs. Claude Code only.
const requested = name => { const seen = new Map(); for (const i of items) if (i.kind==='prompt' && i.provider==='Claude Code' && i.start>=a30 && i.start<b30) for (const c of i.calls) for (const t of c.tools) if (t.name===name && t.argument && c.time<b30) seen.set(t.argument,(seen.get(t.argument) ?? new Set()).add(i.key)); return [...seen.values()].filter(s => s.size>1).length }
const rep = { 'repeated.prompts':repeated.length, 'repeated.runs':repeated.flat().length }

// Compare, worked out here on its own: complete days of the last 30, typed prompts, counts within 20%, at least half the median.
function largest(time) {
  const days = []
  for (let t = a30; midnight(t,1)<=now; t = midnight(t,1)) {
    const to = midnight(t,1), d = { n:0, timed:0, value:0 }
    for (const i of items) if (i.kind==='prompt') {
      const calls = i.calls.filter(c => c.time>=t && c.time<to), runs = i.runs.map(r => Math.min(r.to,to)-Math.max(r.from,t)).filter(x => x>0)
      if (!calls.length && !runs.length && !i.estimate.some(r => r.from<to && r.to>t)) continue
      d.n++
      d.timed += runs.length>0
      d.value += time ? runs.reduce((a,b) => a+b,0) : calls.reduce((a,c) => a+(c.dollars ?? 0),0)
    }
    if (d.n) days.push(d)
  }
  const n = days.map(d => d.n).sort((a,b) => a-b), least = Math.ceil((n[(n.length-1)>>1]+n[n.length>>1])/4)
  let best = 0
  for (const [x,a] of days.entries()) for (const b of days.slice(x+1)) {
    if (Math.min(a.n,b.n)<least || Math.min(a.n,b.n)<.8*Math.max(a.n,b.n)-1e-9 || time && (a.timed<.9*a.n || b.timed<.9*b.n)) continue
    if (Math.abs(b.value-a.value)>Math.abs(best)) best = b.value-a.value
  }
  return best ? { 'compare.difference':best } : {}
}

// [name, address, numbers that must be on it]. A click name opens the first [data-open=<name>] after loading.
const S = [
  ['costs-biggest','tab=costs&view=biggest&period=24h',period('24h')],
  ['trace-single-call','tab=costs&view=biggest&period=24h&'+trace(one,'overview'),whole(one)],
  ['trace-overview','tab=costs&view=biggest&period=24h&'+trace(top,'overview'),whole(top)],
  ['trace-calls','tab=costs&view=biggest&period=24h&'+trace(top,'calls'),whole(top)],
  ['trace-diagram','tab=costs&view=biggest&period=24h&'+trace(top,'diagram'),whole(top)],
  ['trend-day','tab=costs&view=trend&unit=day&period=24h',period('24h')],
  ['trend-hours',`tab=costs&view=trend&unit=hours&period=${hour.join('-')}`,{ 'period.dollars':sum(...hour).dollars }],
  ['trend-week','tab=costs&view=trend&unit=week&period=week',{ 'period.dollars':sum(...periods.week).dollars }],
  ['trend-month','tab=costs&view=trend&unit=month&period=month',{ 'period.dollars':sum(...periods.month).dollars }],
  ['calendar','tab=costs&view=biggest&period=24h&pick=1',{}],
  ['time-longest','tab=time&view=biggest&period=24h',time('24h')],
  ['time-trend','tab=time&view=trend&unit=day&period=24h',time('24h')],
  ['trace-ai-command','tab=time&view=biggest&period=24h&'+trace(longest,'time'),{ 'prompt.recorded':total([items.find(x => x.key===longest.key)]).recorded }],
  ['trace-elapsed','tab=time&view=biggest&period=24h&'+trace(longest,'elapsed'),{ 'prompt.recorded':total([items.find(x => x.key===longest.key)]).recorded }],
  ['compare-costs','tab=costs&view=compare&unit=days&period=30d',largest(false)],
  ['compare-breakdown','tab=costs&view=compare&unit=days&period=30d',{},'pair'],
  ['compare-time','tab=time&view=compare&unit=days&period=30d',largest(true)],
  ['compare-no-match','tab=costs&view=compare&unit=weeks&period=30d&gap=0&least=100000',{}],
  ['compare-all-weeks','tab=costs&view=compare&mode=all&unit=weeks&period=30d',{}],
  ['compare-all-days','tab=costs&view=compare&mode=all&unit=days&period=30d',{}],
  ['repeated-costs','tab=costs&view=repeated&period=30d',{ ...rep, 'repeated.dollars':total(flat).dollars }],
  ['repeated-prompt','tab=costs&view=repeated&period=30d',{},'prompt'],
  ['repeated-run-trace','tab=costs&view=repeated&period=30d',{},'prompt','run'],
  ['repeated-time','tab=time&view=repeated&period=30d',{ ...rep, 'repeated.recorded':total(flat).recorded }],
  ['repeated-commands','tab=time&view=repeated&list=commands&period=30d',{ 'repeated.commands':requested('Bash') }],
  ['repeated-command','tab=time&view=repeated&list=commands&period=30d',{},'command'],
  ['repeated-by-runs','tab=costs&view=repeated&sort=runs&period=30d',rep],
  ['repeated-files','tab=costs&view=repeated&list=files&period=30d',{ 'repeated.files':requested('Read') }],
  ['repeated-file','tab=costs&view=repeated&list=files&period=30d',{},'file']
]
// Names that exist only in the sketches.
const SKETCH = /bookshop|weather-app|recipe-site|weather map|recipe import|Rebuild the checkout|\/work\/shop|Return only the status|src\/cart\.ts|undefined|NaN|\[object|Infinity|Invalid Date/
const mineOnly = new Set((JSON.stringify(items.map(i => [i.prompt,i.project,i.calls.flatMap(c => c.tools.map(t => t.argument))])).match(new RegExp(SKETCH,'g')) ?? []))
const wanted = process.argv.slice(2), list = S.filter(([name]) => !wanted.length || wanted.some(w => name.includes(w)))
if (process.env.SHOTS) mkdirSync(process.env.SHOTS,{ recursive:true })
// A browser for each worker: a tab in the background of a shared one can wait forever.
const launch = () => (lib.default ?? lib).launch({ executablePath:'/usr/bin/google-chrome', args:['--disable-gpu','--hide-scrollbars'], protocolTimeout:15000 })
const wrong = []
async function check(browser,[name,address,numbers,...clicks]) {
  const say = text => wrong.push(name+': '+text), page = await browser.newPage().catch(e => say('browser: '+e.message))
  if (!page) return
  page.on('pageerror',e => say('page error '+e.message))
  page.on('console',m => { if (m.type()==='error') say('console '+m.text()) })
  try {
    await page.setRequestInterception(true)
    page.on('request',q => q.url()===home+'usage.json' ? q.respond({ contentType:'application/json', body:usage }) : q.continue())
    await page.setViewport({ width:1280, height:900 })
    await page.goto(home+'?'+address)
    await page.waitForSelector('[data-ready]',{ timeout:20000 })
    for (const what of clicks) {
      await page.waitForSelector(`[data-open="${what}"]`,{ timeout:3000 })
      await page.$eval(`[data-open="${what}"]`,e => e.click())
      await page.waitForSelector(`[data-shows="${what}"]`,{ timeout:3000 })
    }
    const shown = await page.evaluate(() => ({ text:document.body.innerText, marks:[...document.querySelectorAll('[data-n]')].map(e => [e.dataset.n,Number(e.dataset.v),e.textContent.trim()]) }))
    for (const [key,value] of Object.entries(numbers)) {
      const found = shown.marks.filter(([n]) => n===key)
      if (!found.length) say(key+' is not on the screen')
      for (const [,v,text] of found) {
        if (!(Math.abs(v-value)<=1e-6*Math.max(1,Math.abs(value)))) say(`${key} is ${v}, logs say ${value}`)
        const dollar = text.match(/^\$([\d,]+(?:\.\d+)?)$/)
        if (/dollars$/.test(key) && value>=.01 && !(dollar && Math.abs(Number(dollar[1].replaceAll(',',''))-value)<=.0051)) say(`${key} reads “${text}” for ${value}`)
        if (/(prompts|calls|runs|commands|files)$/.test(key) && Number(text.replace(/,/g,''))!==value) say(`${key} reads “${text}” for ${value}`)
      }
    }
    // The recorded line and the command output behind a trace.
    if (/^trace-(calls|ai-command)$/.test(name)) for (const button of ['[data-line]:not([data-output])','[data-output]']) {
      if (!await page.$(button)) { if (name==='trace-calls') say('no '+button); continue }
      await page.$eval(button,e => e.click())
      await page.waitForSelector('.log pre',{ timeout:8000 })
      const text = await page.$eval('.log pre',e => e.textContent)
      if (text.length<20 || text.startsWith('This line is not')) say('no log line behind '+button)
      await page.$eval('.log button',e => e.click())
    }
    // From the prompt to its whole conversation, and that page must show costs.
    if (name==='trace-overview') {
      const other = await browser.newPage()
      const answer = await other.goto(await page.$eval('a.whole',a => a.href),{ waitUntil:'networkidle0', timeout:25000 })
      const text = await other.evaluate(() => document.body.innerText)
      if (answer.status()!==200 || !/\$\d/.test(text) || !text.includes('Check these numbers')) say('the whole conversation does not open')
      await other.close()
    }
    for (const word of new Set(shown.text.match(new RegExp(SKETCH,'g')) ?? [])) if (!mineOnly.has(word)) say('leftover “'+word+'”')
    if (shown.text.length<250) say('nearly empty')
    for (const width of [960,1280,1920]) {
      await page.setViewport({ width, height:900 })
      const cutOff = await page.evaluate(() => {
        const wide = document.documentElement.scrollWidth>innerWidth+1 ? ['the page'] : []
        return [...wide,...[...document.querySelectorAll('body *')].filter(e => {
          const s = getComputedStyle(e)
          return e.clientWidth && e.scrollWidth>e.clientWidth+2 && !(s.overflowX==='auto' || s.overflowX==='scroll' || s.textOverflow==='ellipsis') && !e.closest('svg')
        }).map(e => (e.className || e.tagName)+' “'+e.textContent.trim().slice(0,30)+'”')].slice(0,3)
      })
      if (cutOff.length) say(width+' px cuts off '+cutOff.join(', '))
    }
    if (process.env.SHOTS) { await page.setViewport({ width:1280, height:900 }); await page.screenshot({ path:join(process.env.SHOTS,name+'.png'), fullPage:true }) }
  } catch (e) { say(e.message.split('\n')[0]) }
  await page.close().catch(() => {})
}
const queue = [...list], read = performance.now()
await Promise.all([1,2,3,4].map(async () => { let browser = await launch(); for (let next; next = queue.shift();) { if (!browser.connected) browser = await launch(); await check(browser,next) } await browser.close().catch(() => {}) }))
server.kill()
console.log(`Reading ${(read/1e3).toFixed(0)} s, screens ${((performance.now()-read)/1e3).toFixed(0)} s, data ${(usage.length/1e6).toFixed(1)} MB`)
console.log(wrong.length ? wrong.sort().join('\n')+`\nFAIL: ${wrong.length} problems on ${new Set(wrong.map(w => w.split(':')[0])).size} of ${list.length} screens` : `PASS: ${list.length} screens`)
process.exit(wrong.length ? 1 : 0)
