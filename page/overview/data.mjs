// Turns the app's records into what the Costs page draws. Every dollar comes from build() in costs.mjs.
import { build, KINDS as TOKENS, sum } from '../../costs.mjs'
import { spikesOf } from './spikes-data.mjs'

const KINDS = ['read', 'write', 'exp5m', 'exp1h', 'input', 'resent', 'output', 'search']
const many = (v, word) => v.toLocaleString('en-US') + ' ' + word + (v === 1 ? '' : 's')
const oneLine = s => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)
const group = (list, key) => { const all = new Map(); for (const x of list) { const k = key(x); all.has(k) ? all.get(k).push(x) : all.set(k, [x]) } return all }

// One call's dollars by kind. A write is a re-write as far as it stores again what the call before had in the cache,
// when the time between the two is longer than that cache lives. Codex traces name no lifetime: 30 minutes is OpenAI's default
// (https://developers.openai.com/api/docs/guides/prompt-caching). There, input is re-sent as far as the call before had sent it
// and this one didn't read it from the cache. After a compaction or with another model it is not the same text or cache.
function kinds(c, tool) {
  const [read, w5, w1, input, output, search] = c.dollars, written = c.tokens.cacheWrite5m + c.tokens.cacheWrite1h, b = c.before
  const d = { read, write: w5 + w1, exp5m: 0, exp1h: 0, input, resent: 0, output, search }
  if (tool === 'claude' && b && written && c.time && b.time && (c.time - b.time) / 1000 > b.life) {
    const again = d.write * Math.max(0, Math.min(written, b.cached - c.tokens.cacheRead)) / written
    d[b.life === 3600 ? 'exp1h' : 'exp5m'] = again
    d.write -= again
  }
  if (tool === 'codex' && b && b.model === c.model && c.tokens.input && c.time && b.time && c.time - b.time > 1800000 && !c.events?.some(e => /compacted/.test(e.text))) {
    d.resent = input * Math.max(0, Math.min(c.tokens.input, b.cached + b.input - c.tokens.cacheRead)) / c.tokens.input
    d.input -= d.resent
  }
  return d
}

// The kinds of gaps, each with its items, the biggest first: conversations, or single lines when they are damaged.
function gapsOf(tool, { noCall, noPrice, noPrompt, damaged }, talks, built) {
  const place = cwd => cwd.split(/[\\/]/).filter(Boolean).pop() ?? 'No folder in the trace', tokens = calls => sum(calls, c => sum(TOKENS, k => c.tokens[k]))
  const talkOf = new Map(talks.flatMap(t => t.every.map(c => [c, t]))), bySession = new Map(talks.flatMap(t => t.every.map(c => [c.session, t])))
  const most = (l, f) => l.reduce((a, b) => f(b) > f(a) ? b : a), models = [...new Set(noPrice.map(c => c.model || 'calls without a model name'))]
  return [
    noCall.length && { kind: 'noCall', number: noCall.length, one: 'conversation', cost: sum(noCall, x => x.cost), counted: false,
      items: noCall.map(x => ({ name: oneLine(x.title) || x.title, small: place(x.cwd), cost: x.cost, own: x.own, file: x.file, line: x.line })) },
    noPrice.length && { kind: 'noPrice', number: noPrice.length, one: 'call', count: tokens(noPrice), counted: false, models, reviews: models.every(m => m === 'codex-auto-review'),
      items: [...group(noPrice, c => c.session)].map(([session, l]) => {
        const talk = bySession.get(session), top = most(l, c => tokens([c]))
        return { name: talk?.name ?? 'Conversation without a title', small: (talk ? talk.project + ' · ' : '') + many(l.length, 'call'), calls: l.length, count: tokens(l), tokens: Object.fromEntries(TOKENS.map(k => [k, sum(l, c => c.tokens[k])])), file: top.file, line: top.line }
      }).sort((a, b) => b.count - a.count) },
    noPrompt.length && { kind: 'noPrompt', number: noPrompt.length, one: 'call', cost: sum(noPrompt, c => c.cost), counted: true,
      items: [...group(noPrompt, c => talkOf.get(c))].map(([t, l]) => ({ name: t.name, small: `${t.project} · ${many(l.length, 'call')}`, cost: sum(l, c => c.cost), call: built.get(most(l, c => c.cost)) })).sort((a, b) => b.cost - a.cost) },
    damaged.length && { kind: 'damaged', number: damaged.length, one: 'line', counted: false,
      items: damaged.map(x => ({ name: x.reason, small: `${x.file.split(/[\\/]/).pop()} · line ${x.line}`, file: x.file, line: x.line })) },
  ].filter(Boolean)
}

