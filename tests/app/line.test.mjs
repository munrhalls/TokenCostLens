// The live line, on invented logs and settings. Every expected amount is typed in by hand.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const REPO = fileURLToPath(new URL('../..', import.meta.url)), now = Date.now(), MIN = 60000, windows = process.platform === 'win32'
const iso = t => new Date(t).toISOString()
// Input costs $4 per million, so 250,000 input is $1.
const prompt = (t, more) => ({ type: 'user', timestamp: iso(t), cwd: '/work/garden', message: { role: 'user', content: 'Water it' }, ...more })
const call = (t, id, dollars, stop = 'end_turn', more) => ({ type: 'assistant', timestamp: iso(t), requestId: 'r' + id, message: { id, model: 'claude-opus-5-6', stop_reason: stop, content: [], usage: { input_tokens: dollars * 250000, output_tokens: 0 } }, ...more })
const write = (home, file, lines) => {
  const at = path.join(home, file)
  fs.mkdirSync(path.dirname(at), { recursive: true })
  fs.writeFileSync(at, lines.map(l => JSON.stringify(l) + '\n').join(''))
}
function place(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'invented-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }))
  for (const d of ['claude', 'codex']) fs.mkdirSync(path.join(home, d))
  const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(home, 'claude'), CODEX_HOME: path.join(home, 'codex'), TOKENCOSTLENS_HOME: path.join(home, 'own'), COLUMNS: '120' }
  const tcl = (args, input = '{}') => spawnSync(process.execPath, ['start.mjs', ...args.split(' ')], { cwd: REPO, env, input, encoding: 'utf8', timeout: 30000 }).stdout.replace(/\x1b\[[\d;]*m/g, '')
  return { home, env, tcl, file: f => path.join(home, f), text: f => fs.readFileSync(path.join(home, f), 'utf8') }
}
const talk = n => `00000000-0000-4000-8000-00000000000${n}`
const ask = n => JSON.stringify({ session_id: talk(n), context_window: { used_percentage: 41 }, rate_limits: { five_hour: { used_percentage: 42, resets_at: now / 1000 + 5400 }, seven_day: { used_percentage: 118, resets_at: now / 1000 + 270000 } } })

// 97 prompts of $1, then $7, $16 and $4 in three other conversations.
test('A prompt far over the average is marked, with its subagent, finished or not; others are not.', t => {
  const { home, tcl } = place(t), start = now - 2 * MIN
  write(home, `claude/projects/a/${talk(0)}.jsonl`, Array.from({ length: 97 }, (_, i) => [prompt(start + i), call(start + i, 'c' + i, 1)]).flat())
  write(home, `claude/projects/a/${talk(1)}.jsonl`, [prompt(start), call(start + 1, 'x', 5, 'tool_use')])
  write(home, `claude/projects/a/${talk(1)}/subagents/agent-1.jsonl`, [{ ...prompt(start + 2), isSidechain: true, sessionId: talk(1) }, call(start + 3, 'sub', 2, 'end_turn', { isSidechain: true, sessionId: talk(1) })])
  write(home, `claude/projects/a/${talk(2)}.jsonl`, [prompt(start), call(start + 1, 'y', 16)])
  write(home, `claude/projects/a/${talk(3)}.jsonl`, [prompt(start), call(start + 1, 'z', 4)])
  tcl('line measure')
  // (97 + 7 + 16 + 4) / 100 = $1.24 on average: 5.6, 12.9 and 3.2 times.
  assert.equal(tcl('line', ask(1)), 'context ████░░░░░░ 41%   5h ████░░░░░░ 42% · 1h 30m   week ██████████ 118% · 3d 3h\ntoday $124.00   ▲ this prompt $7.00, 5x your average\n')
  assert.match(tcl('line', ask(2)), /▲ last prompt \$16\.00, 12x your average\n$/)
  assert.match(tcl('line', ask(3)), /\ntoday \$124\.00\n$/)
})

test('No average from fewer than 20 prompts, and nothing that is not known.', t => {
  const { home, tcl } = place(t)
  write(home, `claude/projects/a/${talk(1)}.jsonl`, [...Array.from({ length: 18 }, (_, i) => [prompt(now - 900 + i), call(now - 900 + i, 'c' + i, 0.01)]).flat(), prompt(now), call(now, 'x', 9)])
  tcl('line measure')
  assert.equal(tcl('line', JSON.stringify({ session_id: talk(1), context_window: { used_percentage: null } })), 'today $9.18\n')
  assert.equal(tcl('line', 'not JSON'), 'today $9.18\n')
})

