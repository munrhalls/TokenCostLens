// Quota units: the sum behind them, what they fall back on, and the page that shows them.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { build } from '../costs.mjs'
import { convert, quotaOf } from '../page/overview/unit.mjs'
import { readClaude } from '../read-claude.mjs'
import { openChrome, startApp } from './app.mjs'
import { textOf, write } from './invent.mjs'

const T = Date.parse('2026-12-01T10:00:00Z'), H = 3600000, iso = t => new Date(t).toISOString()
const ask = t => ({ type: 'user', timestamp: iso(t), message: { content: 'Do it' }, promptSource: 'typed' })
// Sonnet output, so the dollars only depend on the tokens.
const call = (id, t, output, entrypoint = 'cli') => ({ type: 'assistant', timestamp: iso(t), entrypoint, requestId: id, message: { id, model: 'claude-sonnet-4-5', content: [], usage: { input_tokens: 0, output_tokens: output } } })
const hit = (t, reset, rateLimitType = 'five_hour') => ({ type: 'assistant', timestamp: iso(t), quotaLimits: { status: 'rejected', resetsAt: reset / 1000, rateLimitType }, message: { model: '<synthetic>', content: [] } })
const read = (name, ...lines) => readClaude(lines.map(l => JSON.stringify(l)).join('\n'), `/x/${name}.jsonl`)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9 * Math.abs(b), `${a} is not ${b}`)

test('A used-up window is 100 units, claude -p counts 1.5 times, and dollars come back exactly', () => {
  const records = [read('a', ask(T), call('1', T + 1000, 100000), call('2', T + 2000, 100000, 'sdk-cli'), hit(T + H, T + 4 * H), hit(T + 2 * H, T + 4 * H), hit(T + H, T + 90 * H, 'seven_day'), call('3', T + 3 * H, 100000)), read('agent-b', ask(T), call('4', T + 3 * H, 1000))]
  const side = build(records).claude, hits = records.flatMap(r => r.hits), calls = side.priced.flatMap(c => c.calls), before = calls.map(c => [c.cost, ...c.dollars])
  assert.equal(hits.length, 2)
  assert.deepEqual(calls.map(c => c.by).sort(), ['agent', 'chat', 'chat', 'print'])
  const quota = quotaOf(side, hits, 'claude_max')
  assert.equal(quota.hits.length, 1) // the second refusal is the same window
  convert(side, quota)
  const units = id => calls.find(c => c.id === 'a/' + id).cost
  near(units(1) + units(2), 100)
  near(units(2), 1.5 * units(1))
  near(units(3), units(1))
  for (const c of calls) near(c.dollars.reduce((a, b) => a + b), c.cost)
  convert(side, null)
  assert.deepEqual(calls.map(c => [c.cost, ...c.dollars]), before)
})

test('One odd window does not move the middle, and without hits only Pro has a value', () => {
  const lines = [100000, 5000, 110000, 90000].flatMap((n, i) => [call('c' + i, T + i * 24 * H, n), hit(T + i * 24 * H + 1000, T + i * 24 * H + 4 * H)])
  const records = [read('a', ask(T), ...lines)], side = build(records).claude, quota = quotaOf(side, records[0].hits, 'claude_pro')
  // Asked at the very time of the odd one, whose $1 looks like 20 times as many units.
  near(quota.at(quota.hits[1].time), quota.hits[0].per)
  assert.equal(quotaOf(side, [], 'claude_max'), null)
  assert.ok(quotaOf(side, [], 'claude_pro').at(T) > 0)
})

// The page itself: real trace, real app, real clicks. The prompt holds an amount of its own, which must never change.
test('Dollars stay the default, quota units and their ranges come and go without a trace, and Codex and the account stay out of it', async t => {
  const url = await startApp(t, home => {
    fs.mkdirSync(path.join(home, 'claude/projects/shop'), { recursive: true })
    fs.writeFileSync(path.join(home, 'claude/.claude.json'), JSON.stringify({ oauthAccount: { organizationType: 'claude_max', emailAddress: 'secret@example.com' } }))
    const spend = { ...ask(T), message: { content: 'Spend $5 or 100 units' } }
    fs.writeFileSync(path.join(home, 'claude/projects/shop/a.jsonl'), [spend, call('1', T + 1000, 100000), call('2', T + 2000, 100000, 'sdk-cli'), hit(T + H, T + 4 * H)].map(l => JSON.stringify(l)).join('\n'))
    fs.mkdirSync(path.join(home, 'codex/sessions'), { recursive: true })
    fs.writeFileSync(path.join(home, 'codex/sessions/b.jsonl'), textOf(write({ tool: 'codex', folder: '/work/garden', minute: 0, sub: false, events: [{ kind: 'prompt', text: 'Plan' }, { kind: 'call', id: 'c', model: 'gpt-5.5', read: 0, write5m: 0, write1h: 0, input: 100000, output: 1000, twice: false, fast: false, us: false, searches: 0 }], extra: null })))
  })
  const sent = await (await fetch(url + 'traces')).text()
  assert.match(sent, /"plan":"claude_max"/)
  assert.doesNotMatch(sent, /secret@example\.com/)

  const page = await openChrome(t, { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }), errors = []
  if (!page) return
  page.on('pageerror', e => errors.push(e.message))
  const main = page.locator('main'), total = page.locator('.intro .total'), all = () => main.evaluate(e => e.textContent), says = async s => assert.equal((await total.textContent()).replaceAll('\u2063', ''), s)
  await page.goto(url + 'costs#claude')
  await page.getByRole('button', { name: 'Quota units' }).waitFor()
  const inDollars = await all()
  await says('$3.00')

  await page.getByRole('button', { name: 'Quota units' }).click()
  await says('100 units')
  const inUnits = await all()
  assert.doesNotMatch(inUnits.replaceAll('Spend $5', ''), /\$\d/)
  await page.getByRole('button', { name: 'Hold to see ranges' }).hover()
  await page.mouse.down()
  await says('45.0–155')
  assert.match(await all(), /Spend \$5 or 100 units/)
  await page.mouse.up()
  assert.equal(await all(), inUnits)

  await page.getByRole('button', { name: 'How it’s measured' }).click()
  const steps = page.locator('dialog')
  assert.match(await steps.innerText(), /100 units[^]*\$3\.75[^]*26\.7 units/) // $1.50 of chat and $1.50 of claude -p counted 1.5 times
  assert.doesNotMatch(await steps.innerHTML(), /NaN|Infinity|undefined/)
  await page.keyboard.press('Escape')
  await steps.waitFor({ state: 'detached' })

  await page.locator('.switch a[data-tool=codex]').click()
  await page.getByRole('heading', { name: 'Your Codex costs' }).waitFor()
  assert.match(await total.textContent(), /^\$/)
  assert.doesNotMatch(await all(), /\u2063/)
  await page.locator('.switch a[data-tool=claude]').click()
  await page.getByRole('heading', { name: 'Your Claude Code costs' }).waitFor()
  await says('100 units')
  await page.getByRole('button', { name: 'Back to dollars' }).click()
  assert.equal(await all(), inDollars)
  assert.deepEqual(errors, [])
})
