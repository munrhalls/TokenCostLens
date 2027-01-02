// The Compare page as text: tcl compare, and tcl compare today, week or month. Every amount comes from the code behind that page.
import { pricedCalls } from '../costs/costs.mjs'
import { built, unpricedWords } from '../costs/overview/data.mjs'
import {
  before,
  compare,
  difference,
  hour,
  label,
  made,
  measure,
  named,
  parts,
  period,
  short,
  typed,
  wholeSince,
} from '../costs/trends/trends-data.mjs'
import { dollars, pct } from '../costs/units/amounts.mjs'
import { many, n, TOOLS } from '../costs/words.mjs'
import { refresh } from '../costs/prices.mjs'
import { changedSince, claudeKept } from '../read/traces.mjs'
import { barOf, bold, CODE, cut, day, dim, NO_CALLS, notes, paint, read, ruler, unreadNote } from './print.mjs'

const KINDS = ['day', 'week', 'month'],
  NAME = 23,
  sum = l => l.reduce((a, b) => a + b, 0)
const money = v => (v == null ? '–' : dollars(v))
const DOLLARS = { of: dollars }

// Each tool with its calls, and the time of the first one.
function sidesOf(records, now, kept) {
  return Object.entries(built(records)).map(([tool, s]) => {
    const every = s.priced.flatMap(pricedCalls),
      calls = every.filter(c => c.time),
      prompts = typed(every)
    return {
      tool,
      incomplete: s.incomplete,
      d: {
        first: calls.reduce((t, c) => Math.min(t, c.time), Infinity),
        whole: wholeSince(tool, now, kept),
        at: (from, to) => measure(tool, calls, prompts, from, to),
      },
    }
  })
}
const missing = (c, first) =>
  c.b ? '' : first >= c.prev.to ? 'no logs' : (c.since > first ? 'logs kept from ' : 'no logs before ') + short(c.since)

// The three periods, each on one line: the amount now, the one before, and how much that is more or less.
function overview({ tool, d }, all, now) {
  const row = (name, x, y, change, rest) =>
    ('  ' + name).padEnd(18) + x.padStart(10) + y.padStart(11) + (rest ? '   ' + change.padEnd(17) + dim(rest) : '')
  const table = (title, last, value, rest) => [
    '',
    bold(row(title, 'Now', 'Before', '', last)),
    ...all.map(c =>
      row(
        '  ' + named(c.p),
        money(value(c.a)),
        c.b ? money(value(c.b)) : '–',
        difference(value(c.a), c.b && value(c.b)),
        missing(c, d.first) || rest(c),
      ),
    ),
  ]
  return [
    '',
    bold(paint(CODE[tool], TOOLS[tool].name)),
    ...table(
      'Total cost',
      'Compared with',
      m => m.cost,
      c => before(c.p, now),
    ).slice(1),
    ...table(
      'Cost per prompt',
      'Prompts',
      m => m.each,
      c => `${n(c.a.prompts)} vs ${n(c.b.prompts)}`,
    ),
  ]
}

