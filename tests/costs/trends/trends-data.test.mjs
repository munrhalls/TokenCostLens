// What the Compare page compares: the same stretch of two days, weeks or months, and the prompts a cost is divided by.
import assert from 'node:assert/strict'
import test from 'node:test'
import { overview } from '../../../costs/overview/data.mjs'
import { measure, parts, period, samePoint, typed } from '../../../costs/trends/trends-data.mjs'
import { readClaude } from '../../../read/read-claude.mjs'

const at = (...d) => new Date(...d).getTime() // local time, months from 0

test('A period that still runs is compared with the one before up to the same point.', () => {
  // Now, the kind, then by the calendar: the start of this one, the start of the one before, and the same point in it.
  const cases = [
    [at(2026, 11, 16, 12, 30), 'day', at(2026, 11, 16), at(2026, 11, 15), at(2026, 11, 15, 12, 30)],
    [at(2026, 11, 16, 12, 30), 'week', at(2026, 11, 14), at(2026, 11, 7), at(2026, 11, 9, 12, 30)], // a Wednesday
    [at(2026, 11, 20, 23), 'week', at(2026, 11, 14), at(2026, 11, 7), at(2026, 11, 13, 23)], // Sunday is the last day
    [at(2027, 0, 1, 9), 'week', at(2026, 11, 28), at(2026, 11, 21), at(2026, 11, 25, 9)], // over the new year
    [at(2027, 0, 5, 9), 'month', at(2027, 0, 1), at(2026, 11, 1), at(2026, 11, 5, 9)],
    [at(2026, 2, 31, 9), 'month', at(2026, 2, 1), at(2026, 1, 1), at(2026, 2, 1)], // February has no 31st: all of it
  ]
  for (const [now, kind, from, before, point] of cases) {
    const p = period(kind, now, 0), prev = period(kind, now, 1)
    assert.deepEqual([p.from, prev.from, prev.to, samePoint(prev, now)].map(t => String(new Date(t))), [from, before, from, point].map(t => String(new Date(t))), kind)
    // The parts of a graph cover the whole period, each moment once.
    for (const whole of [p, prev]) {
      const l = parts(whole)
      assert.deepEqual([l[0].from, l.at(-1).to], [whole.from, whole.to])
      l.slice(1).forEach((x, i) => assert.equal(x.from, l[i].to))
    }
  }
})

test('Every call costs, but only the prompts you typed are counted, each once.', () => {
  const user = (time, content, promptSource = 'typed') => ({ type: 'user', timestamp: new Date(time).toISOString(), promptSource, message: { role: 'user', content } })
  // Input costs $4 per million, so 250,000 is $1.
  const call = (time, id, dollars) => ({ type: 'assistant', timestamp: new Date(time).toISOString(), requestId: 'r' + id, message: { id, model: 'claude-opus-5-6', content: [], usage: { input_tokens: dollars * 250000, output_tokens: 0 } } })
  const sent = (time, kind) => ({ type: 'attachment', timestamp: new Date(time).toISOString(), attachment: { type: 'queued_command', commandMode: 'prompt', prompt: 'Only the beans', origin: { kind } } })
  const read = (file, lines, more) => readClaude(lines.map(l => JSON.stringify({ ...l, ...more })).join('\n'), file)
  const records = [
    read('/a/talk.jsonl', [
      user(at(2026, 11, 15, 23, 50), 'Plant the apples'), call(at(2026, 11, 15, 23, 55), 'a', 1), call(at(2026, 11, 16, 0, 10), 'b', 2), // over midnight
      user(at(2026, 11, 16, 9), 'Count the eggs', 'sdk'), call(at(2026, 11, 16, 9, 1), 'c', 4), // from a script
      user(at(2026, 11, 16, 10), 'Water the beans'), call(at(2026, 11, 16, 10, 1), 'd', 2),
      sent(at(2026, 11, 16, 10, 2), 'human'), sent(at(2026, 11, 16, 10, 2), 'peer'), call(at(2026, 11, 16, 10, 4), 'f', 1), call(at(2026, 11, 16, 10, 5), 'g', 2), // while Claude works: by you, by an agent
    ]),
    read('/a/talk/subagents/agent-1.jsonl', [user(at(2026, 11, 16, 10, 2), 'Look up beans'), call(at(2026, 11, 16, 10, 3), 'e', 1)], { sessionId: 'talk', isSidechain: true }),
  ]
  const { calls } = overview(records).claude, day = d => { const { cost, prompts, each } = measure('claude', calls, typed(calls), at(2026, 11, d), at(2026, 11, d + 1)); return [cost, prompts, each] }
  assert.deepEqual(day(15), [1, 1, 1])
  assert.deepEqual(day(16), [12, 2, 6])
  assert.deepEqual(day(17), [0, 0, null])
})
