// The groups a total is shown in: models, thinking levels and kinds of cost, with their names, order and colours. No page access.
import { pricedCalls, turnOf } from './costs.mjs'
import { kindName, partsOf } from './kinds.mjs'
import { TOOLS } from './words.mjs'

const sum = l => l.reduce((a, b) => a + b, 0)
// `split`: dollars by model, then by kind of cost. `has` chooses the models.
export const costOf = (split, has) =>
  sum(
    Object.entries(split)
      .filter(([k]) => has(k))
      .map(([, kinds]) => sum(Object.values(kinds))),
  )

// Up to three groups: Opus, Sonnet and Haiku, or the biggest two and the rest when there are more. A family without a name here is Other. `label` is the colour of the name beside the pie.
export function claudeModels(split) {
  const all = [
    { name: 'Opus', color: TOOLS.claude.color, has: m => /opus/.test(m) },
    { name: 'Sonnet', color: '#54200b', has: m => /sonnet/.test(m) },
    { name: 'Haiku', color: '#dd8058', label: '#b4532c', has: m => /haiku/.test(m) },
    { name: 'Fable', color: '#7a6a62', has: m => /fable/.test(m) },
    { name: 'Mythos', color: '#4b5a5e', has: m => /mythos/.test(m) },
    { name: 'Other', color: '#8c8c8c', has: m => !/opus|sonnet|haiku|fable|mythos/.test(m) },
  ]
  const used = all
    .map(m => [m, costOf(split, m.has)])
    .filter(([, v]) => v)
    .sort((a, b) => b[1] - a[1])
    .map(([m]) => m)
  if (!used.some(m => all.indexOf(m) > 2)) return all.slice(0, 3)
  if (used.length < 4) return used
  const top = used.filter(m => m.name !== 'Other').slice(0, 2)
  return [...top, { name: 'Other', color: '#dd8058', label: '#b4532c', has: m => !top.some(t => t.has(m)) }]
}
// gpt-6.3-astra is Astra, gpt-5.4 is GPT-5.4.
export const codexName = model => {
  const short = model.replace(/^gpt-[\d.]+-/, '').replace(/[^\w.-]/g, '')
  return short.startsWith('gpt') ? short.toUpperCase() : short.charAt(0).toUpperCase() + short.slice(1)
}
// Codex's models by family, as Claude's are. Up to three, or the biggest two and the rest.
const BLUES = [TOOLS.codex.color, '#6f7fc0', '#b9c2e3']
export function codexFamilies(split) {
  const names = [...new Set(Object.keys(split).map(codexName))].map(name => ({ name, has: m => codexName(m) === name }))
  const all = names.sort((a, b) => costOf(split, b.has) - costOf(split, a.has)),
    top = all.slice(0, 2)
  return (all.length > 3 ? [...top, { name: 'Other', has: m => !top.some(f => f.has(m)) }] : all).map((f, i) => ({ ...f, color: BLUES[i] }))
}

export const LEVELS = {
  persistent: 'Persistent',
  ultra: 'Ultra',
  max: 'Max',
  xhigh: 'Extra high',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  minimal: 'Minimal',
  none: 'None',
}

// A row: its name, then the kinds of cost in it.
const rowsOf = (tool, kinds) => kinds.map(k => [kindName(k, tool), ...partsOf(k)])
export const ROWS = {
  claude: rowsOf('claude', ['write', 'output', 'read', 'exp1h', 'input', 'exp5m']),
  codex: rowsOf('codex', ['read', 'input', 'resent', 'output', 'write']),
}

// The prompts of a conversation, oldest first, each with its calls. `done`: the newest one that is answered, `waiting`: a newer one that isn't.
export function promptsOf(side, session, file) {
  const files = side.priced.filter(c => (c.session || c.id) === session)
  // Calls without a price too: they can be the newest prompt, or a part of it.
  const every = [...files.flatMap(pricedCalls), ...side.incomplete.noPrice.filter(c => c.session === session)].sort(
      (a, b) => a.time - b.time,
    ),
    turns = new Map()
  for (const c of every) {
    const k = turnOf(c)
    if (k) turns.has(k) ? turns.get(k).push(c) : turns.set(k, [c])
  }
  // The prompts somebody typed. In a conversation a script started, all of them.
  const main = calls => calls.filter(c => c.file === file),
    typed = [...turns.values()].filter(l => main(l).some(c => c.prompt?.from === 'you'))
  const asked = typed.length ? typed : [...turns.values()].filter(l => main(l).length)
  const newest = asked.at(-1),
    waiting = newest && ['', 'tool_use', 'pause_turn'].includes(main(newest).at(-1).stop ?? '') ? newest : null
  return { files, every, main, asked, waiting, done: asked.at(waiting ? -2 : -1) }
}
