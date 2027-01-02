// Shared cost checks use invented Claude and Codex traces. Codex edge cases live in read/codex.test.mjs and codex.test.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as fc from 'fast-check'
import { build, price } from '../../costs/costs.mjs'
import { ROWS } from '../../costs/groups.mjs'
import { KINDS } from '../../costs/kinds.mjs'
import { PARTS } from '../../costs/overview/spikes-data.mjs'
import { SORT } from '../../page/overview/elements/terms.mjs'
import { overview } from '../../costs/overview/data.mjs'
import { readClaude } from '../../read/read-claude.mjs'
import { summary } from '../../terminal/json.mjs'
import { list as prices } from '../../costs/prices.mjs'
import { conversations, MODELS, read, readAll, textOf, write } from '../tools/invent.mjs'

const RUNS = { numRuns: 500, seed: 20261230 }
const add = (list, f = x => x) => list.reduce((t, x) => t + (f(x) ?? 0), 0)
const same = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-10, `${what}: ${a} is not ${b}`)
const sides = x => [x.claude, x.codex]
const everyCall = s => [...s.calls, ...s.incomplete.noPrompt, ...s.incomplete.noPrice]

// Invents conversations with prompts, calls and gaps, then adds up every list by hand:
// calls to conversations, conversations to projects, projects to the total, and the incomplete parts to the rest.
test('Every total equals the sum of its parts.', async () => {
  await fc.assert(fc.property(conversations, list => {
    const records = readAll(list), x = build(records)
    // A correct grand total can hide calls moved between projects with the same name.
    for (const project of x.codex.projects) {
      for (const talk of project.conversations) {
        const original = list.find(c => c.file === talk.file)
        assert.equal(project.cwd, original.folder, talk.file)
        for (const call of talk.calls) assert.equal(call.file, talk.file)
      }
    }
    for (const s of sides(x)) {
      for (const c of s.conversations) same(c.total, add(c.calls, y => y.cost), 'conversation')
      for (const p of s.projects) same(p.total, add(p.conversations, c => c.total), 'project')
      same(s.total, add(s.projects, p => p.total), 'projects')
      same(s.total, add(s.conversations, c => c.total), 'conversations')
      same(s.total, add(s.calls, c => c.cost), 'calls')
      same(s.incomplete.total, add(s.incomplete.noCall, c => c.cost) + add(s.incomplete.noPrompt, c => c.cost), 'incomplete')
      same(s.found, s.total + s.incomplete.total, 'found')
      assert.ok(s.calls.every(c => c.prompt.text.trim() && c.cost != null), 'a call in Costs has no prompt or no price')
    }
    // What --json prints has the same totals, with the calls without a readable prompt in them, as in tcl all.
    const printed = summary(x)
    for (const k of ['claude', 'codex']) {
      assert.equal(printed[k].found, x[k].found)
      same(printed[k].total, add(everyCall(x[k]), c => c.cost), 'printed total')
      same(printed[k].total + printed[k].incomplete.total, printed[k].found, 'printed found')
      assert.deepEqual(printed[k].conversations.map(y => y.total), x[k].conversations.slice(0, 5).map(y => y.total))
    }
    // Claude Code: a jump costs more than the call before it, and --json names the most expensive call of a conversation.
    assert.ok(x.claude.jumps.every(c => c.cost > c.before.cost), 'a jump that costs less than the call before')
    printed.claude.conversations.forEach((y, i) => assert.equal(y.mostExpensiveCall.cost, Math.max(...x.claude.conversations[i].calls.map(c => c.cost))))
    // No invented call is lost, and the order in which files arrive changes nothing.
    assert.equal(add(sides(x), s => everyCall(s).length), add(list, c => c.events.filter(e => e.kind === 'call').length))
    const turned = build([...records].reverse())
    for (const k of ['claude', 'codex']) { same(turned[k].total, x[k].total, 'other order'); same(turned[k].found, x[k].found, 'other order') }
  }), RUNS)
})

