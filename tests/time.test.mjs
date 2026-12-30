// The time slice: a part of the time holds exactly its calls, each with the same facts as in the whole, and the strip picks what it says.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import * as fc from 'fast-check'
import { overview } from '../page/overview/data.mjs'
import { openChrome, startApp } from './app.mjs'
import { conversations, readAll } from './invent.mjs'

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`)

test('Any cuts through the time add up to the whole, and a call keeps its number, prompts, call before and cost.', () => {
  fc.assert(fc.property(conversations, fc.array(fc.nat(1000), { minLength: 1, maxLength: 3 }), (list, cuts) => {
    const records = readAll(list)
    for (const [tool, side] of Object.entries(overview(records))) {
      if (!side.calls.length) continue
      const times = side.calls.map(c => c.time), from = Math.min(...times), to = Math.max(...times) + 1
      const edges = [from, ...cuts.map(c => Math.round(from + (to - from) * c / 1000)).sort((a, b) => a - b), to]
      const whole = new Map(side.spikes.talks.flatMap(t => t.calls.map(c => [c.raw.id, c])))
      for (const { calls } of side.spikes.talks) assert.deepEqual(calls.map(c => c.number), calls.map((c, i) => i + 1))
      const parts = edges.slice(1).map((end, i) => [edges[i], end, overview(records, { from: edges[i], to: end })[tool]])
      close(parts.reduce((t, [, , p]) => t + p.total, 0), side.total)
      assert.equal(parts.reduce((t, [, , p]) => t + p.calls.length, 0), side.calls.length)
      for (const [a, b, part] of parts) for (const talk of part.spikes.talks) talk.calls.forEach((c, i) => {
        const w = whole.get(c.raw.id), facts = x => [x.number, x.prior?.raw.id, x.gap, x.talk.first.text, x.prompt.text, x.prompt.index]
        assert.ok(c.time >= a && c.time < b)
        assert.equal(c.index, i)
        assert.deepEqual(facts(c), facts(w))
        c.kinds.forEach((v, k) => close(v, w.kinds[k]))
      })
    }
  }), { numRuns: 300 })
})

test('A day, hours in it and all time are picked on the strip, and the page follows.', async t => {
  const noon = (ago, hour) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ago, hour).toISOString() }
  // $1, $2 and $4 of input at $4 per million: two calls four days ago, one two days ago.
  const line = (timestamp, id, input, model = 'claude-opus-5-6') => ({ type: 'assistant', timestamp, cwd: '/work/garden', requestId: 'r' + id, message: { id, model, content: [], usage: { input_tokens: input, output_tokens: 0 } } })
  const url = await startApp(t, home => {
    const folder = path.join(home, 'claude/projects/garden')
    fs.mkdirSync(folder, { recursive: true })
    fs.writeFileSync(path.join(folder, 'talk.jsonl'), [{ type: 'user', timestamp: noon(4, 8), cwd: '/work/garden', message: { role: 'user', content: 'Plant the apples' } },
      line(noon(4, 9), 'one', 250000), line(noon(4, 15), 'two', 500000), line(noon(2, 12), 'three', 1000000), line(noon(1, 9), 'four', 1000, 'an-unknown-model')].map(l => JSON.stringify(l) + '\n').join(''))
  })
  const page = await openChrome(t, { viewport: { width: 1280, height: 900 } })
  if (!page) return
  const total = () => page.locator('.intro .total').innerText(), col = (row, i) => page.getByRole('group', { name: row }).locator('.col').nth(i)
  await page.goto(url + 'costs#claude')
  await page.locator('.intro .when').click()
  assert.equal(await total(), '$7.00')
  await col('Days', 0).click()
  assert.equal(await total(), '$3.00')
  // From 2 PM to 6 PM: the band follows before the button is let go.
  const [a, b] = [await col('Hours', 14).boundingBox(), await col('Hours', 17).boundingBox()]
  await page.mouse.move(a.x + 5, a.y + 20)
  await page.mouse.down()
  await page.mouse.move(b.x + 5, b.y + 20, { steps: 3 })
  assert.equal(await total(), '$2.00')
  await page.mouse.up()
  assert.equal(await total(), '$2.00')
  assert.match(await page.locator('.intro .when').innerText(), /, 2 PM – 6 PM$/)
  await page.getByRole('button', { name: 'Whole day' }).click()
  assert.equal(await total(), '$3.00')
  // A day with only a call that has no price is not a day without calls.
  await col('Days', 3).click()
  assert.equal(await page.locator('.intro .unpriced').innerText(), ' · 1 call not priced')
  assert.equal(await page.getByText('No Claude Code calls in this time.').count(), 0)
  await page.getByRole('button', { name: 'Today' }).click()
  assert.equal(await total(), '$0.00')
  await page.getByText('No Claude Code calls in this time.').waitFor()
  await page.getByRole('button', { name: 'Back to all time' }).first().click()
  assert.equal(await total(), '$7.00')
})
