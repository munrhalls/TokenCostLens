// The costs as text in the terminal: tcl today, last and so on. Every amount comes from the code behind the Costs page.
import { pricedCalls, sum, turnOf } from '../costs/costs.mjs'
import { built, overview, unpricedWords } from '../costs/overview/data.mjs'
import { kinds } from '../costs/kinds.mjs'
import { codexQuota, convert, quotaOf } from '../costs/units/quota.mjs'
import { dollars, number } from '../costs/units/amounts.mjs'
import { folderName, many, TOOLS } from '../costs/words.mjs'
import { list as prices, refresh } from '../costs/prices.mjs'
import { changedSince, claudePlan, collect, nameOf, talkOf } from '../read/traces.mjs'

export const CODE = { claude: '38;5;173', codex: '38;5;75' } // the colour of each tool in a terminal
const KINDS = [
  ['Output', 'output'],
  ['Cache write', 'write'],
  ['Cache rewrite', 'exp5m', 'exp1h'],
  ['Cache read', 'read'],
  ['Input', 'input'],
  ['Re-sent input', 'resent'],
  ['Web search', 'search'],
]
const NAME = 26,
  AMOUNT = 12
const colour = !process.env.NO_COLOR && process.stdout.isTTY
export const paint = (code, s) => (colour && s ? `\x1b[${code}m${s}\x1b[0m` : s),
  bold = s => paint(1, s),
  dim = s => paint(2, s)
// Names and prompts are other people's text: without control characters they can't steer the terminal.
const clean = s =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .trim()
export const cut = (s, n) => {
  const all = [...clean(s)]
  return all.length > n
    ? all
        .slice(0, n - 1)
        .join('')
        .trimEnd() + '…'
    : all.join('')
}
export const day = (t, more) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...more })
const row = (name, amount, rest = '') => (name.padEnd(NAME) + amount.padStart(AMOUNT) + (rest && '  ' + rest)).trimEnd()

// The same days as on the page: `to` is not in it any more.
export function sliceOf(period, now) {
  const d = new Date(now),
    at = (month, date) => new Date(d.getFullYear(), month, date).getTime(),
    m = d.getMonth(),
    n = d.getDate()
  return period === 'all'
    ? null
    : { from: period === 'today' ? at(m, n) : period === 'week' ? at(m, n - ((d.getDay() + 6) % 7)) : at(m, 1), to: at(m, n + 1) }
}