// The prices here were typed in a second time from the two official pages, not taken from the app.
// Each invented call is multiplied by hand and compared with what the app says.
const LIST = { // input, output, read from cache; dollars per million
  // OpenAI Standard rates, 29 Dec 2026. https://developers.openai.com/api/docs/pricing
  'gpt-6.2-sol': [2, 10, .1], 'gpt-6.1-terra': [1, 5, .05],
  'claude-opus-5-6': [4, 20, .2], 'claude-sonnet-5-5': [2, 10, .1], 'claude-haiku-5-5': [.1, .5, .01], 'claude-opus-4-5-20251101': [5, 25, .5],
  'claude-sonnet-4-6': [3, 15, .3], 'claude-fable-5-1': [10, 50, .25], 'gpt-6.3-astra': [8, 40, .4], 'gpt-6-luna': [.1, .5, .01], 'gpt-5.5': [5, 30, .5], 'gpt-5.4-mini': [.75, 4.5, .075],
}
function byHand(tool, e) {
  if (!LIST[e.model]) return null
  const [input, output, cached] = LIST[e.model], prompt = e.read + e.write5m + e.input + (tool === 'claude' ? e.write1h : 0)
  if (tool === 'codex') {
    if (e.write5m && ['gpt-5.5', 'gpt-5.4-mini'].includes(e.model)) return null // no price published for writing to cache
    const long = prompt > 272000 && e.model !== 'gpt-5.4-mini'
    return ((e.input * input + e.write5m * input * 1.25 + e.read * cached) * (long ? 2 : 1) + e.output * output * (long ? 1.5 : 1)) / 1e6
  }
  if (e.fast && e.model !== 'claude-opus-5-6') return null // no fast mode price published
  let v = (e.input * input + e.write5m * input * 1.25 + e.write1h * input * 2 + e.read * cached + e.output * output) / 1e6
  if (e.model === 'claude-haiku-5-5' && prompt > 100000) v *= 5
  if (e.fast) v *= 2
  if (e.us && e.model !== 'claude-opus-4-5-20251101') v *= 1.1
  return v + e.searches * .01
}
test('A call costs its tokens times the list price.', async () => {
  const priced = [...MODELS.claude, ...MODELS.codex].filter(m => !['an-unknown-model', 'codex-unknown'].includes(m))
  assert.deepEqual(Object.keys(LIST).sort(), priced.sort())
  await fc.assert(fc.property(conversations, list => {
    const x = build(readAll(list))
    for (const c of list) {
      const lines = write(c), found = new Map(everyCall(x[c.tool]).filter(y => y.file === c.file).map(y => [lines[y.line - 1].id, y]))
      let prompt = null
      for (const e of c.events) {
        if (e.kind === 'prompt') prompt = c.sub && e.hidden ? null : e.text
        if (e.kind !== 'call') continue
        const expected = byHand(c.tool, e), call = found.get(e.id)
        assert.ok(call, `Missing call ${e.id} in ${c.file}`)
        if (c.tool === 'codex') {
          assert.equal(call.prompt?.text ?? null, prompt)
          const bucket = expected == null ? x.codex.incomplete.noPrice : prompt ? x.codex.calls : x.codex.incomplete.noPrompt
          assert.ok(bucket.includes(call), 'Codex call counted in the wrong total')
        }
        if (expected == null) assert.equal(call.cost, null, e.model + ' has no public price for this call')
        else same(call.cost, expected, e.model)
      }
    }
  }), RUNS)
})

