// Turns the app's records into what the Costs page draws. Every dollar comes from build() in costs.mjs.
import { build, KINDS as TOKENS, pricedCalls, sum, turnOf } from '../costs.mjs'
import { KINDS as NAMES, kinds } from '../kinds.mjs'
import { spikesOf } from './spikes-data.mjs'
import { folderName, lastPart, many } from '../words.mjs'

const KINDS = Object.keys(NAMES)
export const TOP = 25 // how many a list holds
// Codex's own reviewer of approvals. OpenAI lists no price for it.
const isReview = model => model === 'codex-auto-review'
// Calls without a price, counted in words.
export const unpricedWords = calls => many(calls.length, calls.every(c => isReview(c.model)) ? 'reviewer call' : 'call')
// `to` is not in the slice any more. null is all time.
export const within = (slice, t) => !slice || (t >= slice.from && t < slice.to)
const oneLine = s =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
const group = (list, key) => {
  const all = new Map()
  for (const x of list) {
    const k = key(x)
    all.has(k) ? all.get(k).push(x) : all.set(k, [x])
  }
  return all
}

// The kinds of gaps, each with its items, the biggest first: conversations, or single lines when they are damaged.
function gapsOf(tool, { noCall, noPrice, noPrompt, damaged, unread }, talks, built) {
  const tokens = calls => sum(calls, c => sum(TOKENS, k => c.tokens[k]))
  const talkOf = new Map(talks.flatMap(t => t.every.map(c => [c, t]))),
    bySession = new Map(talks.flatMap(t => t.every.map(c => [c.session, t])))
  const most = (l, f) => l.reduce((a, b) => (f(b) > f(a) ? b : a)),
    tiers = noPrice.filter(c => c.tier).length,
    models = [...new Set(noPrice.filter(c => !c.tier).map(c => c.model || 'calls without a model name'))]
  return [
    noCall.length && {
      kind: 'noCall',
      number: noCall.length,
      one: 'conversation',
      cost: sum(noCall, x => x.cost),
      counted: false,
      items: noCall.map(x => ({
        name: oneLine(x.title) || x.title,
        small: folderName(x.cwd) + (x.unpriced ? ` · may include ${many(x.unpriced, 'call')} without a price` : ''),
        cost: x.cost,
        own: x.own,
        file: x.file,
        line: x.line,
      })),
    },
    noPrice.length && {
      kind: 'noPrice',
      number: noPrice.length,
      one: 'call',
      count: tokens(noPrice),
      counted: false,
      models,
      tiers, // how many calls are in a Codex service tier that this app doesn't price, such as fast mode
      reviews: !tiers && models.every(isReview),
      items: [...group(noPrice, c => c.session)]
        .map(([session, l]) => {
          const top = most(l, c => tokens([c])),
            main = l.find(c => c.prompt?.from === 'you') ?? l[0],
            talk = bySession.get(session) ?? { name: oneLine(main.title) || main.title, project: folderName(main.cwd) }
          return {
            name: talk.name,
            small: `${talk.project} · ${many(l.length, 'call')}`,
            calls: l.length,
            count: tokens(l),
            tokens: Object.fromEntries(TOKENS.map(k => [k, sum(l, c => c.tokens[k])])),
            file: top.file,
            line: top.line,
          }
        })
        .sort((a, b) => b.count - a.count),
    },
    noPrompt.length && {
      kind: 'noPrompt',
      number: noPrompt.length,
      one: 'call',
      cost: sum(noPrompt, c => c.cost),
      counted: true,
      items: [...group(noPrompt, c => talkOf.get(c))]
        .map(([t, l]) => ({
          name: t.name,
          small: `${t.project} · ${many(l.length, 'call')}`,
          cost: sum(l, c => c.cost),
          call: built.get(most(l, c => c.cost)),
        }))
        .sort((a, b) => b.cost - a.cost),
    },
    unread.length && {
      kind: 'unread',
      number: unread.length,
      one: 'log',
      counted: false,
      items: unread.map(x => ({ name: lastPart(x.file), small: x.reason, file: x.file })),
    },
    damaged.length && {
      kind: 'damaged',
      number: damaged.length,
      one: 'line',
      counted: false,
      items: damaged.map(x => ({ name: x.reason, small: `${lastPart(x.file)} · line ${x.line}`, file: x.file, line: x.line })),
    },
  ].filter(Boolean)
}

// `slice` { from, to } keeps the calls made in that time. Sums and re-writes are worked out before, so a cut changes no call's cost.
let known = null,
  sides = null
