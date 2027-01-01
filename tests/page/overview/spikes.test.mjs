// Clicks through one level of the cost spikes: a kind opens in place, a spike opens in view, Close returns to where the click was.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { openChrome, startApp } from '../../tools/app.mjs'
import { textOf, write } from '../../tools/invent.mjs'

test('A kind of spike opens in place, a spike opens in view, and Close returns to it.', async t => {
  // 30 calls: one with a large output and one with a large cache write are the only spikes.
  const events = Array.from({ length: 30 }, (_, i) => ({ kind: 'call', id: 'c' + i, model: 'claude-opus-5-6', read: 1000, write5m: i === 20 ? 900000 : 0, write1h: 0, input: 10, output: i === 10 ? 300000 : 100, twice: false, fast: false, us: false, searches: 0 }))
  const url = await startApp(t, home => {
    const folder = path.join(home, 'claude/projects/shop')
    fs.mkdirSync(folder, { recursive: true })
    fs.writeFileSync(path.join(folder, 'garden.jsonl'), textOf(write({ tool: 'claude', folder: '/work/garden', minute: 0, sub: false, events: [{ kind: 'prompt', text: 'Plan the garden' }, ...events], extra: null })))
  })
  const page = await openChrome(t, { viewport: { width: 1280, height: 800 } }), errors = []
  if (!page) return
  page.on('pageerror', e => errors.push(e.message))
  // Scrolling is smooth, so wait until it is there.
  const inView = async (target, what) => {
    for (let i = 0; i < 50; i++) { const b = await target.boundingBox(); if (b && b.y >= 0 && b.y < 800) return; await page.waitForTimeout(100) }
    assert.fail(what + ' is out of view')
  }
  await page.goto(url + 'costs#claude/calls')
  await page.getByRole('heading', { name: 'All 2 call spikes, summed up' }).waitFor()

  const explain = page.getByRole('button', { name: 'Explanation' }).first(), meaning = page.locator('.meaning').first()
  assert.equal(await meaning.isVisible(), false)
  await explain.click()
  assert.match(await meaning.innerText(), /Dashed line/)
  await explain.click()
  assert.equal(await meaning.isVisible(), false)

  const [output, cache] = [page.locator('.kind', { hasText: 'Output' }), page.locator('.kind', { hasText: 'Cache write' })]
  // One kind at a time. The clicked bar stays where it is, also when the kind above it closes.
  const [first, second] = await page.locator('.kind').evaluateAll(list => list.map(k => k.innerText.startsWith('Output'))).then(([top]) => top ? [output, cache] : [cache, output])
  const top = kind => kind.locator('.sort').evaluate(b => b.getBoundingClientRect().top)
  await first.locator('.sort').click()
  await second.locator('.sort').evaluate(b => b.scrollIntoView({ block: 'center' }))
  const before = await top(second)
  await second.locator('.sort').click()
  assert.ok(Math.abs(await top(second) - before) < 2, 'the clicked bar moved')
  assert.equal(await first.locator('.inside').isVisible(), false, 'the other kind closes')
  if (first === cache) await cache.locator('.sort').click()
  assert.match(await cache.locator('.inside').innerText(), /Call 21/)
  await output.locator('.sort').click()
  assert.match(await output.locator('.inside').innerText(), /Call 11/)

  const spike = output.locator('.inside a')
  await spike.click()
  assert.equal(await output.locator('.talk').count(), 1, 'it opens under the clicked list')
  assert.equal(await spike.getAttribute('aria-current'), 'true')
  await inView(page.locator('.talk'), 'the opened spike')
  await inView(page.locator('.levels'), 'the levels')
  assert.match(await page.locator('.talk').innerText(), /Call 11, \$6\.00[^]*Spike 1 of 2/)
  assert.equal(await page.locator('.talk .anatomy li').count(), 6, 'every kind of cost, zeros too')
  // Every column opens, not only the spikes.
  const { width, height } = await page.locator('.talk svg[role=img]').boundingBox()
  await page.locator('.talk svg[role=img]').click({ position: { x: width * 5.5 / 30, y: height * (30 + 119) / 194 } })
  assert.match(await page.locator('.talk').innerText(), /Call 6, [^]*Not a spike/)
  await page.getByRole('button', { name: 'Close' }).click()
  assert.equal(await page.locator('.talk').count(), 0)
  await inView(spike, 'the spike that was clicked')
  assert.equal(await spike.getAttribute('aria-current'), null)
  assert.deepEqual(errors, [])
})
