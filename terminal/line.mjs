// The live line under the input of Claude Code and Codex: how full the context and the limits are, today's cost, and a prompt that costs far more than usual.
// Claude Code stops a line that is slow, so the line itself only prints: the limits it is given, and the amounts that `measure` saved before.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sum } from '../costs/costs.mjs'
import { promptsOf } from '../costs/groups.mjs'
import { built, overview } from '../costs/overview/data.mjs'
import { list as prices, refresh, valid } from '../costs/prices.mjs'
import { sliceOf } from '../costs/trends/trends-data.mjs'
import { dollars } from '../costs/units/amounts.mjs'
import { changedSince, collect, folders, nameOf, talkOf } from '../read/traces.mjs'

export const START = fileURLToPath(new URL('../start.mjs', import.meta.url))
export const HOME = process.env.TOKENCOSTLENS_HOME || path.join(os.homedir(), '.tokencostlens')
const SAVED = path.join(HOME, 'line.json'),
  LOCK = path.join(HOME, 'line.lock')
const SECOND = 1000,
  HOUR = 3600 * SECOND,
  DAY = 24 * HOUR
export const EVERY = 10 // seconds between two looks at the logs, at least
const AVERAGE_DAYS = 7,
  ENOUGH = 20, // prompts, before an average says anything
  HIGH = 5,
  VERY_HIGH = 10 // times the average

export const load = file => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}
// Whole or not at all: another terminal can be reading it.
export function save(file, data) {
  fs.mkdirSync(HOME, { recursive: true, mode: 0o700 })
  const part = file + '.' + process.pid
  fs.writeFileSync(part, JSON.stringify(data), { mode: 0o600 })
  fs.renameSync(part, file)
}

const dayOf = t => new Date(t).toDateString()
// Amounts from another day or from other trace folders are not shown.
const source = () => JSON.stringify(folders())
const saved = now => {
  const s = load(SAVED)
  return s?.day === dayOf(now) && s.source === source() ? s : null
}

