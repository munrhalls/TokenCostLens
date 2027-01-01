// Finds the cost spikes at four levels. A spike costs at least 5x the average of its level.
// Every level holds the same calls, so every level adds up to the same total. No page access here.
import { usd } from './amounts.mjs'
import { turnOf } from './costs.mjs'
import { partsOf } from './kinds.mjs'
import { many, median, n } from './words.mjs'

export const TIMES = 5
const COLUMNS = 160 // few enough for columns that are easy to see and click
const LEVELS = ['Projects', 'Conversations', 'Prompts', 'Calls']

const cost = list => list.reduce((t, x) => t + x.cost, 0)
const biggest = list => list.reduce((a, b) => b.cost > a.cost ? b : a)
// What a call's cost is made of, in the order of every `kinds` list here, and which of its `tokens` each part comes from.
export const PARTS = ['read', 'write', 'exp1h', 'exp5m', 'input', 'output', 'resent']
const COUNT = { read: 0, write: 1, exp1h: 1, exp5m: 1, input: 2, output: 3, resent: 2 }
export const mainPart = call => { const part = PARTS[call.kinds.indexOf(Math.max(...call.kinds))]; return { part, tokens: call.tokens[COUNT[part]] } }
const kindsOf = calls => PARTS.map((_, j) => calls.reduce((t, c) => t + c.kinds[j], 0))
const cut = (s, max) => s.length <= max ? s : s.slice(0, max).replace(/\s+\S*$/, '') + ' …'
const clean = s => (s.match(/<summary>([^]*?)<\/summary>/)?.[1] ?? s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().replace(/^Another Claude session sent a message:\s*/, '')
const firstLine = s => cut(clean(s.trim().split('\n')[0]) || clean(s), 70) || 'No prompt in the trace'
const told = s => cut(clean(s), 120) || 'No text in the trace'

function pause(seconds) {
  const m = Math.round(seconds / 60), h = Math.floor(m / 60)
  return h >= 48 ? Math.round(h / 24) + ' days' : h ? `${h}h ${m % 60}min` : m + 'min'
}

// One conversation with its calls in the order they happened, each knowing its prompt and the time since the call before.
// `every` is the whole conversation, `calls` those in the chosen time. A call keeps its number, prompt and the call before it
// from the whole one; `index` is its place among the chosen.
function talkOf({ name, project, cwd, calls: chosen, every = chosen }, split) {
  const talk = { title: name, where: project, cwd, prompts: [] }, prompts = new Map()
  let last = null
  talk.calls = [...every].sort((a, b) => (a.time ?? 0) - (b.time ?? 0)).map((c, i, all) => {
    const d = split(c), key = turnOf(c) ?? 'none', before = all[i - 1]
    if (!prompts.has(key)) { prompts.set(key, { index: prompts.size, asked: typeof key === 'object' ? key : null, calls: [] }); talk.prompts.push(prompts.get(key)) }
    const prompt = prompts.get(key), gap = c.time && before?.time ? (c.time - before.time) / 1000 : 0
    if (typeof key !== 'object' && c.prompt && (!prompt.asked || (prompt.asked.from !== 'you' && c.prompt.from === 'you'))) prompt.asked = c.prompt
    const call = {
      talk, prompt, index: i, number: i + 1, prior: last, raw: c, cost: c.cost, time: c.time, gap, did: c.did ?? '',
      kinds: PARTS.map(k => partsOf(k).reduce((t, p) => t + d[p], 0)),
      tokens: [c.tokens.cacheRead, c.tokens.cacheWrite5m + c.tokens.cacheWrite1h, c.tokens.input, c.tokens.output],
      before: [...(gap >= 300 ? [pause(gap) + ' without a call'] : []), ...(c.events ?? []).map(e => e.text)].join(' · '),
    }
    prompt.calls.push(call)
    return last = call
  })
  talk.first = talk.prompts[0]
  if (chosen.length < every.length) {
    const kept = new Set(chosen)
    talk.calls = talk.calls.filter(c => kept.has(c.raw))
    talk.calls.forEach((c, i) => { c.index = i })
    for (const p of talk.prompts) p.calls = p.calls.filter(c => kept.has(c.raw))
    talk.prompts = talk.prompts.filter(p => p.calls.length)
  }
  for (const p of new Set([talk.first, ...talk.prompts])) { p.text = cut(clean(p.asked?.text ?? ''), 220); p.name = firstLine(p.asked?.text ?? ''); p.by = p.asked?.from ?? 'none'; p.cost = cost(p.calls) }
  talk.cost = cost(talk.calls)
  return talk
}

// What stands beside a spike in the list of the biggest.
function facts(level, x, line) {
  const spikes = x.calls.filter(c => c.cost >= line.Calls), { talk } = x
  const calls = ['Calls', `${n(x.calls.length)}, of which ${many(spikes.length, 'spike')}` + (spikes.length ? ', ' + usd(cost(spikes)) : '')]
  if (level === 'Projects') {
    const dark = x.talks.filter(t => t.cost >= line.Conversations), top = biggest(x.talks)
    return [['Most expensive conversation', `${top.title}, ${usd(top.cost)}`], ['Conversations that are spikes', `${n(dark.length)} of ${n(x.talks.length)}, ${usd(cost(dark))}`]]
  }
  const first = ['First prompt', told(talk.first.text)]
  if (level === 'Conversations') { const top = biggest(talk.prompts); return [first, ['Most expensive prompt', `${top.name}, ${usd(top.cost)}`], calls] }
  const { prompt, prior, before } = x.open, later = prompt.index > 0
  if (level === 'Prompts') return [...(later ? [first] : []), ['This prompt', told(prompt.text)], calls]
  return [...(later ? [first, ['Prompt before it', told(prompt.text)]] : [first]),
    ['Just before', before || (prior ? `Call ${n(prior.number)}, ${usd(prior.cost)}` : 'Nothing, this is the first call')]]
}

function typical(level, spikes) {
  const one = level.slice(0, -1).toLowerCase(), rows = []
  if (spikes.length > 1) rows.push([`Typical ${one} spike`, usd(median(spikes.map(x => x.cost))) + ', half cost more and half less'])
  if (level === 'Projects') rows.push(['Conversations in it', n(Math.round(median(spikes.map(x => x.talks.length))))])
  else if (level !== 'Calls') rows.push(['Calls in it', n(Math.round(median(spikes.map(x => x.calls.length))))])
  else {
    const late = spikes.filter(x => x.open.gap >= 3600)
    rows.push(['After an hour or more without a call', `${n(late.length)} of ${many(spikes.length, 'spike')}, ${usd(cost(late))}`])
  }
  return rows
}

// Every spike has a column of its own. The others share the rest, in order, each column as tall as its most expensive.
function columns(items, spikes) {
  const rank = new Map(spikes.map((x, i) => [x, i])), others = items.length - spikes.length
  const room = Math.max(60, COLUMNS - spikes.length), size = Math.max(1, Math.ceil(others / room)), cols = [], days = []
  const apart = Math.max(1, Math.floor((spikes.length + Math.ceil(others / size)) / 7))
  let group = []
  const flush = () => { if (group.length) { const x = biggest(group); cols.push([x.cost, null, x]) } group = [] }
  for (const x of items) {
    if (x.time && (!days.length || cols.length - days.at(-1)[0] >= apart)) days.push([cols.length, x.time])
    if (rank.has(x)) cols.push([x.cost, rank.get(x), x])
    else if (group.push(x) === size) flush()
  }
  flush()
  return { size, cols, days }
}

// talks: { name, project, cwd, calls }. split: a call's dollars by kind.
export function spikesOf(talks, split) {
  const all = talks.filter(t => t.calls.length).map(t => talkOf(t, split)), folders = new Map()
  for (const t of all) folders.has(t.cwd) ? folders.get(t.cwd).push(t) : folders.set(t.cwd, [t])
  const item = (talk, name, where, calls) => ({ talk, name, where, calls, cost: cost(calls), time: calls[0].time, open: biggest(calls) })
  const items = {
    Projects: [...folders.values()].map(list => {
      const byTime = list.sort((a, b) => (a.calls[0].time ?? 0) - (b.calls[0].time ?? 0)), calls = byTime.flatMap(t => t.calls)
      return { name: list[0].where, cwd: list[0].cwd, where: many(list.length, 'conversation'), talks: byTime, calls, cost: cost(calls), time: byTime[0].calls[0].time }
    }),
    Conversations: all.map(t => item(t, t.title, t.where, t.calls)),
    Prompts: all.flatMap(t => t.prompts.map(p => ({ ...item(t, p.name, p.name.slice(0, 40) === t.title.slice(0, 40) ? t.where : t.title, p.calls), prompt: p }))),
    Calls: all.flatMap(t => t.calls.map(c => item(t, 'Call ' + n(c.number), t.title, [c]))),
  }
  const total = cost(all), line = Object.fromEntries(LEVELS.map(l => [l, TIMES * total / items[l].length]))
  // Kinds of spikes, from the traces alone: a call by its largest cost, a prompt or conversation by who wrote it.
  const KIND = {
    Projects: () => '', Conversations: x => x.talk.first.by, Prompts: x => x.prompt.by,
    Calls: x => mainPart(x.open).part,
  }
  const levels = LEVELS.map(level => {
    const list = items[level].sort((a, b) => (a.time ?? 0) - (b.time ?? 0)), spikes = list.filter(x => x.cost >= line[level]).sort((a, b) => b.cost - a.cost), sorts = new Map()
    for (const x of spikes) { x.kind = KIND[level](x); const s = sorts.get(x.kind) ?? [x.kind, 0, 0]; s[1]++; s[2] += x.cost; sorts.set(x.kind, s) }
    // What the page lists and opens: the spikes, or without any the items themselves, most expensive first.
    const shown = spikes.length ? spikes : [...list].sort((a, b) => b.cost - a.cost)
    for (const x of shown.slice(0, 5)) x.kind ??= KIND[level](x)
    return {
      shown, level, one: level.slice(0, -1).toLowerCase(), word: level.toLowerCase(), all: list.length, line: line[level], spikes, cost: cost(spikes), ...columns(list, spikes),
      sorts: [...sorts.values()].sort((a, b) => b[2] - a[2]), get typical() { return spikes.length ? typical(level, spikes) : [] },
      kinds: x => kindsOf(x ? x.calls : spikes.flatMap(s => s.calls)), facts: x => facts(level, x, line),
    }
  })
  // Every project and conversation, for the lists that open one.
  return { total, line, levels, talks: all, projects: items.Projects }
}
