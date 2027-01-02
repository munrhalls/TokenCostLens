// Reads both official price pages and adds what changed to the list: node .github/read-prices.mjs <prices.json>
// Anything unexpected on a page stops it with an error and the list stays as it is: GitHub then mails the owner.
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { FAST_TIMES, KINDS, LONG, LONG_HAIKU } from '../costs/costs.mjs'
import { valid } from '../costs/prices.mjs'

const PAGES = {
  claude: 'https://platform.claude.com/docs/en/about-claude/pricing.md',
  codex: 'https://developers.openai.com/api/docs/pricing.md',
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// The rows under the one table with this first line, after `mark` in the text.
function table(page, mark, head) {
  const at = page.indexOf(mark)
  if (at < 0) throw Error('Not on the page: ' + mark)
  const lines = page.slice(at).split('\n'),
    first = lines.findIndex(l => l.trim() === head)
  if (first < 0) throw Error('No table with the columns ' + head)
  const rows = []
  for (const l of lines.slice(first + 2)) {
    if (!l.startsWith('|')) break
    rows.push(
      l
        .split('|')
        .slice(1, -1)
        .map(c => c.trim()),
    )
  }
  if (rows.some(r => r.length !== head.split('|').length - 2)) throw Error('A row is cut off under ' + head)
  return rows
}
function dollars(cell) {
  if (cell === '-') return null
  const m = cell.match(/^\$(\d+(?:\.\d+)?)(?: (?:USD )?\/ MTok)?(?:<sup>\d+<\/sup>)?$/)
  if (!m) throw Error('Not a price: ' + cell)
  return Number(m[1])
}
// The app multiplies for fast mode and long prompts. A page that says something else needs new code, not a new number.
const times = (rates, by, real, what) => {
  if (
    rates.some(
      (r, i) => real[i] !== undefined && (r === null ? real[i] !== null : real[i] === null || Math.abs(r * by[i] - real[i]) > 1e-9),
    )
  )
    throw Error(what + ' no longer follows the app’s rule')
}
const put = (found, name, row) => {
  if (found.has(name)) throw Error(name + ' is listed twice')
  found.set(name, row)
}

export function readClaude(page) {
  const found = new Map(),
    id = cell => {
      const name = cell.replace(/ \(.*\)$/, '')
      if (!/^Claude [A-Z][a-z]+ \d+(\.\d+)?$/.test(name)) throw Error('Not a model: ' + cell)
      return name.toLowerCase().replace(/[ .]/g, '-')
    }
  for (const [model, ...cells] of table(
    page,
    '## Model pricing',
    '| Model | Base input tokens | 5m cache writes | 1h cache writes | Cache hits and refreshes | Output tokens |',
  )) {
    const name = id(model),
      [input, w5, w1, read, output] = cells.map(dollars),
      rates = [read, w5, w1, input, output]
    if (rates.includes(null)) throw Error('A price is missing: ' + name)
    const prompts = model.match(/\(for prompts (.*)\)$/)?.[1]
    const limit = `${LONG_HAIKU.over.toLocaleString('en-US')} tokens`
    if (prompts && (name !== 'claude-haiku-5-5' || ![`up to ${limit}`, `over ${limit}`].includes(prompts)))
      throw Error('A new price for some prompts: ' + model)
    if (prompts?.startsWith('over'))
      times(
        found.get(name).rates,
        KINDS.map(() => LONG_HAIKU.times),
        rates,
        model,
      )
    else put(found, name, { rates })
  }
  for (const [model, input, output] of table(page, '### Fast mode pricing', '| Model | Input | Output |')) {
    const row = found.get(id(model))
    times(
      row.rates,
      KINDS.map(() => FAST_TIMES),
      [undefined, undefined, undefined, dollars(input), dollars(output)],
      'Fast mode of ' + model,
    )
    row.fast = true
  }
  return found
}

export function readOpenai(page) {
  const found = new Map(),
    order = ([input, output, read, w30 = null, w12 = null]) => [read, w30, w12, input, output]
  // long: true: a price for prompts over 272,000 tokens. false: none is published for them. Left out: the price is the same.
  const long = (name, rates) => {
    const row = found.get(name)
    row.long = rates.some(r => r !== null)
    if (row.long) times(row.rates, LONG.times, rates, 'Long prompts of ' + name)
  }
  const text = '### Standard pricing data'
  for (const [model, ...cells] of table(
    page,
    text,
    '| Model | Short context input | Short context output | Short context cached input | Short context 30m write | Short context 12h write | Long context input | Long context output | Long context cached input | Long context 30m write | Long context 12h write |',
  )) {
    const name = model.replace(' (<272K context length)', ''),
      rates = cells.map(dollars)
    put(found, name, { rates: order(rates.slice(0, 5)) })
    long(name, order(rates.slice(5)))
  }
  for (const [name, ...cells] of table(page, text, '| Model | Input | Output | Cached input |'))
    put(found, name, { rates: order(cells.map(dollars)) })
  for (const [, model, ...cells] of table(
    page,
    '<a id="specialized-models"></a>',
    '| Category | Model | Input | Output | Cached input | 30m write | 12h write |',
  )) {
    if (!/^(gpt|chat)-/.test(model)) continue // embeddings and moderation
    const [, name, which] = model.match(/^(\S+)(?: \((short|long) context\))?$/) ?? [],
      rates = order(cells.map(dollars))
    if (which === 'long') long(name, rates)
    else put(found, name, { rates })
  }
  for (const [name, { rates }] of found)
    if (!/^(gpt|chat)-[\w.-]+$/.test(name) || rates[3] === null || rates[4] === null) throw Error('Not a model with a price: ' + name)
  return found
}

// Adds a row for each new model and each changed price, dated now. Returns what changed. A model that left the page keeps its rows.
export function update(list, pages, now) {
  const changes = [],
    before = structuredClone(list.models)
  for (const [tool, found] of Object.entries(pages)) {
    const known = Object.keys(list.models).filter(n => n.startsWith('claude') === (tool === 'claude'))
    if (known.filter(n => found.has(n)).length < known.length / 2) throw Error('Most models are missing from the page: ' + PAGES[tool])
    for (const [name, row] of found) {
      const rows = list.models[name],
        last = rows?.at(-1)
      if (last && same([last.rates, last.fast, last.long], [row.rates, row.fast, row.long])) continue
      last?.rates.forEach((old, i) => {
        const now = row.rates[i]
        if (old !== null && (now === null || now > old * 4 || now < old / 4))
          throw Error(`${name}: ${old} became ${now}. If that is right, add it to the list by hand.`)
      })
      ;(list.models[name] ??= []).push({ read: now, ...row })
      changes.push(name)
    }
  }
  list.checked = now
  // The one thing that must never happen: a price that earlier calls were given is gone or different.
  for (const [name, rows] of Object.entries(before))
    if (!same(list.models[name]?.slice(0, rows.length), rows)) throw Error('An earlier price changed: ' + name)
  if (!valid(list)) throw Error('The new list is not valid')
  return changes
}

export const print = l =>
  `{\n"checked": ${JSON.stringify(l.checked)},\n"models": {\n${Object.entries(l.models)
    .map(([n, rows]) => JSON.stringify(n) + ': ' + JSON.stringify(rows))
    .join(',\n')}\n}\n}\n`

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const file = process.argv[2],
    list = JSON.parse(fs.readFileSync(file, 'utf8'))
  const get = async url => {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) })
    if (!r.ok) throw Error(r.status + ' ' + url)
    return r.text()
  }
  const [claude, codex] = await Promise.all([get(PAGES.claude), get(PAGES.codex)])
  const changes = update(list, { claude: readClaude(claude), codex: readOpenai(codex) }, new Date().toISOString())
  fs.writeFileSync(file, print(list))
  console.log(changes.length ? 'New prices: ' + changes.join(', ') : 'Prices checked, no change')
}
