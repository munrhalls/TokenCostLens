// Opens the Costs page on an invented Codex trace and clicks from a day down to one call.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { openChrome, startApp } from '../tools/app.mjs'
import { call, jsonl, prompt } from '../tools/codex-trace.mjs'

test('Codex opens the most expensive call in the selected day and shows its cache math and trace.', async t => {
  const usage = { input_tokens: 12000, cached_input_tokens: 8000, cache_write_input_tokens: 3000, output_tokens: 500 }
  const url = await startApp(t, home => {
    const folder = join(home, 'codex', 'sessions')
    mkdirSync(folder, { recursive: true })
    // One prompt spans midnight. Yesterday's $1 call must not win over today's $0.04 and $0.0612.
    writeFileSync(join(folder, 'garden.jsonl'), jsonl([
      prompt('a', 'Plant'),
      { ...call('a', 'one', { input_tokens: 0, output_tokens: 25000 }), timestamp: '2026-12-01T23:59:00Z' },
      { ...call('a', 'two', { input_tokens: 0, output_tokens: 1000 }), timestamp: '2026-12-02T00:01:00Z' },
      { ...call('a', 'three', usage), timestamp: '2026-12-02T00:02:00Z' }
    ]))
  }, { TOKENCOSTLENS_PRICES: 'data:application/json,{}' })
  const page = await openChrome(t, { timezoneId: 'UTC' })
  if (!page) return
  await page.clock.setFixedTime(new Date('2026-12-02T12:00:00Z'))
  await page.goto(url + 'costs#codex')
  await page.locator('.top .checked').waitFor()
  const prompts = page.locator('section.list', { has: page.getByRole('heading', { name: 'Top 25 prompts' }) })
  const amount = prompts.locator('.item .track b')
  assert.equal(await amount.innerText(), '$1.10')
  await page.locator('.intro .when').click()
  await page.getByRole('button', { name: 'Today' }).click()
  assert.equal(await amount.innerText(), '$0.10')
  await prompts.locator('.item').click()
  await prompts.getByRole('button', { name: 'Check this number' }).click()
  const check = prompts.locator('.check')
  const rows = await check.locator('tr').evaluateAll(rows => rows.slice(1).map(row =>
    Array.from(row.cells, cell => cell.querySelector('small')?.textContent ?? cell.textContent)))
  assert.deepEqual(rows, [
    ['cached_input_tokens', '8,000', '$0.40', '$0.003200'],
    ['cache_write_input_tokens', '3,000', '$10.00', '$0.030000'],
    ['input_tokens: 12,000, less 11,000 cached', '1,000', '$8.00', '$0.008000'],
    ['output_tokens', '500', '$40.00', '$0.020000'],
    ['Cost of this call', '', '', '$0.061200']
  ])
  await check.getByRole('button', { name: 'Show the line' }).click()
  await check.locator('pre b').first().waitFor()
  assert.deepEqual(await check.locator('pre b').allTextContents(), Object.entries(usage).map(([k, v]) => JSON.stringify(k) + ':' + v))
})

test('The Codex total and both charts are the hand-made sums of the calls.', async t => {
  const at = (minute, row) => ({ ...row, timestamp: new Date(Date.UTC(2026, 11, 1, 10, minute)).toISOString() })
  const usage = (input_tokens, cached_input_tokens, cache_write_input_tokens, output_tokens) => ({ input_tokens, cached_input_tokens, cache_write_input_tokens, output_tokens })
  const url = await startApp(t, home => {
    const folder = join(home, 'codex', 'sessions')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'garden.jsonl'), jsonl([
      at(0, prompt('a', 'Plant')),
      at(0, call('a', 'one', usage(100000, 0, 0, 1000))),
      // 40 minutes later 10,000 of the 100,000 tokens are still cached: 90,000 are sent again, 5,000 are new.
      at(40, call('a', 'two', usage(135000, 10000, 30000, 2000))),
      at(41, call('a', 'three', usage(200000, 150000, 0, 10000), 'gpt-6-luna'))
    ]))
  })
  const page = await openChrome(t)
  if (!page) return
  await page.goto(url + 'costs#codex')
  await page.locator('section.list').first().waitFor()
  const label = chart => page.locator(`.top ${chart} svg[role=img]`).getAttribute('aria-label')
  // Per million: Astra $8 input, $10 written, $0.40 cached, $40 output; Luna $0.10, none written, $0.01, $0.50.
  // Astra 0.84 + 0.72 + 0.30 + 0.12 + 0.004 = 1.984. Luna 0.005 + 0.005 + 0.0015 = 0.0115.
  assert.equal(await page.locator('.intro .total').innerText(), '$2.00')
  assert.equal(await label('.model'), 'Astra $1.98, Other $0.01')
  assert.equal(await label('.cache'), 'Input $0.85, Input re-sent $0.72, Cache write $0.30, Output $0.13, Cache read $0.01')
})