test('A broken-off measurement is taken over after a minute, and not before.', t => {
  const { tcl, file } = place(t), lock = file('own/line.lock')
  fs.mkdirSync(file('own'))
  fs.writeFileSync(lock, '')
  tcl('line measure')
  assert.ok(!fs.existsSync(file('own/line.json')))
  fs.utimesSync(lock, new Date(now - 2 * MIN), new Date(now - 2 * MIN))
  tcl('line measure')
  tcl('line measure')
  assert.ok(fs.existsSync(file('own/line.json')) && !fs.existsSync(lock))
})

test('On and off leave the settings as they were, byte for byte.', t => {
  for (const settings of [null, '{}', '{ "model":"opus",\n\n "env": {"A": "}"} }\n', ...(windows ? [] : ['{"a":[1,2],\n\t"statusLine" : {"type":"command","command":"echo {mine}", "padding":1},  "z":0}'])])
    for (const config of [null, 'model = "x"', '[tui] # mine\nrecap = true\n\n[notice]\na = 1\n']) {
      const { tcl, file, text, env } = place(t), s = 'claude/settings.json', c = 'codex/config.toml'
      if (settings !== null) fs.writeFileSync(file(s), settings)
      if (config !== null) fs.writeFileSync(file(c), config)
      assert.match(tcl('line on'), /Claude Code: on\.[^]*Codex: on\./)
      const live = JSON.parse(text(s)).statusLine
      assert.match(live.command, /own\/app\/start\.mjs['"] line$/)
      // The copy runs by itself, without the folder it came from.
      assert.match(spawnSync(process.execPath, [file('own/app/start.mjs'), 'line'], { env, input: '{}', encoding: 'utf8' }).stdout, /today \$0\.00/)
      assert.match(text(c), /\[tui\][^\n]*\nstatus_line_provider = /)
      assert.equal(text(c).match(/^\[tui\]/gm).length, 1)
      if (settings?.includes('mine')) assert.match(tcl('line'), /^\{mine\}\n/)
      assert.match(tcl('line on'), /Claude Code: already on\./)
      tcl('line off')
      assert.equal(fs.existsSync(file(s)) ? text(s) : null, settings)
      assert.equal(fs.existsSync(file(c)) ? text(c) : null, config)
      assert.ok(!fs.existsSync(file('own')))
    }
})

test('Settings that can’t be changed safely stay as they are.', t => {
  const { tcl, file, text } = place(t)
  fs.writeFileSync(file('claude/settings.json'), '{ // a comment\n}')
  fs.writeFileSync(file('codex/config.toml'), '[tui]\nstatus_line_provider = { server = "other", tool = "t" }\n')
  assert.match(tcl('line on'), /Claude Code: not changed[^]*Codex: not changed/)
  assert.equal(text('claude/settings.json'), '{ // a comment\n}')
  assert.equal(text('codex/config.toml'), '[tui]\nstatus_line_provider = { server = "other", tool = "t" }\n')
})

test('Codex gets the same line over its own protocol.', async t => {
  const { env, tcl } = place(t)
  tcl('line measure')
  const app = spawn(process.execPath, ['start.mjs', 'line', 'codex'], { cwd: REPO, env })
  t.after(() => app.kill())
  const send = (id, method, params) => app.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  send(undefined, 'notifications/initialized')
  send(1, 'tools/list')
  const limit = (used_percent, window_minutes) => ({ used_percent, window_minutes, resets_at: now / 1000 + 5400 })
  send(2, 'resources/read', { uri: 'ui://tokencostlens/line', _meta: { 'com.openai/codex-statusline-state': { account: { rate_limits: [{ limit_id: 'codex', primary_limit: limit(8, 300), secondary_limit: limit(6, 10080) }] }, thread: { id: talk(1), usage: { context: { used_percentage: 3 } } } } } })
  send(3, 'nothing')
  app.stdin.end()
  let out = ''
  for await (const d of app.stdout) out += d
  const [list, read, none] = out.trim().split('\n').map(l => JSON.parse(l))
  assert.equal(list.result.tools[0]._meta['openai/ui'].entrypoints[0].resourceUri, 'ui://tokencostlens/line')
  const rows = JSON.parse(read.result.contents[0].text).children.map(r => r.children.map(p => p.children[0]))
  assert.deepEqual(rows, [['context ░░░░░░░░░░ 3%', '5h █░░░░░░░░░ 8% · 1h 30m', 'week █░░░░░░░░░ 6% · 1h 30m'], ['today $0.00']])
  assert.equal(none.error.code, -32601)
})
