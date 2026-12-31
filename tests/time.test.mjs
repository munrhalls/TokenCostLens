// The time slice: a part of the time holds exactly its calls, each with the same facts as in the whole, and the strip picks what it says.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import * as fc from 'fast-check'
import { overview, peakDay, peakHour } from '../page/overview/data.mjs'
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
  assert.equal(await page.locator('.intro .unpriced').textContent(), ' · 1 call not priced')
  assert.equal(await page.getByText('No Claude Code calls in this time.').count(), 0)
  await page.getByRole('button', { name: 'Today' }).click()
  assert.equal(await total(), '$0.00')
  await page.getByText('No Claude Code calls in this time.').waitFor()
  await page.getByRole('button', { name: 'Back to all time' }).first().click()
  assert.equal(await total(), '$7.00')
})

test('Peak day and continuous hour open the exact calls on either tool', async t => {
  const { write, textOf } = await import('./invent.mjs')
  const url = await startApp(t, home => {
    for (const tool of ['claude', 'codex']) {
      const folder = path.join(home, tool, tool === 'claude' ? 'projects/garden' : 'sessions')
      fs.mkdirSync(folder, { recursive: true })
      for (const [i, minute] of [1428, 1459, 1488, 3000].entries()) {
        const events = [{ kind: 'prompt', text: 'Plant apples' }, { kind: 'call', id: i + 1, model: tool === 'claude' ? 'claude-opus-5-6' : 'gpt-6.3-astra',
          input: [100000, 90000, 10000, 160000][i], read: 0, write5m: 0, write1h: 0, output: 0, searches: 0 }]
        fs.writeFileSync(path.join(folder, i + '.jsonl'), textOf(write({ tool, events, minute, folder: '/work/garden' })))
      }
    }
  })
  const page = await openChrome(t, { timezoneId: 'UTC' })
  if (!page) return
  await page.clock.setFixedTime(new Date('2026-01-05T12:00Z'))
  for (const tool of ['claude', 'codex']) {
    await page.goto(url + 'costs#' + tool)
    for (const [i, cost] of (tool === 'claude' ? ['$0.64', '$0.76'] : ['$1.28', '$1.52']).entries()) {
      const peak = page.locator('.peak').nth(i)
      assert.equal(await peak.locator('b').last().innerText(), cost)
      await peak.click()
      assert.equal(await page.locator('.intro .total').innerText(), cost)
      if (i) {
        const hours = page.getByRole('group', { name: 'Hours' })
        assert.equal(await hours.locator('.on').count(), 2)
        const edges = await hours.locator('u').evaluateAll(nodes => nodes.map(n => parseFloat(n.style.left)))
        assert.ok(Math.abs(edges[0] * .48 - 23.8) < .001)
        assert.ok(Math.abs((edges[1] - edges[0]) * .48 - 1) < .001)
      }
      if (i) assert.match(await page.locator('.intro .when').innerText(), /Jan 1, 11:48:02 PM – Jan 2, 12:48:02 AM/)
      await page.locator('.intro .reset').click()
    }
    await page.locator('.intro .when').click()
    assert.equal(await page.locator('.strip').count(), 1)
    await page.getByRole('button', { name: 'Last 7 days' }).click()
    const before = await page.locator('.intro .when').innerText()
    await page.locator('.peak').last().click()
    const windowName = await page.locator('.intro .when').innerText()
    const other = tool === 'claude' ? 'codex' : 'claude'
    await page.locator('.switch [data-tool=' + other + ']').click()
    await page.locator('html[data-tool=' + other + ']').waitFor()
    assert.equal(await page.locator('.intro .when').innerText(), windowName)
    assert.equal(await page.locator('.intro .total').innerText(), other === 'claude' ? '$0.76' : '$1.52')
    await page.locator('.previous').click()
    assert.equal(await page.locator('.intro .when').innerText(), before)
    await page.locator('.intro .reset').click()
  }
  await page.setViewportSize({ width: 960, height: 800 })
  await page.clock.setFixedTime(new Date('2026-04-12T12:00Z'))
  await page.reload()
  const months = page.getByRole('group', { name: 'Months' })
  await months.waitFor()
  assert.equal(await page.getByRole('group', { name: 'Days' }).locator('.col').count(), 3)
  await page.locator('.peak').last().click()
  assert.equal(await page.getByRole('group', { name: 'Hours' }).locator('.on').count(), 2)
  assert.ok(await page.locator('.timeline').evaluate(e => e.scrollWidth <= e.clientWidth))
  assert.equal(await page.locator('.said:focus').count(), 1)
  await page.getByRole('group', { name: 'Days' }).focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.locator('.cols:focus').getAttribute('aria-label'), 'Days')
  assert.equal(await page.getByRole('group', { name: 'Days' }).locator('.on small').innerText(), '2')

})

test('No peaks from missing prices, missing times or a single burst', () => {
  const time = +new Date(2026, 2, 1, 23, 55)
  const calls = [{ cost: 50 }, { time: time - 86400000, cost: null }, { time, cost: 2 }]
  assert.equal(peakDay(calls), null)
  assert.equal(peakHour(calls), null)
  calls.push({ time: time + 600000, cost: 1 })
  assert.equal(peakHour(calls), null)
  assert.equal(peakDay(calls).cost, 2)
  assert.equal(peakDay(calls, { from: time, to: time + 3600000 }), null)
})

test('Rolling hour agrees with exhaustive search and opens the same total inside the range', () => {
  const hour = 3600000, from = 100000000, to = from + 4 * hour
  fc.assert(fc.property(fc.array(fc.record({ time: fc.integer({ min: from - hour, max: to + hour }), cost: fc.integer({ min: 1, max: 100 }) })), calls => {
    const active = calls.filter(c => c.time >= from && c.time < to)
    const best = peakHour(calls, { from, to }, to)
    const times = active.map(c => c.time)
    if (Math.max(...times) - Math.min(...times) < hour) return assert.equal(best, null)
    const total = start => active.reduce((s, c) => s + (c.time >= start && c.time < start + hour ? c.cost : 0), 0)
    assert.ok(best.from >= from && best.to <= to)
    assert.equal(best.to - best.from, hour)
    assert.equal(best.cost, Math.max(...times.map(total)))
    assert.equal(best.cost, total(best.from))
  }), { numRuns: 500 })
})