export async function read(pick) {
  const show = process.stderr.isTTY,
    records = await collect(files => {
      if (show && files > 300) process.stderr.write('Reading ' + many(files, 'trace') + '…')
    }, pick)
  if (show) process.stderr.write('\r\x1b[K')
  return records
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

// The conversation this runs in, else the newest one that somebody typed in. For last, the newest one with an answer.
async function current(name) {
  const ids = [process.env.CLAUDE_CODE_SESSION_ID, process.env.CODEX_THREAD_ID].filter(Boolean)
  for (const id of ids) {
    const [r] = await read(files => files.filter(f => nameOf(f) === id || (f.tool === 'codex' && nameOf(f).endsWith(id))))
    if (r?.calls.length) return { r, sure: true }
  }
  let files
  await read(all => {
    files = all.filter(f => talkOf(f) === nameOf(f))
    return []
  })
  let unanswered
  // Each batch is twice the one before: scripts can leave hundreds of newer conversations, and every read has to start its workers.
  for (let from = 0, size = 4; from < files.length; from += size, size *= 2) {
    const batch = files.slice(from, from + size),
      records = new Map((await read(() => batch)).map(r => [r.file, r]))
    for (const { file } of batch) {
      const r = records.get(file)
      if (!r.calls.length || !r.prompts.some(p => p.from === 'you')) continue
      if (name !== 'last' || promptsOf(built([r])[r.tool], r.session || nameOf(r), r.file).done)
        return { r, sure: false, skipped: !!unanswered }
      unanswered ??= { r, sure: false }
    }
  }
  return unanswered
}

// How the amounts of each tool are written, why a tool has no quota units, and the `sides` in those units.
function units(records, sides, quota) {
  const plain = { of: dollars, range: () => '' },
    how = { claude: plain, codex: plain, why: {}, sides }
  if (!quota) return how
  const found = {
    claude: [
      quotaOf(
        sides.claude,
        records.flatMap(r => r.hits ?? []),
        claudePlan(),
      ),
      'No quota units for Claude Code yet: no 5-hour limit hit in your traces.',
    ],
    codex: [
      codexQuota(
        sides.codex,
        records.flatMap(r => r.readings ?? []),
      ),
      'No quota units for Codex yet: too few 5-hour windows in your traces.',
    ],
  }
  for (const [tool, [units, why]] of Object.entries(found)) {
    if (!units) {
      how.why[tool] = why
      continue
    }
    how.sides = { ...how.sides, [tool]: convert(sides[tool], units) }
    how[tool] = {
      quota,
      of: v => number(v) + (number(v) === '1.00' ? ' unit' : ' units'),
      range: v => (v ? `(${number(v * units.low)}–${number(v * units.high)})` : ''),
    }
  }
  return how
}

// A share of the total, 20 blocks for all of it.
export const barOf = (code, share) => paint(code, share < 0.025 ? '▏' : '█'.repeat(Math.round(share * 20)))
export const ruler = used =>
  [used.some(h => h.quota) && '1 unit = 1% of a 5-hour window', used.some(h => !h.quota) && 'API list price, not your bill']
    .filter(Boolean)
    .join('. ')
export const notes = lines =>
  lines
    .concat(prices.fresh ? [] : 'Offline: prices of ' + day(prices.checked) + '.')
    .filter(Boolean)
    .map(dim)
// Claude Code's own total may hold calls that are in the traces but have no price here.
export const NO_CALLS = noCall => 'with no calls in the traces' + (noCall.some(x => x.unpriced) ? ', or no price' : '')
const lost = (noCall, how, slice) => {
  const cost = sum(noCall, x => x.cost)
  return cost > 0 && `Not counted: ${slice ? 'up to ' : ''}${how.of(cost)} ${NO_CALLS(noCall)}.`
}

export function period(name, records, now, quota) {
  const slice = sliceOf(name, now),
    how = units(records, built(records), quota),
    { sides } = how,
    all = overview(records, slice, sides)
  const used = Object.keys(TOOLS).filter(t => all[t].calls.length || all[t].unpriced),
    room = used.length > 1 ? 3 : 6
  // All time starts at the first call, also when no call has a price.
  const from =
      slice?.from ??
      used.flatMap(t => [all[t].start, ...sides[t].incomplete.noPrice.map(c => c.time ?? Infinity)]).reduce((a, b) => Math.min(a, b), now),
    year = new Date(from).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }
  const title = { today: 'Today', week: 'This week', month: 'This month', all: 'All time' }[name]
  if (!used.length) return [bold(title), `No Claude Code or Codex costs${slice ? ' since ' + day(from) : ' in your traces'}.`]
  const out = [bold(title) + dim(`  ${name === 'today' ? day(now) : day(from, year) + ' – ' + day(now)}. ${ruler(used.map(t => how[t]))}`)]
  for (const t of used) {
    const { total, projects } = all[t],
      h = how[t],
      { name: label } = TOOLS[t],
      code = CODE[t]
    // The page lists 25 projects, so the rest is what is left of the total.
    const shown = projects.length > room ? projects.slice(0, room - 1) : projects,
      rest = total - sum(shown, p => p.cost)
    const bar = v => barOf(code, v / total)
    out.push('', bold(paint(code, label.padEnd(NAME)) + bold(h.of(total).padStart(AMOUNT))) + (h.range(total) && '  ' + h.range(total)))
    if (total > 0) for (const p of shown) out.push(row('  ' + cut(p.name, NAME - 4), h.of(p.cost), bar(p.cost)))
    if (projects.length > room) out.push(row('  Other projects', h.of(rest), bar(rest)))
  }
  const last = notes(
    used.flatMap(t => [
      how.why[t],
      all[t].unpriced && `${TOOLS[t].name}: ${all[t].unpriced}.`,
      lost(
        sides[t].incomplete.noCall.filter(x => !slice || x.time >= slice.from),
        how[t],
        slice,
      ),
    ]),
  )
  return last.length ? [...out, '', ...last] : out
}

