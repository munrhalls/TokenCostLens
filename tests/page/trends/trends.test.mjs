// Opens the Compare page on invented Claude Code traces and compares what it says with sums made by hand.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { openChrome, startApp } from '../../tools/app.mjs'

test('The Compare page says more or less as the calls do, compares only like with like, and its parts add up to the total.', async t => {
  const OPUS = 'claude-opus-5-6', SONNET = 'claude-sonnet-5-6'
  // Now is Wednesday 16 December, 12:00. Opus input costs $4 per million, Sonnet output $10.
  const calls = [
    // day of December, hour, dollars
    [3, 10, 2], [8, 10, 4],
    [10, 10, 16], // last week, but after Wednesday noon
    [15, 9, 3],
    [15, 18, 8], // yesterday, but after noon
    [16, 9, 3], [16, 10, 2, SONNET],
  ]
  const time = (day, hour) => new Date(Date.UTC(2026, 11, day, hour)).toISOString()
  const answer = (timestamp, id, model, input_tokens, output_tokens, effort) => ({ type: 'assistant', timestamp, effort, requestId: 'r' + id, message: { id, model, content: [], usage: { input_tokens, output_tokens } } })
  const url = await startApp(t, home => {
    const folder = path.join(home, 'claude/projects/garden')
    fs.mkdirSync(folder, { recursive: true })
    const lines = calls.flatMap(([day, hour, dollars, model = OPUS], i) => [{ type: 'user', timestamp: time(day, hour), message: { role: 'user', content: 'Prompt ' + i } },
      model === OPUS ? answer(time(day, hour), 'c' + i, model, dollars * 250000, 0, 'high') : answer(time(day, hour), 'c' + i, model, 0, dollars * 100000)])
    fs.writeFileSync(path.join(folder, 'talk.jsonl'), [...lines, answer(time(16, 11), 'x', 'an-unknown-model', 1000, 0)].map(l => JSON.stringify(l) + '\n').join(''))
  })
  const page = await openChrome(t, { viewport: { width: 1400, height: 1000 }, timezoneId: 'UTC' })
  if (!page) return
  await page.clock.setFixedTime(new Date('2026-12-16T12:00:00Z'))
  await page.goto(url + 'simple#claude')
  await page.locator('.period').first().waitFor()
  // Of each box: the change, this amount and the one before.
  const boxes = i => page.locator('.period').nth(i).locator('.box').evaluateAll(l => l.map(b => [b.querySelector('.line > :last-child'), ...b.querySelectorAll('.row2 > b')].map(e => e.textContent)))
  assert.deepEqual(await boxes(0), [['▲ $2.00 more', '$5.00', '$3.00'], ['▼ $0.50 less', '$2.50', '$3.00']], 'today')
  assert.deepEqual(await boxes(1), [['▲ $12.00 more', '$16.00', '$4.00'], ['the same', '$4.00', '$4.00']], 'this week')
  // The traces begin on 3 December, so there is no November to compare with.
  assert.deepEqual(await boxes(2), [['no comparison', '$38.00', 'no traces'], ['no comparison', '$5.43', 'no traces']], 'this month')

  const made = () => page.locator('.anatomy .lists > div').evaluateAll(l => l.map(list => [...list.querySelectorAll('.part')].filter(r => r.querySelector('.amount')).map(r => [r.firstChild, ...r.querySelectorAll('.amount')].map(e => e.textContent))))
  assert.deepEqual(await made(), [
    [['Opus', '$3.00 60.0%', '$3.00 100%'], ['Sonnet', '$2.00 40.0%', '$0.00 0%']],
    [['High', '$3.00 60.0%', '$3.00 100%'], ['Not recorded', '$2.00 40.0%', '$0.00 0%']],
    [['Input, search', '$3.00 60.0%', '$3.00 100%'], ['Output', '$2.00 40.0%', '$0.00 0%']],
  ])
  await page.getByText('Today: 1 call not priced').waitFor()

  // A finished day is compared with the whole day before, here one without calls.
  await page.getByRole('button', { name: '‹' }).first().click()
  assert.deepEqual(await boxes(0), [['▲ $11.00 more', '$11.00', '$0.00'], ['no comparison', '$5.50', '–']], 'yesterday')
})
