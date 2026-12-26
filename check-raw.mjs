// Are the numbers right? Recomputes cost, runtime and prompt straight from the log lines.
// It imports nothing from the app except the result it checks. Builders run it, never edit it.
//   node check-raw.mjs            compare the app (prompts.mjs) with the logs
//   node check-raw.mjs --only     print what the logs say, without the app
// CLAUDE_CONFIG_DIR and CODEX_HOME choose the logs.
import { createReadStream, readdirSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'

const claudeRoot = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(),'.claude'),'projects')
const codexRoot = join(process.env.CODEX_HOME || join(homedir(),'.codex'),'sessions')
const logs = root => { try { return readdirSync(root,{ recursive:true }).filter(f => f.endsWith('.jsonl')).sort().map(f => join(root,f)) } catch { return [] } }
async function* rows(file) {
  let line = 0
  for await (const text of createInterface({ input:createReadStream(file), crlfDelay:Infinity })) {
    line++
    try { yield [JSON.parse(text),line] } catch { /* A damaged line says nothing. It does not end a prompt. */ }
  }
}

// Dollars per million tokens: new input, output, cache read. Codex: credits / 25.
const LIST = { 'claude-fable-5-2':[8,40,.2],'claude-fable-5-1':[10,50,.25],'claude-fable-5':[10,50,1],'claude-opus-5-6':[4,20,.2],'claude-opus-5-5':[4,20,.2],'claude-opus-5':[5,25,.5],
  'claude-opus-4-5':[5,25,.5],'claude-opus-4-6':[5,25,.5],'claude-opus-4-7':[5,25,.5],'claude-opus-4-8':[5,25,.5],'claude-sonnet-5-6':[2,10,.1],'claude-sonnet-5-5':[2,10,.1],'claude-sonnet-5':[2,10,.2],
  'claude-sonnet-4-5':[3,15,.3],'claude-sonnet-4-6':[3,15,.3],'claude-haiku-5-5':[.1,.5,.01],'claude-haiku-4-5':[1,5,.1],
  'gpt-6.3-astra':[8,40,.4],'gpt-6.2-astra':[8,40,.4],'gpt-6-astra':[10,50,1],'gpt-6.2-sol':[2,10,.1],'gpt-6.1-sol':[2,10,.1],'gpt-6-sol':[2,10,.2],'gpt-6.1-terra':[1,5,.05],'gpt-6-luna':[.1,.5,.01],
  'gpt-5.6-sol':[5,30,.5],'gpt-5.6-terra':[2,12,.2],'gpt-5.6-luna':[.2,1.2,.02] }
const listed = model => LIST[String(model).replace(/\[1m\]$/,'').replace(/-\d{8}$/,'')]
function claudeCost(model,u) {
  const p = listed(model)
  if (!p) return
  const read = u.cache_read_input_tokens ?? 0, write = u.cache_creation_input_tokens ?? 0, five = Math.min(write,u.cache_creation?.ephemeral_5m_input_tokens ?? 0)
  const long = /haiku-5-5/.test(model) && read+write+u.input_tokens>100000 ? 5 : 1, fast = u.speed==='fast' ? 2 : 1
  return (read*p[2]+five*p[0]*1.25+(write-five)*p[0]*2+u.input_tokens*p[0]+u.output_tokens*p[1])*long*fast/1e6
}
function codexCost(model,u) {
  const p = listed(model)
  if (!p) return
  const read = u.cached_input_tokens ?? 0
  return ((u.input_tokens-read)*p[0]+read*p[2]+u.output_tokens*p[1])/1e6 // A cache write costs the same as new input.
}

const items = new Map(), owner = new Map()
const item = (key,make) => { if (!items.has(key)) items.set(key,{ key, prompt:'', calls:new Map(), runs:new Map(), ...make }); return items.get(key) }
const outside = (provider,session) => item('outside:'+session,{ provider, session, kind:'outside' })
const add = (to,id,call,copied) => {
  const had = owner.get(id)
  if (had && (!had.copied || copied)) return
  if (had) had.to.calls.delete(id)
  owner.set(id,{ to, copied })
  to.calls.set(id,call)
}

