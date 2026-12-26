// One entry for each prompt you typed, with its AI calls and the time it ran. Calls that no typed prompt
// set off (scripts, subagent logs) are one entry of kind 'outside' for each session.
import { readClaude } from './claude.mjs'
import { readCodex } from './codex.mjs'
import { dollars } from './costs.mjs'
import { IDLE_GAP } from './usage.mjs'

function list() {
  const items = new Map()
  return {
    items,
    get(key,make) {
      if (!items.has(key)) items.set(key,{ key, ...make, model: undefined, calls: [], runs: [], estimate: [] })
      return items.get(key)
    }
  }
}

function callOf(call,provider,model,tools,ends,file,line) {
  const parts = dollars(call,{ model },provider)
  return { id: call.id, time: call.time, model, effort: call.effort, dollars: parts?.reduce((a,b) => a+b,0), parts,
    usage: call.usage, thinking: call.thinking, tools: tools.map(t => ({ ...t, end: ends.get(t.id) })), file, line }
}

function claude(logs,all) {
  const ran = new Set()
  for (const { session, project, file, marks, turns } of logs) {
    const item = key => all.get(key,{ provider: 'Claude Code', session, project, ...marks.items.get(key) })
    for (const turn of turns) for (const call of turn.calls) {
      const tools = [...marks.tools.get(call.id)?.values() ?? []]
      item(marks.owners.get(call.id)).calls.push(callOf(call,'Claude Code',call.model,tools,marks.ends,file,call.evidence.lines[0]))
    }
    for (const run of marks.runs) {
      if (ran.has(run.uuid)) continue
      ran.add(run.uuid)
      item(run.key).runs.push({ from: run.from, to: run.to })
    }
  }
}

function codex(logs,all) {
  const turns = new Map(), sessions = new Map()
  for (const log of logs) {
    if (!sessions.has(log.session)) sessions.set(log.session,log)
    for (const turn of log.turns) if (!turns.has(turn.id)) turns.set(turn.id,turn)
  }
  const root = turn => turns.get(turn.root) ?? turn
  // The item of one turn: that of the turn that set it off.
  function item(id) {
    let turn = turns.get(id)
    if (!turn) return
    turn = root(turn)
    while (!turn.script && !turn.prompt && turns.has(turn.before)) turn = root(turns.get(turn.before))
    const { session } = turn, log = sessions.get(session)
    const base = { provider: 'Codex', session, project: log?.project }
    if (turn.script || turn.helper || !turn.prompt) return all.get('outside:'+session,{ ...base, kind: 'outside', prompt: log?.first ?? '' })
    return all.get(turn.id,{ ...base, kind: 'prompt', prompt: turn.prompt, start: turn.start })
  }
  const seen = new Set()
  for (const log of logs) for (const call of log.calls) {
    const to = !seen.has(call.id) && item(call.turn)
    if (!to) continue
    seen.add(call.id)
    to.calls.push(callOf(call,'Codex',call.model,call.tools,log.ends,log.file,call.line))
  }
  const ran = new Set()
  for (const log of logs) for (const run of log.runs) {
    // A helper runs while its prompt runs, so its time is not added a second time.
    if (ran.has(run.turn) || turns.get(run.turn)?.helper) continue
    ran.add(run.turn)
    item(run.turn)?.runs.push({ from: run.from, to: run.to })
  }
}

// Without a recorded run: from the prompt to the last step, without the long pauses.
// Claude Code writes no duration for a run that was cut off, so calls outside the recorded runs are estimated too.
const NEAR = 6e4
function estimate(item) {
  const covered = c => item.runs.some(r => c.time > r.from-NEAR && c.time < r.to+NEAR)
  const loose = item.runs.length ? item.calls.filter(c => !covered(c)) : item.calls
  if (item.runs.length && !loose.length) return []
  const times = [item.start, ...loose.flatMap(c => [c.time, ...c.tools.flatMap(t => [t.start,t.end])])]
    .filter(Number.isFinite).sort((a,b) => a-b)
  const spans = []
  for (let i = 1; i < times.length; i++) {
    const from = times[i-1], to = times[i]
    if (to === from || to-from >= IDLE_GAP) continue
    if (spans.at(-1)?.to === from) spans.at(-1).to = to
    else spans.push({ from, to })
  }
  // Never the same minute twice: what a recorded run covers is taken out.
  return item.runs.reduce((list,r) => list.flatMap(s => [{ from: s.from, to: Math.min(s.to,r.from) },{ from: Math.max(s.from,r.to), to: s.to }].filter(x => x.to > x.from)),spans)
}

export async function readPrompts(findings = []) {
  const claudeLogs = [], codexLogs = []
  await readClaude(findings,undefined,[],claudeLogs)
  await readCodex(findings,[],codexLogs)
  const all = list()
  claude(claudeLogs,all)
  codex(codexLogs,all)
  const items = [...all.items.values()].filter(i => i.calls.length || i.runs.length)
  for (const item of items) {
    item.calls.sort((a,b) => a.time-b.time)
    item.runs.sort((a,b) => a.from-b.from)
    item.model = item.calls[0]?.model
    item.start ??= Math.min(...item.calls.map(c => c.time), ...item.runs.map(r => r.from))
    item.estimate = estimate(item)
  }
  return items.sort((a,b) => b.start-a.start)
}