// One period: its two amounts, then the same total split four ways.
function detail({ tool, d }, { p, prev, until, since, a, b }) {
  const cell = (v, of, t, wide) => v.padStart(wide) + (t ? pct(of, t) : '').padStart(7),
    was = f => (b ? f() : '')
  const row = (name, x, y, rest = '') => (('  ' + name).padEnd(NAME) + x + y.padEnd(18) + '  ' + rest).trimEnd()
  const plain = (name, x, y, rest) =>
    row(
      name,
      x.padStart(10).padEnd(17),
      was(() => y.padStart(11)),
      rest,
    )
  const list = (title, rows) =>
    rows.length
      ? [
          '',
          bold('  ' + title),
          ...rows.map(r =>
            row(
              '  ' + cut(r.name, NAME - 5),
              cell(dollars(r.v), r.v, a.cost, 10),
              was(() => cell(dollars(r.was), r.was, b.cost, 11)),
              r.v > 0 ? barOf(CODE[tool], r.v / a.cost) : '',
            ),
          ),
        ]
      : []
  // The time before is cut at the point it is compared up to, so that these rows add up to its total too.
  const mine = parts(p),
    theirs = parts(prev).filter(x => x.from < until),
    cost = (x, end) => (x ? d.at(x.from, Math.min(x.to, end)).cost : 0)
  const when = Array.from({ length: Math.max(mine.length, theirs.length) }, (_, i) => ({
    name: p.kind === 'day' ? `${hour(mine[i].from)} – ${hour(mine[i].to)}` : label(p.kind, mine[i] ?? theirs[i]),
    v: cost(mine[i], p.to),
    was: b ? cost(theirs[i], until) : 0,
  })).filter(x => x.v > 0 || x.was > 0)
  const { models, efforts, sorts } = made(tool, a, b),
    split = [
      ['Model', models],
      ['Thinking effort', efforts],
      ['Cache and output', sorts],
      [{ day: 'Time of day', week: 'Day', month: 'Days of the month' }[p.kind], when],
    ]
  return [
    '',
    bold(paint(CODE[tool], TOOLS[tool].name.padEnd(NAME))) + bold(plain('', 'Now', 'Before').slice(NAME)),
    plain(
      'Total cost',
      dollars(a.cost),
      was(() => dollars(b.cost)),
      b ? difference(a.cost, b.cost) : dim(missing({ b, prev, since }, d.first)),
    ),
    plain(
      'Cost per prompt',
      money(a.each),
      was(() => money(b.each)),
      b ? difference(a.each, b.each) : '',
    ),
    plain(
      'Prompts',
      n(a.prompts),
      was(() => n(b.prompts)),
    ),
    plain(
      'Calls',
      n(a.calls),
      was(() => n(b.calls)),
    ),
    // Without calls there is nothing to take apart yet.
    ...(a.calls ? split.flatMap(([title, rows]) => list(title, rows)) : []),
  ]
}

export function compared(kind, records, now, kept) {
  const kinds = kind ? [kind] : KINDS,
    sides = sidesOf(records, now, kept).map(s => ({ ...s, all: kinds.map(k => compare(k, now, 0, s.d)) }))
  const used = sides.filter(s => s.all.some(c => c.a.calls || c.b?.calls)),
    p = period(kind ?? 'day', now, 0),
    from = Math.min(...kinds.map(k => period(k, now, 0).from))
  const title = bold(kind ? `${named(p)} vs ${before(p, now)}` : 'More or less than before?') + dim(`  ${day(now)}. ${ruler([DOLLARS])}`)
  // Without any cost, the sentence that says so covers the period before too, and so do these notes.
  const since = used.length ? from : period(kinds.at(-1), now, 1).from
  const last = notes(
    sides
      .flatMap(({ tool, incomplete: i }) => {
        const unpriced = i.noPrice.filter(c => c.time >= since),
          noCall = i.noCall.filter(x => x.time >= since),
          gone = sum(noCall.map(x => x.cost)),
          where = `${TOOLS[tool].name} since ${day(since)}`
        return [
          unpriced.length && `Not priced: ${unpricedWords(unpriced)}, ${where}.`,
          gone > 0 && `Not counted: up to ${dollars(gone)} ${NO_CALLS(noCall)}, ${where}.`,
          unreadNote(tool, i.damaged.filter(x => x.unread && x.time >= since).length),
        ]
      })
      .concat(!kind && used.length && 'What it is made of: add today, week or month, as in tcl compare week.'),
  )
  if (!used.length) return [title, `No Claude Code or Codex costs since ${day(since)}.`, ...(last.length ? ['', ...last] : [])]
  return [title, ...used.flatMap(s => (kind ? detail(s, s.all[0]) : overview(s, s.all, now))), ...(last.length ? ['', ...last] : [])]
}

export async function print(kind) {
  const now = Date.now(),
    newest = refresh(),
    from = period(kind ?? 'month', now, 1).from,
    older = new Set()
  let records = await read(files => {
    const chosen = changedSince(from)(files),
      kept = new Set(chosen)
    for (const f of files) if (!kept.has(f)) older.add(f.tool)
    return chosen
  })
  // Only a call made before the earlier period shows that the traces hold all of it. If none was read yet, the older files may have one.
  if ([...older].some(tool => !records.some(r => r.tool === tool && r.calls.some(c => c.time < from)))) records = await read()
  await newest
  console.log(compared(kind, records, now, claudeKept()).join('\n'))
}
