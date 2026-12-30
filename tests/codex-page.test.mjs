import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { openChrome, startApp } from './app.mjs'
import { call, jsonl, prompt } from './codex/trace.mjs'

test('Codex shows how cached tokens reduce fresh input and marks the matching counts in the trace.', async t => {
  const usage = { input_tokens: 12000, cached_input_tokens: 8000, cache_write_input_tokens: 3000, output_tokens: 500 }
  const url = await startApp(t, home => {
    const folder = join(home, 'codex', 'sessions')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'garden.jsonl'), jsonl([prompt('a', 'Plant'), call('a', 'one', usage)]))
  }, { TOKENCOSTLENS_PRICES: 'data:application/json,{}' })
  const page = await openChrome(t)
  if (!page) return
  await page.goto(url + 'costs#codex')
  await page.locator('.top .checked').waitFor()
  const prompts = page.locator('section.list', { has: page.getByRole('heading', { name: 'Top 25 prompts' }) })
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
