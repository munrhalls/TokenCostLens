// The prints in the terminal, on invented logs. Every expected amount is typed in by hand.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { KINDS } from '../../costs/kinds.mjs'
import { sliceOf } from '../../costs/trends/trends-data.mjs'
import { readClaude } from '../../read/read-claude.mjs'
import { KINDS as ROWS } from '../../terminal/print.mjs'
import { compared } from '../../terminal/compare.mjs'
import * as codex from '../tools/codex-trace.mjs'
import { openChrome, startApp } from '../tools/app.mjs'

const REPO = fileURLToPath(new URL('../..', import.meta.url)), now = Date.now(), MIN = 60000, DAY = 24 * 60 * MIN
const iso = t => new Date(t).toISOString()
// Input costs $4 per million and output $20, so 250,000 input is $1.
const prompt = (t, content, cwd = '/work/garden') => ({ type: 'user', timestamp: iso(t), cwd, message: { role: 'user', content } })
const call = (t, id, dollars, stop = 'end_turn', more) => ({ type: 'assistant', timestamp: iso(t), requestId: 'r' + id, message: { id, model: 'claude-opus-5-6', stop_reason: stop, content: [], usage: { input_tokens: dollars * 250000, output_tokens: 0 } }, ...more })
// `file` is under claude/ or codex/. The file is as old as its last line, like a real one.
function save(home, file, ...lines) {
  const at = path.join(home, file), time = new Date(lines.at(-1).timestamp)
  fs.mkdirSync(path.dirname(at), { recursive: true })
  fs.writeFileSync(at, lines.map(l => JSON.stringify(l) + '\n').join(''))
  fs.utimesSync(at, time, time)
}
const envOf = home => {
  const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(home, 'claude'), CODEX_HOME: path.join(home, 'codex'), NO_COLOR: '1' }
  delete env.CLAUDE_CODE_SESSION_ID
  delete env.CODEX_THREAD_ID
  return env
}
function logs(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'invented-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }))
  return home
}
const tcl = (home, args, env) => { const r = spawnSync(process.execPath, ['start.mjs', ...args.split(' ')], { cwd: REPO, env: { ...envOf(home), ...env }, encoding: 'utf8', timeout: 30000 }); return { ...r, line: word => r.stdout.split('\n').find(l => l.includes(word)) ?? '' } }

test('Today, a week from Monday and a month from the 1st.', () => {
  const at = (...d) => new Date(...d).getTime(), sunday = at(2026, 10, 1, 23, 30)
  assert.deepEqual(sliceOf('today', sunday), { from: at(2026, 10, 1), to: at(2026, 10, 2) })
  assert.deepEqual(sliceOf('week', sunday), { from: at(2026, 9, 26), to: at(2026, 10, 2) })
  assert.deepEqual(sliceOf('week', at(2027, 0, 1, 12)), { from: at(2026, 11, 28), to: at(2027, 0, 2) })
  assert.deepEqual(sliceOf('month', at(2026, 11, 31, 12)), { from: at(2026, 11, 1), to: at(2027, 0, 1) })
  assert.equal(sliceOf('all', sunday), null)
})

test('The rows of last and chat hold every kind of cost once.', () => {
  assert.deepEqual(ROWS.flatMap(([, ...kinds]) => kinds).sort(), Object.keys(KINDS).sort())
})

test('Today holds the calls of today only, also from a conversation begun earlier, and no conversation title.', t => {
  const home = logs(t), midnight = new Date(now).setHours(0, 0, 0, 0)
  save(home, 'claude/projects/a/talk.jsonl', prompt(midnight - 2, 'Secret words'), call(midnight - 1, 'a', 1), call(midnight, 'b', 2))
  save(home, 'claude/projects/b/old.jsonl', prompt(now - 60 * DAY, 'Older', '/work/shed'), call(now - 60 * DAY, 'c', 4))
  const today = tcl(home, 'today'), all = tcl(home, 'all')
  assert.match(today.stdout, /^Today \$2\.00 {2}/)
  assert.match(today.line('Claude Code'), / \$2\.00$/)
  assert.match(today.line('garden'), / \$2\.00  █{20}$/)
  assert.match(all.line('Claude Code'), / \$7\.00$/)
  assert.match(all.line('shed'), / \$4\.00/)
  assert.doesNotMatch(today.stdout + all.stdout, /Secret|Codex/)
})

