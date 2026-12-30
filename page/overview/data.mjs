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
    const talks = [...group(s.priced, c => c.session || c.id).values()].map(files => {
      const main = files.find(f => f.calls.some(c => c.prompt?.from === 'you')) ?? files[0], every = files.flatMap(f => [...f.calls, ...f.noPrompt])
      const numbered = [...group(every, c => c.turn || c.prompt || 'none')].filter(([k]) => k !== 'none').map(([, l], i) => ({ number: i + 1, calls: l.filter(inside) }))
      const calls = every.filter(inside), turns = numbered.filter(t => t.calls.length)
      return { name: oneLine(main.title) || main.title, cwd: main.cwd, project: main.cwd.split(/[\\/]/).filter(Boolean).pop() ?? 'No folder in the trace', every, calls, turns, asked: numbered.length }
    }).filter(t => t.calls.length)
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
      // What the traces hold only in part: name, count, amount, whether the total has it, and what is missing.
      incomplete: [
        noPrompt.length && ['No readable prompt', many(noPrompt.length, 'call'), sum(noPrompt, c => c.cost), true, 'The call and its tokens are there, the prompt before it can’t be read.' + (tool === 'codex' ? ' Codex stores prompts to its subagents encrypted.' : '')],
        noCall.length && ['No call', many(noCall.length, 'conversation'), sum(noCall, x => x.cost), false, 'Claude Code’s own cost total for the conversation is higher than the calls in its trace. This is the difference. It also makes calls in the background, such as prompt suggestions, that may not be in the trace.'],
        unpriced.length && ['No public price', many(unpriced.length, 'call'), many(sum(unpriced, c => sum(TOKENS, k => c.tokens[k])), 'token'), false, 'There is no list price for ' + [...new Set(unpriced.map(c => c.model || 'calls without a model name'))].join(', ') + '.'],
        damaged.length && ['Damaged lines', many(damaged.length, 'line'), 'Unknown amount', false, 'These lines can’t be read. The other lines of the same traces are counted.'],
      ].filter(Boolean),
    }]
  }))
}