export function conversation(name, records, { r, sure, skipped }, now, quota) {
  const tool = r.tool,
    how = units(records, built(records), quota),
    { sides } = how,
    h = how[tool],
    session = r.session || nameOf(r)
  const { files, every, main, asked, waiting: newest, done } = promptsOf(sides[tool], session, r.file),
    cost = l => sum(l, c => c.cost)
  const waiting = name === 'last' && newest,
    calls = name === 'chat' ? every : done
  if (!calls?.length)
    return [waiting ? 'The first prompt of this conversation isn’t answered yet.' : 'No answered prompt in this conversation.']
  const first = name === 'chat' ? r.start : (main(calls).find(c => c.prompt)?.prompt.time ?? calls[0].time),
    talk = files.find(f => f.file === r.file) ?? files[0] ?? calls[0],
    total = cost(calls)
  const priced = calls.filter(c => c.cost != null),
    unpriced = calls.filter(c => c.cost == null)
  const text = name === 'chat' ? talk.title : `“${cut(main(calls).find(c => c.prompt)?.prompt.text ?? 'No text', 46)}”`
  const at =
    (day(first) === day(now) ? '' : day(first) + ', ') + new Date(first).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  const { name: label } = TOOLS[tool],
    code = CODE[tool],
    project = folderName(r.cwd, 'no folder')
  const parts = priced.map(c => kinds(c, tool)),
    split = KINDS.map(([label, ...keys]) => [label, sum(parts, d => sum(keys, k => d[k]))])
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
  const range = h.range(total),
    gone = quota ? [] : sides[tool].incomplete.noCall.filter(x => every.some(c => c.file === x.file))
  const out = [
    bold(priced.length ? h.of(total) : 'No price yet') + (range && ' ' + range) + '  ' + cut(text, 48),
    [
      paint(code, label),
      cut(project, 20),
      ...(name === 'chat' ? [many(asked.length, 'prompt')] : []),
      ...(priced.length ? [many(priced.length, 'call')] : []),
      (name === 'chat' ? 'since ' : 'at ') + at,
    ].join(', '),
    '',
    ...split.map(([label, v]) => row(label, h.of(v), barOf(code, v / total))),
    ...(split.length ? [''] : []),
  ]
  return [
    ...out,
    ...notes([
      ruler([h]) + '.',
      !sure && (skipped ? 'A newer conversation isn’t answered yet.' : 'This is the newest conversation on this computer.'),
      how.why[tool],
      waiting && `A newer prompt isn’t finished${newest.some(c => c.cost != null) ? `: ${h.of(cost(newest))} so far` : ''}.`,
      unpriced.length && unpricedWords(unpriced) + ' not priced.',
      name === 'chat' && lost(gone, h),
    ]),
  ]
}

export async function print(name, quota) {
  const now = Date.now(),
    newest = refresh(),
    here = ['last', 'chat'].includes(name) ? await current(name) : null
  if (here === undefined) return console.log('No Claude Code or Codex conversation in your traces.')
  // Quota units need every limit hit there was, so then every trace is read.
  const from = quota || name === 'all' ? -Infinity : here ? here.r.start : sliceOf(name, now).from,
    records = await read(changedSince(from))
  await newest
  console.log((here ? conversation(name, records, here, now, quota) : period(name, records, now, quota)).join('\n'))
}