export function built(records) {
  if (known?.records !== records || known.count !== records.length) {
    sides = build(records)
    known = { records, count: records.length }
  }
  return sides
}
// `shown`: the sides to draw, when they are not the dollars of build() but quota units.
export function overview(records, slice, shown = built(records)) {
  const inside = c => within(slice, c.time)
  return Object.fromEntries(
    Object.entries(shown).map(([tool, s]) => {
      const split = calls => {
        const all = {}
        for (const c of calls) {
          const m = (all[c.model] ??= Object.fromEntries(KINDS.map(k => [k, 0]))),
            d = kinds(c, tool)
          for (const k of KINDS) m[k] += d[k]
        }
        return all
      }
      const item = (name, small, calls, open) => ({ name, small, cost: sum(calls, c => c.cost), split: split(calls), open })
      const top = (items, n) => items.sort((a, b) => b.cost - a.cost).slice(0, n)

      // A subagent has a file of its own, but the session of the conversation that started it.
      const everyTalk = [...group(s.priced, c => c.session || c.id).values()].map(files => {
          const main = files.find(f => f.calls.some(c => c.prompt?.from === 'you')) ?? files[0],
            every = files.flatMap(pricedCalls)
          const numbered = [...group(every, turnOf)].filter(([k]) => k).map(([, l], i) => ({ number: i + 1, calls: l.filter(inside) }))
          const calls = every.filter(inside),
            turns = numbered.filter(t => t.calls.length)
          return {
            name: oneLine(main.title) || main.title,
            cwd: main.cwd,
            project: folderName(main.cwd),
            every,
            calls,
            turns,
            asked: numbered.length,
          }
        }),
        talks = everyTalk.filter(t => t.calls.length)
      // What a row of a list opens: its project, or its conversation at the most expensive call.
      const spikes = spikesOf(talks, c => kinds(c, tool)),
        built = new Map(spikes.talks.flatMap(t => t.calls.map(c => [c.raw, c])))
      const at = l => ({ call: built.get(l.reduce((a, b) => (b.cost > a.cost ? b : a))) })
      const calls = talks.flatMap(t => t.calls),
        times = calls.map(c => c.time).filter(Boolean)
      const prompts = talks
        .flatMap(t =>
          t.turns.map(({ calls: l, number }) => {
            const prompt = l.find(c => c.prompt?.from === 'you')?.prompt
            return (
              prompt &&
              item(oneLine(prompt.text) || prompt.text, `${t.name} · turn ${number} of ${t.asked} · ${many(l.length, 'call')}`, l, at(l))
            )
          }),
        )
        .filter(Boolean)
      // The first and last of these have no time, so only all time can show them.
      const noCall = slice ? [] : s.incomplete.noCall,
        // A log that could not be read at all. It was written to last at its time, so it may hold calls of any time before.
        unread = s.incomplete.damaged.filter(x => x.unread && (!slice || x.time >= slice.from)),
        lines = s.incomplete.damaged.filter(x => !x.unread),
        damaged = slice ? [] : lines,
        noPrompt = s.incomplete.noPrompt.filter(inside),
        unpriced = s.incomplete.noPrice.filter(inside)
      return [
        tool,
        {
          total: sum(calls, c => c.cost),
          split: split(calls),
          calls,
          // Dollars by thinking effort, then by model. '' holds the calls whose trace doesn't name one.
          effort: Object.fromEntries([...group(calls, c => c.effort)].map(([level, l]) => [level, split(l)])),
          start: times.reduce((a, b) => Math.min(a, b), Infinity),
          end: times.reduce((a, b) => Math.max(a, b), 0),
          unpriced: unpriced.length && unpricedWords(unpriced) + ' not priced',
          unread: unread.length && many(unread.length, 'log') + ' not read',
          projects: top(
            [...group(talks, t => t.cwd).values()].map(l =>
              item(
                l[0].project,
                many(l.length, 'conversation'),
                l.flatMap(t => t.calls),
                { project: spikes.projects.find(p => p.cwd === l[0].cwd) },
              ),
            ),
            TOP,
          ),
          conversations: top(
            talks.map(t =>
              item(t.name, `${t.project} · ${many(t.turns.length, 'turn')} · ${many(t.calls.length, 'call')}`, t.calls, at(t.calls)),
            ),
            TOP,
          ),
          prompts: top(prompts, TOP),
          spikes,
          // What the traces hold only in part. What the total leaves out comes first.
          incomplete: gapsOf(tool, { noCall, noPrice: unpriced, noPrompt, damaged, unread }, everyTalk, built),
          // These kinds exist, but a chosen time can't show them.
          timeless: slice ? [s.incomplete.noCall.length && 'noCall', lines.length && 'damaged'].filter(Boolean) : [],
        },
      ]
    }),
  )
}

// For nonnegative costs a best hour can start at a call, or end at the range boundary.
// Use elapsed time here, even on days when the clocks change.
export function peakHour(calls, slice, now = Date.now()) {
  const hour = 3600000,
    end = Math.min(now, slice?.to ?? Infinity)
  if (slice && end - slice.from <= hour) return null
  const sorted = calls.filter(c => c.time && c.cost > 0 && c.time < end && (!slice || c.time >= slice.from)).sort((a, b) => a.time - b.time)
  if (!sorted.length || sorted.at(-1).time - sorted[0].time < hour) return null
  let left = 0,
    sum = 0,
    best = null
  for (const c of sorted) {
    sum += c.cost
    while (c.time - sorted[left].time >= hour) sum -= sorted[left++].cost
    if (!best || sum > best.cost + 1e-10) {
      const from = Math.min(sorted[left].time, end - hour)
      best = { from, to: from + hour, cost: sum }
    }
  }
  return best
}

// Compare active local calendar days. Never turn a partial selection into a larger one.
export function peakDay(calls, slice) {
  const days = new Map()
  for (const c of calls) {
    if (!c.time || !(c.cost > 0) || !within(slice, c.time)) continue
    const start = new Date(c.time).setHours(0, 0, 0, 0)
    days.set(start, (days.get(start) ?? 0) + c.cost)
  }
  if (days.size < 2) return null
  let best = null
  for (const [from, cost] of days) {
    const to = new Date(from).setHours(24)
    if (slice && (from < slice.from || to > slice.to)) continue
    if (!best || cost > best.cost || (cost === best.cost && from < best.from)) best = { from, to, cost }
  }
  return best
}
