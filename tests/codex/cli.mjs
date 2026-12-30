import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { call, jsonl, prompt } from './trace.mjs'

test('Codex --json counts an archived copy once and identifies the most expensive call.', t => {
  const home = mkdtempSync(join(tmpdir(), 'codex-costs-'))
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 5 }))
  const active = join(home, 'sessions'), archive = join(home, 'archived_sessions')
  mkdirSync(active)
  mkdirSync(archive)
  const rows = [
    { type: 'session_meta', payload: { cwd: '/work/garden', thread_source: 'user' } },
    prompt('a', 'Compare'),
    call('a', 'one', { input_tokens: 0, output_tokens: 1000 }),
    call('a', 'two', { input_tokens: 0, output_tokens: 2000 })
  ]
  writeFileSync(join(active, 'current.jsonl'), jsonl(rows))
  writeFileSync(join(archive, 'copy.jsonl'), jsonl(rows))
  writeFileSync(join(archive, 'older.jsonl'), jsonl([
    prompt('b', 'Plan'), call('b', 'three', { input_tokens: 0, output_tokens: 500 })
  ]))

  const output = execFileSync(process.execPath, ['start.mjs', '--json'], {
    cwd: new URL('../../', import.meta.url), encoding: 'utf8', timeout: 30000,
    env: { ...process.env, CODEX_HOME: home, CLAUDE_CONFIG_DIR: join(home, 'empty') }
  })
  const { codex } = JSON.parse(output)
  assert.deepEqual(codex.conversations.map(c => c.total), [0.12, 0.02])
  assert.equal(codex.total.toFixed(8), '0.14000000')
  assert.deepEqual(codex.conversations[0].mostExpensiveCall, { number: 2, model: 'gpt-6.3-astra', cost: 0.08 })
})