test('Costs without calls are named, only for the time asked about.', t => {
  const home = logs(t), state = (at, totalCostUSD) => ({ type: 'cost-state', timestamp: iso(at), totalCostUSD })
  // A subagent of this conversation finished days ago: its $3 have a call, so they aren't missing.
  save(home, 'claude/projects/a/now.jsonl', prompt(now - 3 * DAY, 'One'), call(now, 'a', 1), state(now, 4.25))
  save(home, 'claude/projects/a/now/subagents/agent-1.jsonl', { ...prompt(now - 3 * DAY, 'Dig'), isSidechain: true, sessionId: 'now' }, call(now - 3 * DAY, 'sub', 3, 'end_turn', { isSidechain: true, sessionId: 'now' }))
  save(home, 'claude/projects/a/old.jsonl', prompt(now - 60 * DAY, 'Two'), call(now - 60 * DAY, 'b', 1), state(now - 60 * DAY, 9))
  assert.match(tcl(home, 'today').line('Not counted'), /up to \$0\.25 /)
  // Quota units need every log, but the amount stays the one of today.
  assert.match(tcl(home, 'today --quota').line('Not counted'), /up to \$0\.25 /)
  assert.match(tcl(home, 'all').line('Not counted'), /: \$8\.25 /)
})

test('A log that can’t be read is named in every print whose time it may belong to, also without costs; broken lines only in all.', t => {
  const home = logs(t), locked = path.join(home, 'claude/projects/a/locked.jsonl')
  save(home, 'claude/projects/a/locked.jsonl', prompt(now, 'Shut'), call(now, 'a', 1))
  fs.chmodSync(locked, 0)
  try { fs.readFileSync(locked); return t.skip('This system reads a locked file anyway.') } catch { /* locked, as it should be */ }
  const said = args => tcl(home, args).stdout.split('\n').filter(l => /not read|damaged/.test(l)), NOTE = 'Claude Code: 1 log not read, its cost is not in the total.'
  const all = ['today', 'week', 'month', 'all', 'compare', 'compare today', 'compare week', 'compare month']
  for (const args of all) assert.deepEqual(said(args), [NOTE], args + ' without costs')
  const talk = 'claude/projects/b/talk.jsonl'
  save(home, talk, prompt(now, 'Plant'), call(now, 'b', 2))
  fs.appendFileSync(path.join(home, talk), '{"type":"assist\n')
  for (const args of all) assert.deepEqual(said(args), args === 'all' ? [NOTE, 'Claude Code: 1 damaged line, any cost in it is not in the total.'] : [NOTE], args)
  // Last written to long ago: it can't hold a call of this month.
  fs.utimesSync(locked, new Date(now - 100 * DAY), new Date(now - 100 * DAY))
  for (const args of all) assert.equal(said(args).includes(NOTE), args === 'all', args + ' with an old log')
})