// Measuring takes at most a twentieth of one processor core, however long the traces are and however many terminals are open.
const due = (s, now) => !s || Math.abs(now - s.time) >= Math.max(EVERY * SECOND, 20 * s.cpu)
export function amounts(now) {
  const s = saved(now)
  // After tcl line off, a Codex that is still open has no copy to start any more.
  if (due(s, now) && fs.existsSync(START))
    spawn(process.execPath, [START, 'line', 'measure'], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
  return s
}

const typed = calls => calls.find(c => c.prompt?.from === 'you')
const costOf = calls => sum(calls, c => c.cost ?? 0)
// The prompts somebody typed, by conversation. A prompt has the calls of its subagents too, like in `tcl last`.
const asked = (records, sides) =>
  records
    .filter(r => talkOf(r) === nameOf(r))
    .map(r => {
      const { asked, waiting } = promptsOf(sides[r.tool], r.session || nameOf(r), r.file)
      return { r, waiting, prompts: asked.filter(typed) }
    })

export async function measure(now = Date.now()) {
  fs.mkdirSync(HOME, { recursive: true, mode: 0o700 })
  try {
    fs.closeSync(fs.openSync(LOCK, 'wx'))
  } catch {
    // Another one is measuring. If it broke off, a later one takes over.
    try {
      if (Date.now() - fs.statSync(LOCK).mtimeMs > 60 * SECOND) fs.rmSync(LOCK)
    } catch {
      /* it finished just now */
    }
    return
  }
  const old = saved(now),
    quiet = () => {}
  let list = load(SAVED)?.prices
  if (!(Math.abs(now - list?.at) < HOUR) || !valid(list)) {
    await refresh()
    list = { at: now, checked: prices.checked, models: prices.models }
  } else if (Date.parse(list.checked) >= Date.parse(prices.checked)) Object.assign(prices, { checked: list.checked, models: list.models })

  const slice = sliceOf('today', now)
  let newest = 0,
    same = false
  const records = await collect(quiet, files => {
    newest = files[0]?.time ?? 0
    same = old?.newest === newest && old.prices.checked === list.checked
    return same ? [] : changedSince(slice.from)(files)
  })
  const s = { ...old, source: source(), day: dayOf(now), newest, prices: list }
  if (!same) {
    const sides = built(records),
      all = overview(records, slice, sides)
    s.today = { claude: all.claude.total, codex: all.codex.total }
    s.prompts = {}
    for (const { r, waiting, prompts } of asked(records, sides))
      if (prompts.length) s.prompts[idOf(nameOf(r))] = { cost: costOf(prompts.at(-1)), running: prompts.at(-1) === waiting }
  }
  const { user, system } = process.cpuUsage()
  Object.assign(s, { time: Date.now(), cpu: (user + system) / 1000 })
  save(SAVED, s)
  if (!s.average) {
    const from = now - AVERAGE_DAYS * DAY,
      week = await collect(quiet, changedSince(from)),
      costs = { claude: [], codex: [] }
    for (const { r, prompts } of asked(week, built(week)))
      costs[r.tool].push(...prompts.filter(p => typed(p).prompt.time >= from).map(costOf))
    const mean = l => (l.length >= ENOUGH ? sum(l, v => v) / l.length : null)
    save(SAVED, { ...s, average: { claude: mean(costs.claude), codex: mean(costs.codex) } })
  }
  fs.rmSync(LOCK, { force: true })
}
// Codex puts the date before the id in the name of a trace.
const idOf = name => name.slice(-36)

const until = ms => {
  const m = Math.max(1, Math.round(ms / 60000)),
    h = Math.floor(m / 60)
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`
}
// What the line says: two rows of parts. `text` is the whole part, `short` is for a narrow terminal.
export function rows({ tool, session, context, limits }, s, now) {
  const gauge = (name, used, rest = '') => {
    const full = Math.round(Math.min(100, Math.max(0, used)) / 10),
      percent = Math.round(used) + '%'
    return { text: `${name} ${'█'.repeat(full)}${'░'.repeat(10 - full)} ${percent}${rest}`, short: `${name} ${percent}` }
  }
  const first = [
    ...(Number.isFinite(context) ? [gauge('context', context)] : []),
    ...limits
      .filter(l => Number.isFinite(l.used) && !(l.reset <= now))
      .map(l => gauge(l.name, l.used, l.reset ? ' · ' + until(l.reset - now) : '')),
  ]
  const second = [],
    prompt = s?.prompts?.[idOf(session ?? '')],
    times = prompt && s.average?.[tool] ? prompt.cost / s.average[tool] : 0
  if (s?.today) second.push({ text: 'today ' + dollars(s.today[tool]) })
  if (times >= HIGH) {
    const what = `▲ ${prompt.running ? 'this' : 'last'} prompt ${dollars(prompt.cost)}`
    second.push({ text: `${what}, ${Math.floor(times)}x your average`, short: what, tone: times >= VERY_HIGH ? 'red' : 'yellow' })
  }
  return [first, second].filter(r => r.length)
}

const GAP = '   ',
  PAINT = { red: '1;31', yellow: '33' }
// The widest form that fits, without the last parts if it has to be.
function fit(parts, width) {
  const long = l => l.map(p => p.text).join(GAP).length
  if (long(parts) <= width) return parts
  const short = parts.map(p => ({ ...p, text: p.short ?? p.text }))
  while (short.length > 1 && long(short) > width) short.pop()
  return short
}
const ansi = p => `\x1b[${PAINT[p.tone] ?? 2}m${p.text}\x1b[0m`

export const claudeState = d => ({
  tool: 'claude',
  session: d.session_id,
  context: d.context_window?.used_percentage ?? undefined,
  limits: [
    ['5h', d.rate_limits?.five_hour],
    ['week', d.rate_limits?.seven_day],
  ].map(([name, l]) => ({ name, used: l?.used_percentage, reset: l?.resets_at * 1000 })),
})

export function line(now = Date.now()) {
  if (process.stdin.isTTY) return console.log('Claude Code runs this. To see it there: npx tokencostlens line on')
  const text = fs.readFileSync(0, 'utf8')
  let d = {}
  try {
    d = JSON.parse(text) ?? {}
  } catch {
    /* nothing to show but the amounts */
  }
  // The line there was before keeps working, above this one.
  const before = load(path.join(HOME, 'setup.json'))?.claude?.before
  if (before)
    process.stdout.write(
      spawnSync(before, { shell: true, input: text, encoding: 'utf8', timeout: 2000 }).stdout?.replace(/\n*$/, m => (m ? '\n' : '')) ?? '',
    )
  const width = (Number(process.env.COLUMNS) || 120) - 4
  for (const row of rows(claudeState(d), amounts(now), now)) console.log(fit(row, width).map(ansi).join(GAP))
}