// Claude Code. A typed prompt owns everything after it, up to the next typed prompt.
const TYPED = new Set(['typed','queued','suggestion_accepted'])
const ran = new Set()
for (const file of logs(claudeRoot)) {
  const session = basename(file,'.jsonl')
  let now, shell, closed = true
  for await (const [r] of rows(file)) {
    const m = r.message, time = Date.parse(r.timestamp), c = m?.content
    if (r.type==='system' && r.subtype==='turn_duration') {
      if (!ran.has(r.uuid)) { ran.add(r.uuid); (now ?? outside('Claude Code',session)).runs.set(r.uuid,[time-r.durationMs,time]) }
      closed = true
    } else if (r.type==='user' && m) {
      const text = typeof c==='string' ? c : (c ?? []).filter(b => b.type==='text').map(b => b.text).join('\n')
      if (Array.isArray(c) && c.some(b => b.type==='tool_result') || r.isMeta || r.isCompactSummary) continue
      if (text.startsWith('<bash-input>')) { shell = [r.uuid,'! '+text.slice(12).replace(/<\/bash-input>\s*$/,''),time]; continue }
      const command = text.startsWith('<command-message>') && r.turnOrigin==='human'
      if (r.entrypoint==='sdk-cli' || !TYPED.has(r.promptSource) && !command) continue
      const said = command ? [text.match(/<command-name>(.*?)<\/command-name>/s)?.[1],text.match(/<command-args>(.*?)<\/command-args>/s)?.[1]].filter(Boolean).join(' ') : text
      now = item(r.uuid,{ provider:'Claude Code', session, kind:'prompt', prompt:said, start:time })
      shell = undefined
      closed = false
    } else if (r.type==='assistant' && m?.id && m.model!=='<synthetic>' && m.usage) {
      let u = m.usage
      const sum = x => (x.input_tokens ?? 0)+(x.output_tokens ?? 0)+(x.cache_read_input_tokens ?? 0)+(x.cache_creation_input_tokens ?? 0)
      if (!sum(u) && u.iterations?.length===1) u = { ...u, ...u.iterations[0] }
      if (!sum(u)) continue
      if (shell && closed) now = item(shell[0],{ provider:'Claude Code', session, kind:'prompt', prompt:shell[1], start:shell[2] })
      shell = undefined
      closed = false
      add(now ?? outside('Claude Code',session),m.id,{ time, dollars:claudeCost(m.model,u) },Boolean(r.requestSessionId) && r.requestSessionId!==session)
    }
  }
}

// Codex. Every turn names the turn that set it off, also across logs: a helper's cost belongs to that prompt.
const turns = new Map(), usage = []
for (const file of logs(codexRoot)) {
  let meta, model, open, last
  for await (const [r] of rows(file)) {
    const p = r.payload, time = Date.parse(r.timestamp)
    if (r.type==='session_meta') meta ??= p
    else if (p?.type==='task_started') {
      open = { id:p.turn_id, root:p.root_turn_id ?? p.turn_id, session:meta?.id, script:meta?.originator==='codex_exec', helper:Boolean(meta?.source?.subagent), before:last, start:time }
      if (!turns.has(open.id)) turns.set(open.id,open)
      last = open.id
    } else if (r.type==='turn_context') model = p.model
    else if (p?.type==='item_completed' && p.item?.type==='UserMessage' && open && open.prompt===undefined) open.prompt = p.item.content.filter(b => b.text).map(b => b.text).join('\n')
    else if (r.type==='token_usage_record') usage.push({ id:p.response_id, turn:p.turn_id, time, dollars:codexCost(model,p.usage) })
    else if (p?.type==='task_complete' || p?.type==='turn_aborted') { const t = turns.get(p.turn_id); if (t && p.duration_ms!==undefined) t.run ??= [time-p.duration_ms,time] }
  }
}
function belongs(id) {
  let t = turns.get(id)
  if (!t) return
  t = turns.get(t.root) ?? t
  while (!t.script && !t.prompt && turns.get(t.before)) t = turns.get(turns.get(t.before).root) ?? turns.get(t.before)
  return t.script || !t.prompt || t.helper ? outside('Codex',t.session) : item(t.id,{ provider:'Codex', session:t.session, kind:'prompt', prompt:t.prompt, start:t.start })
}
let lost = 0
for (const u of usage) { const to = belongs(u.turn); if (to) add(to,u.id,u,false); else lost++ }
// A helper runs while its prompt runs, so its time is not added a second time.
for (const t of turns.values()) if (t.run && !t.helper) belongs(t.id).runs.set(t.id,t.run)

const truth = [...items.values()].filter(i => i.calls.size || i.runs.size)
const total = list => list.reduce((a,b) => a+(b ?? 0),0)
const cost = i => total([...i.calls.values()].map(c => c.dollars)), length = i => total([...i.runs.values()].map(([a,b]) => b-a))
const hour = t => { const d = new Date(t); return +new Date(d.getFullYear(),d.getMonth(),d.getDate(),d.getHours()) }
const calls = truth.flatMap(i => [...i.calls.values()])
console.log(`Logs: ${truth.filter(i => i.kind==='prompt').length} prompts, ${truth.filter(i => i.kind==='outside').length} outside a conversation, ${calls.length} AI calls, $${total(calls.map(c => c.dollars)).toFixed(2)}, ${(total(truth.map(length))/36e5).toFixed(2)} h recorded, ${calls.filter(c => c.dollars===undefined).length} calls without a price, ${lost} lost`)