test('compare: now and before, up to the same point, for both tools; the parts of a period add up to both totals.', () => {
  // Wednesday 16 December 2026, noon. Yesterday's call at 1 PM is after the same point, so it is not compared.
  const at = (date, hour) => new Date(2026, 11, date, hour).getTime(), noon = at(16, 12)
  const claude = readClaude([prompt(at(1, 9), 'Start'), call(at(1, 9), 'a', 1), prompt(at(15, 9), 'Plant'), call(at(15, 9), 'b', 2), prompt(at(15, 13), 'Late'), call(at(15, 13), 'c', 8),
    prompt(at(16, 1), 'Water'), call(at(16, 1), 'd', 3), prompt(at(16, 9), 'Weed'), call(at(16, 9), 'e', 4)].map(l => JSON.stringify(l)).join('\n'), 'talk.jsonl')
  const timed = (t, row) => ({ ...row, timestamp: iso(t) })
  // Output of Astra costs $40 per million.
  const other = codex.trace([timed(at(15, 9), codex.prompt('t', [{ type: 'text', text: 'Dig' }])), timed(at(15, 9), codex.call('t', 'r', { input_tokens: 0, output_tokens: 25000 }))])
  const words = (kind, name) => compared(kind, [claude, other], noon).filter(l => l.trim().startsWith(name)).map(l => l.trim().split(/ {2,}/).slice(1))
  assert.deepEqual(words(undefined, 'Today'), [
    ['$7.00', '$2.00', '▲ $5.00 more', 'yesterday by 12:00 PM'], ['$3.50', '$2.00', '▲ $1.50 more', '2 vs 1'],
    ['$0.00', '$1.00', '▼ $1.00 less', 'yesterday by 12:00 PM'], ['–', '$1.00', '0 vs 1']])
  assert.deepEqual(words(undefined, 'This month')[0], ['$18.00', '–', 'no logs'])
  assert.deepEqual(words('day', 'Opus'), [['$7.00', '100%', '$2.00', '100%', '█'.repeat(20)]])
  assert.deepEqual(words('day', '12 AM'), [['$3.00', '42.9%', '$0.00', '0%', '█'.repeat(9)]])
  assert.deepEqual(words('day', '8 AM'), [['$4.00', '57.1%', '$2.00', '100%', '█'.repeat(11)]])
  assert.deepEqual(words('day', '12 PM'), [])
  assert.ok([undefined, 'day', 'week', 'month'].flatMap(k => compared(k, [claude, other], noon)).every(l => l.length <= 80))
})

test('compare: an old file without calls is no reason to compare with a month the traces don’t hold; an old call is.', t => {
  const home = logs(t), month = () => tcl(home, 'compare').line('This month')
  save(home, 'claude/projects/a/now.jsonl', prompt(now, 'Little'), call(now, 'b', 2))
  save(home, 'claude/projects/a/empty.jsonl', prompt(now - 100 * DAY, 'Never answered'))
  assert.match(month(), / \$2\.00 +– +no logs/)
  save(home, 'claude/projects/a/old.jsonl', prompt(now - 100 * DAY, 'Older'), call(now - 100 * DAY, 'a', 1))
  // Claude Code deletes logs after 30 days, so an old one that is left says nothing about the others.
  const settings = path.join(home, 'claude/settings.json')
  fs.writeFileSync(settings, '{"cleanupPeriodDays":1}')
  assert.match(month(), / \$2\.00 +– +logs kept from /)
  fs.writeFileSync(settings, '{"cleanupPeriodDays":365}')
  assert.match(month(), / \$2\.00 +\$0\.00 +▲ \$2\.00 more/)
})

