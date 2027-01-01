// What --json prints for Codex, and nothing private in it.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { list } from '../../costs/prices.mjs'
import { call, jsonl, prompt } from '../tools/codex-trace.mjs'

function priceChange(change) {
  // Synthetic, offline price change from $40 to $60 per million output tokens.
  const prices = structuredClone(list)
  prices.models['gpt-6.3-astra'] = [
    { read: '2027-01-01T00:00:00Z', rates: [0.4, 10, 20, 8, 40] },
    { read: change, rates: [0.4, 10, 20, 8, 60] }
  ]
  return 'data:application/json,' + encodeURIComponent(JSON.stringify(prices))
}

test('Codex --json prices active and archived calls once at the rate in effect for each call.', t => {
  const home = mkdtempSync(join(tmpdir(), 'codex-costs-'))
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 5 }))
  const active = join(home, 'sessions'), archive = join(home, 'archived_sessions')
  mkdirSync(active)
  mkdirSync(archive)

  const change = '2028-01-01T00:00:00Z'
  const rows = [
    { type: 'session_meta', payload: { cwd: '/private-workspace/garden', thread_source: 'user' } },
    prompt('a', 'private-prompt-compare'),
    { ...call('a', 'one', { input_tokens: 0, output_tokens: 1000 }), timestamp: '2027-12-31T23:59:59Z' },
    { ...call('a', 'two', { input_tokens: 0, output_tokens: 2000 }), timestamp: change }
  ]
  writeFileSync(join(active, 'current.jsonl'), jsonl(rows))
  writeFileSync(join(archive, 'copy.jsonl'), jsonl(rows))
  writeFileSync(join(archive, 'older.jsonl'), jsonl([
    { type: 'session_meta', payload: { cwd: '/private-workspace/shop', thread_source: 'user' } },
    prompt('b', 'private-prompt-plan'), call('b', 'three', { input_tokens: 0, output_tokens: 500 })
  ]))

  writeFileSync(join(active, 'incomplete.jsonl'), jsonl([
    call('c', 'early', { input_tokens: 0, output_tokens: 1000 }),
    call('c', 'review', { input_tokens: 0, output_tokens: 1000 }, 'codex-auto-review')
  ]))

  const output = execFileSync(process.execPath, ['start.mjs', '--json'], {
    cwd: new URL('../../', import.meta.url), encoding: 'utf8', timeout: 30000,
    env: {
      ...process.env, CODEX_HOME: home, CLAUDE_CONFIG_DIR: join(home, 'empty'),
      TOKENCOSTLENS_PRICES: priceChange(change)
    }
  })
  // Check all of stdout, including fields added to the summary in the future.
  assert.doesNotMatch(output, /private-prompt|private-workspace|codex-costs-/)
  const { codex } = JSON.parse(output)
  assert.equal(codex.total, 0.22)
  assert.equal(codex.found, 0.22)
  assert.deepEqual(codex.incomplete, { total: 0, noCall: 0, noPrompt: 1, noPrice: 1, damaged: 0 })

  assert.deepEqual(codex.projects.map(p => [p.name, p.total]), [['garden', 0.16], ['No folder in the trace', 0.04], ['shop', 0.02]])
  const [garden, shop] = codex.conversations
  assert.deepEqual([garden.total, shop.total], [0.16, 0.02])
  assert.deepEqual(garden.mostExpensiveCall, { number: 2, model: 'gpt-6.3-astra', cost: 0.12 })
  assert.deepEqual(codex.jumps, [
    { project: 'garden', conversation: garden.id, call: 2, model: 'gpt-6.3-astra', from: 0.04, cost: 0.12 }
  ])
})