// Every Claude model, typed in from Anthropic's price page on 29 December 2026: input, written for 5 minutes, written for 1 hour, read from cache, output.
// Then its fast mode input price, if it has one, and whether US-only inference costs 1.1 times as much. A model added to the app without a line here fails.
const CLAUDE = {
  'claude-fable-5-2': [8, 10, 16, .2, 40, 16, true], 'claude-mythos-5-2': [8, 10, 16, .2, 40, 16, true],
  'claude-fable-5-1': [10, 12.5, 20, .25, 50, null, true], 'claude-mythos-5-1': [10, 12.5, 20, .25, 50, null, true],
  'claude-fable-5': [10, 12.5, 20, 1, 50, null, true], 'claude-mythos-5': [10, 12.5, 20, 1, 50, null, true],
  'claude-opus-5-6': [4, 5, 8, .2, 20, 8, true], 'claude-opus-5-5': [4, 5, 8, .2, 20, 8, true], 'claude-opus-5': [5, 6.25, 10, .5, 25, 10, true],
  'claude-opus-4-8': [5, 6.25, 10, .5, 25, null, true], 'claude-opus-4-7': [5, 6.25, 10, .5, 25, null, true], 'claude-opus-4-6': [5, 6.25, 10, .5, 25, null, true],
  'claude-opus-4-5': [5, 6.25, 10, .5, 25, null, false], 'claude-opus-4-1': [15, 18.75, 30, 1.5, 75, null, false], 'claude-opus-4': [15, 18.75, 30, 1.5, 75, null, false],
  'claude-sonnet-5-6': [2, 2.5, 4, .1, 10, null, true], 'claude-sonnet-5-5': [2, 2.5, 4, .1, 10, null, true], 'claude-sonnet-5': [2, 2.5, 4, .2, 10, null, true],
  'claude-sonnet-4-6': [3, 3.75, 6, .3, 15, null, true], 'claude-sonnet-4-5': [3, 3.75, 6, .3, 15, null, false], 'claude-sonnet-4': [3, 3.75, 6, .3, 15, null, false],
  'claude-haiku-5-5': [.1, .125, .2, .01, .5, null, true], 'claude-haiku-4-5': [1, 1.25, 2, .1, 5, null, false],
}
test('Every Claude model has the price on Anthropic\'s page.', () => {
  assert.deepEqual(Object.keys(prices.models).filter(n => n.startsWith('claude')).sort(), Object.keys(CLAUDE).sort())
  const KIND = ['input', 'cacheWrite5m', 'cacheWrite1h', 'cacheRead', 'output'], none = Object.fromEntries(KIND.map(k => [k, 0]))
  for (const [model, line] of Object.entries(CLAUDE)) {
    const [fast, us] = line.slice(5), cost = (tokens, more) => price({ model, tokens: { ...none, ...tokens }, ...more }).cost
    KIND.forEach((k, i) => same(cost({ [k]: 1e5 }), line[i] / 10, model + ' ' + k))
    if (fast) same(cost({ input: 1e5 }, { speed: 'fast' }), fast / 10, model + ' fast')
    else assert.equal(cost({ input: 1e5 }, { speed: 'fast' }), null, model + ' has no fast mode price')
    same(cost({ input: 1e5 }, { geo: 'us' }), line[0] / 10 * (us ? 1.1 : 1), model + ' US-only')
    same(cost({ cacheRead: 1e6 }), line[3] * (model === 'claude-haiku-5-5' ? 5 : 1), model + ' long prompt')
  }
})

// The models above stand in OpenAI's two other tables. This one is from its table of specialized models, read on 1 January 2027.
test('A model in OpenAI\'s table of specialized models has the prices on its page.', () => {
  const PAGE = { input: [40, 80], cacheWrite5m: [50, 100], cacheRead: [2, 4], output: [200, 300] } // up to 272,000 tokens, above it
  const cost = tokens => price({ model: 'gpt-6.2-cyber', tokens: { input: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0, output: 0, ...tokens } }).cost
  for (const [kind, [short, long]] of Object.entries(PAGE)) {
    same(cost({ [kind]: 1e5 }), short / 10, kind)
    if (kind !== 'output') same(cost({ [kind]: 1e6 }), long, kind + ', long prompt')
  }
  same(cost({ input: 1e6, output: 1e5 }), 80 + 30, 'output, long prompt')
})

// Copies the beginning of a conversation into a second, later file, as both tools do when a conversation is continued.
// Nothing may be added, and the calls must stay in the earlier conversation.
test('The same call in two files is counted once.', async () => {
  await fc.assert(fc.property(conversations, fc.nat(), fc.nat(), fc.boolean(), (list, which, length, first) => {
    const c = list[which % list.length], events = c.events.slice(0, 1 + length % 12)
    // The later file's own cost total includes the earlier conversation, so it must not be used.
    const later = { ...c, extra: events.some(e => e.kind === 'call') ? 9999 : null, minute: c.minute + 1, file: `/traces/${c.tool}/continued.jsonl`, events }
    const records = readAll(list), copy = readAll([later])[0]
    const before = build(records), after = build(first ? [copy, ...records] : [...records, copy])
    for (const k of ['claude', 'codex']) {
      same(after[k].found, before[k].found, 'found')
      same(after[k].total, before[k].total, 'total')
      assert.deepEqual(everyCall(after[k]).map(y => y.id).sort(), everyCall(before[k]).map(y => y.id).sort())
    }
  }), RUNS)
})

