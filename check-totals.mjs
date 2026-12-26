// Do the totals of totals.mjs agree with each other? Reads the logs in CLAUDE_CONFIG_DIR and CODEX_HOME.
import { readPrompts } from './prompts.mjs'
import { cut, total, buckets, edges, split } from './totals.mjs'

const items = await readPrompts(), all = total(items), wrong = []
const flat = t => ({ dollars: t.dollars, 'cache read': t.parts[0], 'cache write': t.parts[1], 'new input': t.parts[2], output: t.parts[3],
  calls: t.calls, recorded: t.recorded, combined: t.combined, unpriced: t.unpriced })
const add = list => list.reduce((a,t) => Object.fromEntries(Object.entries(flat(t)).map(([k,v]) => [k,(a[k] ?? 0)+v])),{})
const same = (what,got,want) => {
  for (const [k,v] of Object.entries(want)) if (!(Math.abs(got[k]-v) <= 1e-6)) wrong.push(`${what}: ${k} ${got[k]}, not ${v}`)
}

const times = items.flatMap(i => [...i.calls.map(c => c.time), ...[...i.runs,...i.estimate].flatMap(s => [s.from,s.to])])
const from = times.reduce((a,b) => Math.min(a,b)), to = times.reduce((a,b) => Math.max(a,b))+1
const hourEdges = edges(from,to,'hour'), dayEdges = edges(from,to,'day')
const hours = buckets(items,hourEdges), days = buckets(items,dayEdges)
days.forEach((day,n) => same('Hours of '+new Date(dayEdges[n]).toDateString(),add(hours.filter((_,h) => hourEdges[h] >= dayEdges[n] && hourEdges[h] < dayEdges[n+1])),flat(day)))
same('Days of the period',add(days),flat(all))
for (const unit of ['10min','week','month']) same('Sum by '+unit,add(buckets(items,edges(from,to,unit))),flat(all))
same('Prompts and outside',add([total(cut(items,{ kind: 'prompt' })),total(cut(items,{ kind: 'outside' }))]),flat(all))
for (const midnight of dayEdges) same('Cut at '+new Date(midnight).toDateString(),add([total(cut(items,{ to: midnight })),total(cut(items,{ from: midnight }))]),flat(all))
for (const item of items) {
  const t = total([item]), s = split(item)
  same(item.key+' parts',{ dollars: t.parts.reduce((a,b) => a+b) },{ dollars: t.dollars })
  same(item.key+' AI + command',{ recorded: s.ai+s.command },{ recorded: t.recorded })
  if (s.ai < 0) wrong.push(item.key+': AI time below zero')
}

console.log(wrong.length ? wrong.slice(0,20).join('\n')+`\nFAIL: ${wrong.length} differences`
  : `PASS: ${all.prompts} prompts, ${items.length-all.prompts} outside, ${all.calls} calls, $${all.dollars.toFixed(2)}, ${(all.recorded/36e5).toFixed(2)} h recorded, ${(all.combined/36e5).toFixed(2)} h combined`)
process.exit(wrong.length ? 1 : 0)