// `slice` { from, to } keeps the calls made in that time. Sums and re-writes are worked out before, so a cut changes no call's cost.
let known = null, sides = null
export function overview(records, slice) {
  const inside = c => !slice || (c.time >= slice.from && c.time < slice.to)
  if (known?.records !== records || known.count !== records.length) { sides = build(records); known = { records, count: records.length } }
  return Object.fromEntries(Object.entries(sides).map(([tool, s]) => {
    const split = calls => {
      const all = {}
      for (const c of calls) { const m = all[c.model] ??= Object.fromEntries(KINDS.map(k => [k, 0])), d = kinds(c, tool); for (const k of KINDS) m[k] += d[k] }
      return all
    }
    const item = (name, small, calls, open) => ({ name, small, cost: sum(calls, c => c.cost), split: split(calls), open })
    const top = (items, n) => items.sort((a, b) => b.cost - a.cost).slice(0, n)

    // A subagent has a file of its own, but the session of the conversation that started it.
    const everyTalk = [...group(s.priced, c => c.session || c.id).values()].map(files => {
      const main = files.find(f => f.calls.some(c => c.prompt?.from === 'you')) ?? files[0], every = files.flatMap(f => [...f.calls, ...f.noPrompt])
      const numbered = [...group(every, c => c.turn || c.prompt || 'none')].filter(([k]) => k !== 'none').map(([, l], i) => ({ number: i + 1, calls: l.filter(inside) }))
      const calls = every.filter(inside), turns = numbered.filter(t => t.calls.length)
      return { name: oneLine(main.title) || main.title, cwd: main.cwd, project: main.cwd.split(/[\\/]/).filter(Boolean).pop() ?? 'No folder in the trace', every, calls, turns, asked: numbered.length }
    }), talks = everyTalk.filter(t => t.calls.length)
    // What a row of a list opens: its project, or its conversation at the most expensive call.
    const spikes = spikesOf(talks, c => kinds(c, tool)), built = new Map(spikes.talks.flatMap(t => t.calls.map(c => [c.raw, c])))
    const at = l => ({ call: built.get(l.reduce((a, b) => b.cost > a.cost ? b : a)) })
    const calls = talks.flatMap(t => t.calls), times = calls.map(c => c.time).filter(Boolean)
    const prompts = talks.flatMap(t => t.turns.map(({ calls: l, number }) => {
      const prompt = l.find(c => c.prompt?.from === 'you')?.prompt
      return prompt && item(oneLine(prompt.text) || prompt.text, `${t.name} · turn ${number} of ${t.asked} · ${many(l.length, 'call')}`, l, at(l))
    })).filter(Boolean)
    // The first and last of these have no time, so only all time can show them.
    const noCall = slice ? [] : s.incomplete.noCall, damaged = slice ? [] : s.incomplete.damaged, noPrompt = s.incomplete.noPrompt.filter(inside), unpriced = s.incomplete.noPrice.filter(inside)
    return [tool, {
      total: sum(calls, c => c.cost), split: split(calls), calls,
      // Dollars by thinking effort, then by model. '' holds the calls whose trace doesn't name one.
      effort: Object.fromEntries([...group(calls, c => c.effort)].map(([level, l]) => [level, split(l)])),
      start: times.reduce((a, b) => Math.min(a, b), Infinity), end: times.reduce((a, b) => Math.max(a, b), 0),
      unpriced: unpriced.length && many(unpriced.length, unpriced.every(c => c.model === 'codex-auto-review') ? 'reviewer call' : 'call') + ' not priced',
      projects: top([...group(talks, t => t.cwd).values()].map(l => item(l[0].project, many(l.length, 'conversation'), l.flatMap(t => t.calls), { project: spikes.projects.find(p => p.cwd === l[0].cwd) })), 25),
      conversations: top(talks.map(t => item(t.name, `${t.project} · ${many(t.turns.length, 'turn')} · ${many(t.calls.length, 'call')}`, t.calls, at(t.calls))), 25),
      prompts: top(prompts, 25),
      spikes,
      // What the traces hold only in part. What the total leaves out comes first.
      incomplete: gapsOf(tool, { noCall, noPrice: unpriced, noPrompt, damaged }, everyTalk, built),
      // These kinds exist, but a chosen time can't show them.
      timeless: slice ? ['noCall', 'damaged'].filter(k => s.incomplete[k].length) : [],
    }]
  }))
}

// For nonnegative costs a best hour can start at a call, or end at the range boundary.
// Use elapsed time here, even on days when the clocks change.
export function peakHour(calls, slice, now = Date.now()) {
  const hour = 3600000, end = Math.min(now, slice?.to ?? Infinity)
  if (slice && end - slice.from <= hour) return null
  const sorted = calls.filter(c => c.time && c.cost > 0 && c.time < end && (!slice || c.time >= slice.from)).sort((a, b) => a.time - b.time)
  if (!sorted.length || sorted.at(-1).time - sorted[0].time < hour) return null
  let left = 0, sum = 0, best = null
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
    if (!c.time || !(c.cost > 0) || (slice && (c.time < slice.from || c.time >= slice.to))) continue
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

// A reset is a forecast. If it moves before the old one arrives, use the newer
// reading. Never extrapolate another period beyond a recorded reset.
export function limitWindows(records, tool, now = Date.now()) {
  const readings = records.filter(r => r.tool === tool).flatMap(r => r.resets ?? [])
    .filter(r => r.time <= now).sort((a, b) => a.time - b.time || a.reset - b.reset)
  const windows = []
  for (const minutes of [300, 10080]) {
    const periods = []
    for (const r of readings) {
      if (r.minutes !== minutes) continue
      const from = r.reset - minutes * 60000
      // Small fluctuations or a new estimate covering a previous reading
      // revise that same period. An early restart after it preserves history.
      while (periods.length && (periods.at(-1).time >= from || Math.abs(periods.at(-1).reset - r.reset) <= 60000)) periods.pop()
      periods.push({ ...r, from, tool })
    }
    for (let i = 0; i < periods.length; i++) {
      const w = periods[i], next = periods[i + 1]
      w.to = Math.min(now, w.reset, next?.from ?? Infinity)
      w.shortened = w.to < w.reset && w.to < now
    }
    windows.push(...periods.reverse().filter(w => w.from < w.to))
  }
  return windows
}