if (process.argv.includes('--only')) {
  const until = Date.parse(process.env.UNTIL ?? '') || Date.now(), from = until-30*864e5, near = calls.filter(c => c.time>=from && c.time<until)
  console.log(`30 days: ${near.length} calls, $${total(near.map(c => c.dollars)).toFixed(2)}, outside $${total(truth.filter(i => i.kind==='outside').flatMap(i => [...i.calls.values()]).filter(c => c.time>=from && c.time<until).map(c => c.dollars)).toFixed(2)}`)
  for (const i of [...truth].sort((a,b) => cost(b)-cost(a)).slice(0,5)) console.log(`$${cost(i).toFixed(2)}  ${(length(i)/6e4).toFixed(1)} min  ${i.calls.size} calls  ${i.kind}`)
  process.exit()
}

// The app's answer: prompts.mjs exports readPrompts() -> [{ key, provider, session, kind, prompt, start, calls:[{ id, time, dollars }], runs:[{ from, to }] }]
const { readPrompts } = await import('./prompts.mjs')
const app = new Map((await readPrompts()).map(i => [i.key,i])), wrong = []
const say = (i,what) => wrong.push(`${i.provider} ${i.session} ${i.key}: ${what}`)
const same = (a,b,by) => Math.abs((a ?? 0)-(b ?? 0))<=by
const appOwner = new Map()
let doubled = 0
for (const i of app.values()) for (const c of i.calls) { if (appOwner.has(c.id)) doubled++; appOwner.set(c.id,i.key) }
const missing = [...owner.keys()].filter(id => !appOwner.has(id)).length, extra = [...appOwner.keys()].filter(id => !owner.has(id)).length
const misplaced = [...owner].filter(([id,o]) => appOwner.has(id) && appOwner.get(id)!==o.to.key).length
// The 20 costliest prompts and 20 random ones. The same 20 each time, so a repair can be checked.
const ranked = [...truth].sort((a,b) => cost(b)-cost(a)), rest = ranked.slice(20)
let seed = 7
const random = Array.from({ length:Math.min(20,rest.length) },() => rest.splice((seed = seed*48271%2147483647)%rest.length,1)[0])
for (const i of [...ranked.slice(0,20),...random,...truth.filter(i => i.session==='d39d792e-31e3-4da2-8e0e-5ad588a9def3')]) {
  const a = app.get(i.key)
  if (!a) { say(i,'not in the app'); continue }
  if (a.kind!==i.kind) say(i,`kind ${a.kind}, logs say ${i.kind}`)
  if (i.kind==='prompt' && a.prompt.trim()!==i.prompt.trim()) say(i,'other prompt text')
  if (a.calls.length!==i.calls.size) say(i,`${a.calls.length} calls, logs say ${i.calls.size}`)
  const dollars = total(a.calls.map(c => c.dollars)), ms = total(a.runs.map(r => r.to-r.from))
  if (!same(dollars,cost(i),1e-6)) say(i,`$${dollars.toFixed(6)}, logs say $${cost(i).toFixed(6)}`)
  if (!same(ms,length(i),1)) say(i,`${ms} ms, logs say ${length(i)} ms`)
}
// Every hour, for all prompts together: the clock.
const mine = new Map(), theirs = new Map(), put = (map,t,n) => map.set(hour(t),(map.get(hour(t)) ?? 0)+(n ?? 0))
for (const c of calls) put(mine,c.time,c.dollars)
for (const i of app.values()) for (const c of i.calls) put(theirs,c.time,c.dollars)
const hours = [...new Set([...mine.keys(),...theirs.keys()])].filter(h => !same(mine.get(h),theirs.get(h),1e-6)).length
const runtime = [total(truth.map(length)),total([...app.values()].flatMap(i => i.runs.map(r => r.to-r.from)))]
if (!same(...runtime,1000)) wrong.push(`All recorded runtime: ${runtime[1]} ms, logs say ${runtime[0]} ms`)
for (const [n,what] of [[missing,'calls missing'],[extra,'calls that the logs do not have'],[doubled,'calls counted twice'],[misplaced,'calls under the wrong prompt'],[hours,'hours with another cost']]) if (n) wrong.push(n+' '+what)
console.log(wrong.length ? wrong.join('\n')+`\nFAIL: ${wrong.length} differences` : 'PASS: calls, prompts, costs, runtime and hours match the logs')
process.exit(wrong.length ? 1 : 0)
