// What --json prints: a short form of what build() returns. No sums of its own.
// No prompt text, no conversation titles, no full paths: an agent that reads this sends it to its provider.
import { build } from './costs/costs.mjs'
import { list, refresh } from './costs/prices.mjs'
import { readTraces } from './read/traces.mjs'

export function summary({ claude, codex }) {
  const side = s => {
    const i = s.incomplete, project = new Map(s.projects.flatMap(p => p.conversations.map(c => [c.id, p.name])))
    return {
      found: s.found, total: s.total,
      incomplete: { total: i.total, noCall: i.noCall.length, noPrompt: i.noPrompt.length, noPrice: i.noPrice.length, damaged: i.damaged.length },
      projects: s.projects.slice(0, 5).map(p => ({ name: p.name, total: p.total, conversations: p.conversations.length })),
      conversations: s.conversations.slice(0, 5).map(c => {
        const top = c.calls.reduce((a, b) => b.cost > a.cost ? b : a)
        return { id: c.id, project: project.get(c.id), total: c.total, calls: c.calls.length, mostExpensiveCall: { number: top.number, model: top.model, cost: top.cost } }
      }),
      jumps: s.jumps.slice(0, 5).map(c => ({ conversation: c.conversation, project: project.get(c.conversation), call: c.number, model: c.model, from: c.before.cost, cost: c.cost })),
    }
  }
  return { unit: 'USD at API list price, not a bill', pricesChecked: list.checked, claude: side(claude), codex: side(codex) }
}

export async function printJson() {
  await refresh()
  const records = []
  readTraces(line => {
    const record = JSON.parse(line)
    if (record.files === undefined) records.push(record)
    else console.error('Reading ' + record.files + ' traces')
  }, () => console.log(JSON.stringify(summary(build(records)))))
}