// Breaks one line: cut off in the middle, replaced by rubbish, or with counts that are no numbers.
// The broken line must be listed with a reason, and every call on the other lines must cost what it cost before.
test('A damaged trace never disappears silently and never changes another trace\'s cost.', async () => {
  const rubbish = fc.constantFrom('null', '[]', '7', '"text"', '{', '\u0000\u0001', '{"type":"assistant","message":{"id":"a","model":"claude-opus-5-6","usage":{"input_tokens":"many","output_tokens":1}}}',
    '{"type":"assistant","message":{"id":"a","model":"claude-opus-5-6","usage":{"input_tokens":-1,"output_tokens":1}}}')
  await fc.assert(fc.property(conversations, fc.nat(), fc.nat(), fc.nat(), fc.option(rubbish), (list, which, where, cut, junk) => {
    const c = list[which % list.length], lines = write(c)
    if (!lines.length) return
    const at = where % lines.length, { raw, id } = lines[at]
    const isJunk = junk != null && !(c.tool === 'codex' && junk.startsWith('{"type":"assistant"'))
    const broken = lines.map((l, i) => i === at ? { raw: isJunk ? junk : raw.slice(0, 1 + cut % (raw.length - 1)) } : l)
    const records = readAll(list), before = build(records)[c.tool], after = build(records.map(r => r.file === c.file ? read(c.tool, textOf(broken), c.file) : r))[c.tool]
    const entry = after.incomplete.damaged.find(d => d.file === c.file && d.line === at + 1)
    assert.ok(entry?.reason, 'the broken line is not listed')
    const costs = new Map(everyCall(after).map(y => [y.file + y.line, y.cost]))
    for (const y of everyCall(before)) if (y.file !== c.file || lines[y.line - 1].id !== id || id == null) assert.equal(costs.get(y.file + y.line), y.cost)
    const others = s => add(s.conversations.filter(y => y.file !== c.file), y => y.total)
    same(others(after), others(before), 'the other traces')
  }), RUNS)
})

test('A conversation without any priced call keeps its name in the list of gaps, and its own total says that it may hold that call.', () => {
  const lines = [{ type: 'user', message: { role: 'user', content: 'Plant' } }, { type: 'assistant', requestId: 'r', message: { id: 'm', model: 'an-unknown-model', usage: { input_tokens: 5, output_tokens: 0 } } }, { type: 'cost-state', totalCostUSD: 2 }]
  const record = readClaude(lines.map(l => JSON.stringify({ cwd: '/work/garden', ...l })).join('\n'), 'talk.jsonl')
  assert.deepEqual(overview([record]).claude.incomplete.flatMap(g => g.items.map(x => [g.kind, x.name, x.small])), [
    ['noCall', 'Plant', 'garden · may include 1 call without a price'], ['noPrice', 'Plant', 'garden · 1 call']])
})

test('Every kind of cost has a row, and every part of a spike its words.', () => {
  const shown = Object.values(ROWS).flatMap(rows => rows.flatMap(([, ...kinds]) => kinds))
  for (const kind of Object.keys(KINDS)) assert.ok(shown.includes(kind), `${kind} is in no row`)
  for (const part of PARTS) assert.ok(SORT[part]?.[1], `${part} has no words`)
})

test('A call in two files costs what its finished copy says, once, in the earlier conversation.', () => {
  const record = (file, timestamp, output_tokens) => readClaude([
    { type: 'user', timestamp, promptSource: 'typed', message: { role: 'user', content: 'Plant' } },
    ...(output_tokens > 1 ? [{ type: 'mode' }] : []),
    { type: 'assistant', timestamp, requestId: 'r', message: { id: 'm', model: 'claude-opus-5-6', content: [], usage: { input_tokens: 0, output_tokens } } }
  ].map(l => JSON.stringify(l)).join('\n'), file)
  const early = record('/a/early.jsonl', '2026-12-30T10:00:00Z', 1),
    late = record('/a/late.jsonl', '2026-12-30T11:00:00Z', 100000)
  for (const records of [[early, late], [late, early]]) {
    const { calls, total } = build(records).claude
    assert.equal(total, 2)
    assert.deepEqual(calls.map(c => [c.id, c.cost, c.file, c.line, c.time]), [['early/1', 2, '/a/late.jsonl', 3, Date.parse('2026-12-30T10:00:00Z')]])
  }
})