test('last skips a prompt still running and counts subagents; chat counts all; a copied call stays with its first conversation.', t => {
  const home = logs(t), at = now - 40 * MIN
  const old = [prompt(at, 'Before'), call(at + MIN, 'old', 8)]
  save(home, 'claude/projects/a/a-first.jsonl', ...old)
  save(home, 'claude/projects/a/b-second.jsonl', ...old, prompt(at + 5 * MIN, 'Plant \u001b[31mthe apples'), call(at + 6 * MIN, 'x', 1, 'tool_use'), call(at + 9 * MIN, 'y', 1),
    prompt(at + 20 * MIN, 'Water them'), call(at + 21 * MIN, 'z', .5, 'tool_use'))
  save(home, 'claude/projects/a/b-second/subagents/agent-1.jsonl', { ...prompt(at + 7 * MIN, 'Dig'), isSidechain: true, sessionId: 'b-second' }, call(at + 8 * MIN, 'sub', 2, 'end_turn', { isSidechain: true, sessionId: 'b-second' }))
  // Newer, but not the conversation asked about.
  save(home, 'claude/projects/a/c-other.jsonl', prompt(now, 'Elsewhere'), call(now, 'other', 16))
  const env = { CLAUDE_CODE_SESSION_ID: 'b-second' }, last = tcl(home, 'last', env), chat = tcl(home, 'chat', env)
  assert.match(last.stdout, /^\$4\.00  “Plant \[31mthe apples”\nClaude Code, garden, 3 calls, /)
  assert.match(last.line('A newer prompt'), /\$0\.50 so far/)
  assert.match(chat.stdout, /^\$4\.50  Before\nClaude Code, garden, 2 prompts, 4 calls, /)
  assert.doesNotMatch(chat.stdout, /newest/)
  const outside = tcl(home, 'last')
  assert.match(outside.stdout, /^\$16\.00  “Elsewhere”/)
  assert.match(outside.stdout, /This is the newest conversation/)
  // Newer ones that a script started, more than one batch of them, are passed over.
  for (let i = 1; i < 8; i++) save(home, `claude/projects/a/script-${i}.jsonl`, { ...prompt(now + i, 'Scripted'), promptSource: 'sdk' }, call(now + i, 'script' + i, 32))
  assert.equal(tcl(home, 'last').stdout, outside.stdout)
})

test('last outside a conversation: a newer one without an answer is passed over, and the print says so.', t => {
  const home = logs(t)
  save(home, 'claude/projects/a/older.jsonl', prompt(now - 20 * MIN, 'Plant'), call(now - 19 * MIN, 'a', 2))
  save(home, 'claude/projects/a/newer.jsonl', prompt(now - 2 * MIN, 'Water'), call(now - MIN, 'b', 1, 'tool_use'))
  const { stdout } = tcl(home, 'last')
  assert.match(stdout, /^\$2\.00  “Plant”\n/)
  assert.match(stdout, /A newer conversation isn’t answered yet\./)
  const inside = tcl(home, 'last', { CLAUDE_CODE_SESSION_ID: 'newer' }).stdout
  assert.match(inside, /^\$2\.00  “Plant”\n/)
  assert.match(inside, /No answer in this conversation yet\./)
})

test('A call without a price is never passed over: last shows its prompt, and every print says it is not priced.', t => {
  const home = logs(t), at = now - 40 * MIN, env = { CLAUDE_CODE_SESSION_ID: 'talk' }
  const free = (time, id, stop) => { const c = call(time, id, 1, stop); return { ...c, message: { ...c.message, model: 'an-unknown-model' } } }
  const old = [prompt(at, 'Before'), call(at + MIN, 'a', 1)], newest = prompt(at + 5 * MIN, 'Plant')
  const saved = (...lines) => save(home, 'claude/projects/a/talk.jsonl', ...lines)
  saved(...old, newest, free(at + 6 * MIN, 'b'))
  assert.match(tcl(home, 'last', env).stdout, /^No price yet {2}“Plant”\n[^]*\n1 call not priced\.\n/)
  saved(...old, newest, free(at + 6 * MIN, 'b', 'tool_use'), call(at + 7 * MIN, 'c', 2))
  assert.match(tcl(home, 'last', env).stdout, /^\$2\.00 {2}“Plant”\n[^]*\n1 call not priced\.\n/)
  saved(...old, newest, free(at + 6 * MIN, 'b', 'tool_use'))
  assert.match(tcl(home, 'last', env).stdout, /^\$1\.00 {2}“Before”\n[^]*A newer prompt isn’t finished\.\n/)
  // Nothing but such a call, and Claude Code's own total of $5, which may hold it.
  saved(newest, free(at + 6 * MIN, 'b'), { type: 'cost-state', timestamp: iso(at + 7 * MIN), totalCostUSD: 5 })
  const chat = tcl(home, 'chat', env).stdout, all = tcl(home, 'all').stdout
  assert.match(chat, /^No price yet {2}Plant\nClaude Code, garden, 1 prompt, since /)
  assert.match(chat, /\n1 call not priced\.\nNot counted: \$5\.00 with no calls in the logs, or no price\.\n/)
  assert.match(all, /^All time {2}[A-Z][a-z]{2} \d/)
  assert.doesNotMatch(all, /Invalid/)
  assert.match(tcl(home, 'compare').stdout, /No Claude Code or Codex costs since [^]*\nNot priced: 1 call, Claude Code since /)
})

test('last in Codex: the answer is over when Codex says so.', t => {
  const home = logs(t), id = '01a2b3c4-0000-7000-8000-000000000001', line = (min, type, payload) => ({ timestamp: iso(now + (min - 30) * MIN), type, payload })
  const turn = (min, n, over) => [
    line(min, 'event_msg', { type: 'item_completed', turn_id: 't' + n, item: { type: 'UserMessage', content: [{ type: 'text', text: 'Question ' + n }] } }),
    line(min + 1, 'token_usage_record', { session_id: id, turn_id: 't' + n, response_id: 'r' + n, model: 'gpt-5.5', usage: { input_tokens: n * 100000, output_tokens: 0 } }),
    ...(over ? [line(min + 2, 'event_msg', { type: 'task_complete', turn_id: 't' + n })] : [])]
  const file = `codex/sessions/2026/rollout-2026-12-01T10-00-00-${id}.jsonl`, meta = line(0, 'session_meta', { cwd: '/work/pond', cli_version: '1' })
  save(home, file, meta, ...turn(1, 1, true))
  const only = tcl(home, 'last', { CODEX_THREAD_ID: id }).stdout
  assert.match(only, /^\$0\.50  “Question 1”/)
  assert.doesNotMatch(only, /isn’t finished/)
  save(home, file, meta, ...turn(1, 1, true), ...turn(5, 2, false))
  const { stdout } = tcl(home, 'last', { CODEX_THREAD_ID: id })
  // GPT-5.5 costs $5 per million input.
  assert.match(stdout, /^\$0\.50  “Question 1”\nCodex, pond, 1 call, /)
  assert.match(stdout, /isn’t finished: \$1\.00 so far/)
})

test('--quota: the dollars up to a limit hit are 100 units, with the range beside them.', t => {
  const home = logs(t), hit = now - 10 * DAY, refused = { type: 'assistant', timestamp: iso(hit), quotaLimits: { status: 'rejected', rateLimitType: 'five_hour', resetsAt: Math.round((hit + 60 * MIN) / 1000) }, message: { model: '<synthetic>', content: [] } }
  save(home, 'claude/projects/a/hit.jsonl', prompt(hit - 9 * MIN, 'Much'), call(hit - 8 * MIN, 'a', 10), refused)
  save(home, 'claude/projects/a/now.jsonl', prompt(now, 'Little'), call(now, 'b', 2))
  // $10 were 100 units, so $2 are 20. The range is 55% either way.
  assert.match(tcl(home, 'today --quota').line('Claude Code'), / 20\.0 units {2}\(9\.00–31\.0\)$/)
  assert.match(tcl(home, 'last --quota').stdout, /^20\.0 units \(9\.00–31\.0\) {2}“Little”/)
})

test('Without a limit hit there are dollars and the reason; without logs, a sentence; a wrong word, the help.', t => {
  const home = logs(t)
  for (const name of ['today', 'all', 'last', 'chat']) assert.match(tcl(home, name).stdout, /No Claude Code or Codex/, name)
  save(home, 'claude/projects/a/now.jsonl', prompt(now, 'Little'), call(now, 'b', 2))
  const { stdout, line } = tcl(home, 'today --quota')
  assert.match(line('Claude Code '), / \$2\.00$/)
  assert.match(stdout, /No quota units for Claude Code yet/)
  for (const wrong of ['tody', '--quota', 'open --quota', 'compare --quota', 'compare all', 'today --json', 'today week']) assert.equal(tcl(home, wrong).status, 2, wrong)
  const help = tcl(home, '--help').stdout
  for (const name of ['compare', 'open', 'last', 'chat', 'today', 'week', 'month', 'all']) assert.match(help, new RegExp('^  tcl ' + name + ' ', 'm'))
  assert.ok(help.split('\n').every(l => l.length <= 80))
})

test('tcl open: the page starts on today, and another choice stays after a reload.', async t => {
  const url = await startApp(t, home => save(home, 'claude/projects/a/talk.jsonl', prompt(now - 3 * DAY, 'Plant'), call(now - 3 * DAY, 'a', 1), call(now, 'b', 2)))
  const page = await openChrome(t)
  if (!page) return
  const total = async s => { await page.locator('.intro .total', { hasText: s }).waitFor({ timeout: 10000 }) }
  await page.goto(url + 'costs?time=today')
  await total('$2.00')
  await page.locator('.quick button', { hasText: 'All time' }).first().click()
  await total('$3.00')
  await page.reload()
  await total('$3.00')
})
