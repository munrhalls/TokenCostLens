// What --json prints: a short form of what build() returns. The totals hold every call with a cost, as in tcl all.
// No prompt text, no conversation titles, no full paths: an agent that reads this sends it to its provider.
import { build, everyCall, pricedCalls, sum } from '../costs/costs.mjs'
import { list, refresh } from '../costs/prices.mjs'
import { collect } from '../read/traces.mjs'
import { folderName } from '../costs/words.mjs'

// Each folder with all its calls that have a cost, also those without a readable prompt.
function projectsOf(priced) {
  const folders = new Map()
  for (const c of priced) folders.has(c.cwd) ? folders.get(c.cwd).push(c) : folders.set(c.cwd, [c])
  return [...folders]
    .map(([cwd, l]) => ({
      name: folderName(cwd),
      total: sum(l.flatMap(pricedCalls), c => c.cost),
      conversations: l.filter(c => c.calls.length).length,
    }))
    .sort((a, b) => b.total - a.total)
}

export function summary({ claude, codex }) {
  const side = s => {
    const i = s.incomplete,
      project = new Map(s.projects.flatMap(p => p.conversations.map(c => [c.id, p.name])))
    return {
      found: s.found,
      total: sum(everyCall(s), c => c.cost),
      incomplete: {
        total: sum(i.noCall, x => x.cost),
        noCall: i.noCall.length,
        noPrompt: i.noPrompt.length,
        noPrice: i.noPrice.length,
        damaged: i.damaged.length,
      },
      projects: projectsOf(s.priced).slice(0, 5),
      conversations: s.conversations.slice(0, 5).map(c => {
        const top = c.calls.reduce((a, b) => (b.cost > a.cost ? b : a))
        return {
          id: c.id,
          project: project.get(c.id),
          total: c.total,
          calls: c.calls.length,
          mostExpensiveCall: { number: top.number, model: top.model, cost: top.cost },
        }
      }),
      jumps: s.jumps.slice(0, 5).map(c => ({
        conversation: c.conversation,
        project: project.get(c.conversation),
        call: c.number,
        model: c.model,
        from: c.before.cost,
        cost: c.cost,
      })),
    }
  }
  return { unit: 'USD at API list price, not a bill', pricesChecked: list.checked, claude: side(claude), codex: side(codex) }
}

export async function printJson() {
  await refresh()
  const records = await collect(files => console.error('Reading ' + files + ' traces'))
  console.log(JSON.stringify(summary(build(records))))
}
