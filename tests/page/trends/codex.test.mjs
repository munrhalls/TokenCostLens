// Opens the Compare page on invented Codex traces and compares what it says with sums made by hand.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { openChrome, startApp } from '../../tools/app.mjs'
import { call, jsonl, prompt } from '../../tools/codex-trace.mjs'

test('The Codex side counts each prompt you typed once, and its parts are all the models, levels and kinds of both days.', async t => {
  const at = (day, minute, row) => ({ ...row, timestamp: new Date(Date.UTC(2026, 11, day, 10, minute)).toISOString() })
  const meta = thread_source => ({ type: 'session_meta', payload: { cwd: '/garden', session_id: 's', thread_source } })
  const effort = (turn_id, effort) => ({ type: 'turn_context', payload: { turn_id, effort } })
  const text = s => [{ type: 'text', text: s }]
  const child = (...a) => { const c = call(...a); c.payload.root_turn_id = 'b'; return c }
  const url = await startApp(t, home => {
    const write = (file, rows) => { fs.mkdirSync(path.dirname(path.join(home, file)), { recursive: true }); fs.writeFileSync(path.join(home, file), jsonl(rows) + '\n') }
    // Output per million: Astra $40, Sol $10, Luna $0.50. Astra input: $8.
    write('codex/sessions/talk.jsonl', [
      at(15, 0, meta('user')),
      at(15, 1, effort('a', 'low')), at(15, 1, prompt('a', text('Plant'))), at(15, 2, call('a', '1', { input_tokens: 0, output_tokens: 2000000 }, 'gpt-6-luna')), // $1
      at(16, 0, prompt('x', text('Stop'))), // interrupted before any call
      at(16, 1, effort('b', 'medium')), at(16, 1, prompt('b', text('Water'))), at(16, 2, call('b', '2', { input_tokens: 100000, output_tokens: 30000 })), // $0.80 + $1.20
      at(16, 3, prompt('b', text('Only the beans'))), at(16, 4, call('b', '3', { input_tokens: 0, output_tokens: 25000 })), // sent while Codex works, $1
      at(16, 5, prompt('b', text('<send_user_message_question_reply>\n[{"answer":"Yes"}]'))), at(16, 6, call('b', '4', { input_tokens: 0, output_tokens: 100000 }, 'gpt-6.2-sol')), // $1
    ])
    write('codex/sessions/agent.jsonl', [
      at(16, 2, meta('subagent')), at(16, 2, effort('c', 'high')), at(16, 2, { type: 'response_item', payload: { type: 'agent_message', content: text('Look up beans') } }),
      at(16, 3, child('c', '5', { input_tokens: 0, output_tokens: 50000 })), // $2
    ])
    write('codex/sessions/script.jsonl', [
      at(16, 7, { type: 'session_meta', payload: { cwd: '/garden', session_id: 'e', thread_source: 'user', originator: 'codex_exec' } }),
      at(16, 7, effort('e', 'high')), at(16, 7, prompt('e', text('Count the eggs'))), at(16, 8, call('e', '7', { input_tokens: 0, output_tokens: 25000 })), // $1
    ])
    write('codex/sessions/review.jsonl', [at(16, 2, meta('guardian_review')), at(16, 3, prompt('d', text('Review'))), at(16, 4, call('d', '6', { input_tokens: 9, output_tokens: 9 }, 'codex-auto-review'))])
    write('claude/projects/garden/talk.jsonl', [
      at(17, 0, { type: 'user', message: { role: 'user', content: 'Hi' } }),
      at(17, 1, { type: 'assistant', requestId: 'r', message: { id: 'm', model: 'claude-opus-5-6', content: [], usage: { input_tokens: 1000, output_tokens: 0 } } }),
    ])
  }, { TOKENCOSTLENS_PRICES: 'data:application/json,{}' })
  const page = await openChrome(t, { viewport: { width: 1400, height: 1000 }, timezoneId: 'UTC' })
  if (!page) return
  await page.clock.setFixedTime(new Date('2026-12-16T12:00:00Z'))
  await page.goto(url + 'simple#codex')
  await page.locator('.period').first().waitFor()
  const boxes = await page.locator('.period').first().locator('.box').evaluateAll(l => l.map(b => [...b.querySelectorAll('.row2 > b, .row2 .count')].map(e => e.textContent)))
  assert.deepEqual(boxes, [['$7.00', '$1.00'], [', 2 prompts', '$3.50', ', 1 prompt', '$1.00']])
  const made = await page.locator('.anatomy .lists > div').evaluateAll(l => l.map(list => [...list.querySelectorAll('.part')].filter(r => r.querySelector('.amount')).map(r => [r.firstChild, ...r.querySelectorAll('.amount')].map(e => e.textContent.split(' ')[0]))))
  assert.deepEqual(made, [
    [['Astra', '$6.00', '$0.00'], ['Sol', '$1.00', '$0.00'], ['Luna', '$0.00', '$1.00']],
    [['High', '$3.00', '$0.00'], ['Medium', '$4.00', '$0.00'], ['Low', '$0.00', '$1.00']],
    [['Output', '$6.20', '$1.00'], ['Input', '$0.80', '$0.00']],
  ])
  await page.getByText('Today: 1 reviewer call not priced').waitFor()

  // The next day only Claude Code was used. Coming from its side, Codex still opens on the week, which has calls.
  await page.clock.setFixedTime(new Date('2026-12-17T12:00:00Z'))
  await page.goto(url + 'simple#claude')
  await page.reload()
  await page.getByRole('heading', { name: 'Today: what it is made of' }).waitFor()
  await page.locator('.switch a[data-tool=codex]').click()
  await page.getByRole('heading', { name: 'This week: what it is made of' }).waitFor({ timeout: 5000 })
})
