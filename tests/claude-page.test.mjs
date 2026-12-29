// Opens the Costs page on invented Claude Code traces and compares every amount on it with one worked out here,
// from the tokens and the prices typed in below. Nothing in this file uses the app's own sums.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const REPO = fileURLToPath(new URL('..', import.meta.url))
// Dollars per million: input, written for 5 minutes, written for 1 hour, read from cache, output.
const PRICE = { 'claude-opus-5-6': [4, 5, 8, .2, 20], 'claude-sonnet-5-6': [2, 2.5, 4, .1, 10], 'claude-haiku-4-5': [1, 1.25, 2, .1, 5] }
const FAMILY = { 'claude-opus-5-6': 'Opus', 'claude-sonnet-5-6': 'Sonnet', 'claude-haiku-4-5': 'Haiku' }
const [OPUS, SONNET, HAIKU] = Object.keys(PRICE)

// One call: minute, model, then tokens in the order of the prices, and what of its write is a re-write of an expired cache.
// `old`: written as older versions do, without how long the cache lives. `apart`: its web searches are recorded only in the tool result.
const call = (minute, model, input, w5, w1, read, output, more = {}) => ({ minute, model, input, w5, w1, read, output, ...more })
const TALKS = [
  { file: 'shop/a', folder: '/work/garden', turns: [
    [null, [call(0, OPUS, 100000, 0, 0, 0, 10000)]], // before any prompt: in the total, not in the prompts
    ['Plant the apples', [call(1, OPUS, 5000, 0, 400000, 0, 60000), call(2, OPUS, 1000, 0, 50000, 400000, 90000)]],
    // 70 minutes later the 1-hour cache is gone: 450,000 of these 500,000 tokens were in it before.
    ['Water the beans', [call(72, OPUS, 1000, 0, 500000, 0, 20000, { again1h: 450000 })]],
  ] },
  { file: 'shop/b', folder: '/work/garden', turns: [
    ['Count the carrots', [call(0, SONNET, 3000, 300000, 0, 0, 40300, { old: true }), call(1, HAIKU, 700000, 0, 0, 0, 30000)]],
    // 10 minutes later the 5-minute cache is gone, except for the 100,000 tokens still read from it.
    ['Sort the carrots', [call(2, SONNET, 1000, 0, 0, 300000, 70000), call(12, SONNET, 1000, 250000, 0, 100000, 5000, { again5m: 200000 })]],
  ] },
  ...['bakery', 'candles', 'daisies', 'eggs'].map((word, i) => ({ file: 'shop/' + word, folder: '/work/' + word, turns: [
    ['Open the ' + word, [call(0, [SONNET, HAIKU][i % 2], 201000 * (i + 1), 0, 0, 0, 30000 * (i + 1), [{ searches: 30 }, {}, { searches: 20, apart: true }, {}][i])]],
  ] })),
  // Its own cost total is $7.25 above its call; one more call has a model without a price; its last line is cut off.
  { file: 'shop/session/subagents/late', folder: '/work/eggs', above: 7.25, unpriced: 12345, cutOff: true, turns: [['Close the shop', [call(0, OPUS, 0, 0, 0, 0, 200000)]]] },
]

const dollars = c => {
  const [input, w5, w1, read, output] = PRICE[c.model].map((p, i) => p * [c.input, c.w5, c.w1, c.read, c.output][i] / 1e6)
  const five = (c.again5m ?? 0) * PRICE[c.model][1] / 1e6, hour = (c.again1h ?? 0) * PRICE[c.model][2] / 1e6
  return { 'Cache write': w5 + w1 - five - hour, Output: output, 'Cache read': read, '1h re-write': hour, 'Input, search': input + (c.searches ?? 0) * .01, '5min re-write': five }
}
const cost = calls => calls.reduce((t, c) => Object.values(dollars(c)).reduce((a, b) => a + b, t), 0)
const usd = v => '$' + v.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

function trace(talk, id) {
  const lines = [], own = []
  let n = 0
  const add = (minute, o) => lines.push(JSON.stringify({ timestamp: new Date(Date.UTC(2026, 10, 3, 9, minute)).toISOString(), cwd: talk.folder, sessionId: id, ...o }))
  const answer = (minute, model, usage, content = { type: 'text', text: 'Done' }) => add(minute, { type: 'assistant', requestId: `req-${id}-${++n}`, message: { id: `msg-${id}-${n}`, role: 'assistant', model, content: [content], usage } })
  for (const [prompt, calls] of talk.turns) {
    if (prompt) add(calls[0].minute, { type: 'user', message: { role: 'user', content: prompt } })
    for (const c of calls) {
      own.push(c)
      answer(c.minute, c.model, { input_tokens: c.input, output_tokens: c.output, cache_read_input_tokens: c.read, cache_creation_input_tokens: c.w5 + c.w1,
        ...c.old ? {} : { cache_creation: { ephemeral_5m_input_tokens: c.w5, ephemeral_1h_input_tokens: c.w1 } }, server_tool_use: { web_search_requests: c.apart ? 0 : c.searches ?? 0 } },
      c.apart ? { type: 'tool_use', id: 'search-' + id, name: 'WebSearch', input: { query: 'flowers' } } : undefined)
      if (c.apart) add(c.minute, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'search-' + id, content: 'Found' }] }, toolUseResult: { searchCount: c.searches } })
    }
  }
  if (talk.unpriced) answer(1, 'an-unknown-model', { input_tokens: talk.unpriced, output_tokens: 0 })
  if (talk.above) add(2, { type: 'cost-state', totalCostUSD: cost(own) + talk.above })
  return lines.join('\n') + '\n' + (talk.cutOff ? '{"type":"assis' : '')
}

// Starts the app on these traces and opens the Costs page. Without Chrome the test is left out, except on GitHub's machines (CI).
async function open(t, talks) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'invented-'))
  talks.forEach((talk, i) => {
    const file = path.join(home, 'claude/projects', talk.file + '.jsonl')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, trace(talk, 's' + i))
  })
  const app = spawn(process.execPath, ['start.mjs', '--no-open'], { cwd: REPO, env: { ...process.env, CLAUDE_CONFIG_DIR: path.join(home, 'claude'), CODEX_HOME: path.join(home, 'codex') } })
  t.after(() => { app.kill(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }) })
  const url = await new Promise((resolve, reject) => {
    app.stdout.on('data', d => { const m = String(d).match(/http:\/\/127\.0\.0\.1:\d+\/costs/); if (m) resolve(m[0]) })
    app.on('exit', () => reject(Error('the app stopped')))
  })
  let browser
  try { browser = await chromium.launch({ channel: 'chrome' }) } catch (e) {
    if (process.env.CI) throw e
    return t.skip('Chrome does not start on this computer.')
  }
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } })
  await page.goto(url + '#claude')
  await page.locator('section.list').first().waitFor({ timeout: 30000 })
  return page
}

test('Every Claude Code amount on the Costs page is the hand-made sum of its calls, and what is missing is listed.', async t => {
  const page = await open(t, TALKS)
  if (!page) return

  // Both charts of a section: the amount beside each name, and the same amounts drawn as text.
  const charts = async (section, calls, what) => {
    const models = {}, kinds = {}
    for (const name of Object.values(FAMILY)) models[name] = usd(cost(calls.filter(c => FAMILY[c.model] === name)))
    for (const c of calls) for (const [k, v] of Object.entries(dollars(c))) kinds[k] = (kinds[k] ?? 0) + v
    for (const k in kinds) kinds[k] = usd(kinds[k])
    for (const [chart, expected] of [['.model', models], ['.cache', kinds]]) {
      const svg = section.locator(chart + ' svg'), label = await svg.getAttribute('aria-label')
      const shown = Object.fromEntries([...label.matchAll(/(.+?) (\$[\d,.]+\d)(?:, |$)/g)].map(m => [m[1], m[2]]))
      for (const k in expected) if (expected[k] === '$0.00' && !(k in shown)) delete expected[k]
      assert.deepEqual(shown, expected, what + ' ' + chart)
      const drawn = (await svg.locator('text').allTextContents()).join(' ')
      for (const v of Object.values(shown)) if (v !== '$0.00') assert.ok(drawn.includes(v), `${what} ${chart}: ${v} is not drawn`)
    }
  }

  const all = TALKS.flatMap(talk => talk.turns.flatMap(([, calls]) => calls))
  assert.equal(await page.locator('.total').innerText(), usd(cost(all)))
  await charts(page.locator('section.top'), all, 'top')

  const byFolder = Object.groupBy(TALKS, talk => talk.folder.split('/').pop()), callsOf = talk => talk.turns.flatMap(([, calls]) => calls)
  const lists = {
    projects: Object.entries(byFolder).map(([name, talks]) => [name, talks.flatMap(callsOf)]),
    conversations: TALKS.map(talk => [talk.turns.find(([p]) => p)[0], callsOf(talk)]),
    prompts: TALKS.flatMap(talk => talk.turns.filter(([p]) => p)),
  }
  for (const [what, items] of Object.entries(lists)) {
    const section = page.locator('section.list', { has: page.getByRole('heading', { name: new RegExp(`^Top \\d+ ${what}$`) }) })
    const more = section.getByRole('button', { name: 'Show more' })
    if (await more.count()) await more.click()
    const shown = await section.locator('.item:visible').evaluateAll(rows => rows.map(r => [r.querySelector('.name').textContent, r.querySelector('.track b').textContent, parseFloat(r.querySelector('i').style.width)]))
    const expected = items.map(([name, calls]) => [name, cost(calls)]).sort((a, b) => b[1] - a[1])
    assert.deepEqual(shown.map(r => r.slice(0, 2)), expected.map(([name, v]) => [name, usd(v)]), what)
    shown.forEach((r, i) => assert.ok(Math.abs(r[2] / shown[0][2] - expected[i][1] / expected[0][1]) < .001, `the bar of ${r[0]} has the wrong length`))
    await charts(section, items.flatMap(([, calls]) => calls), what)
  }

  const missing = page.locator('section.list', { has: page.getByRole('heading', { name: 'Incomplete traces' }) }).locator('.item')
  const rows = await missing.evaluateAll(l => l.map(r => [r.querySelector('.name').textContent, r.querySelector('.who small').textContent, r.querySelector('.part b').textContent, !r.querySelector('.part').textContent.includes('not in the total')]))
  assert.deepEqual(rows, [
    ['No readable prompt', '1 call', usd(cost(TALKS[0].turns[0][1])), true],
    ['No call', '1 conversation', '$7.25', false],
    ['No public price', '1 call', '12,345 tokens', false],
    ['Damaged lines', '1 line', 'Unknown amount', false],
  ])
})

test('Calls without a price are never reported as no traces.', async t => {
  const page = await open(t, [{ file: 'shop/new', folder: '/work/garden', unpriced: 5000, turns: [] }])
  if (!page) return
  const text = await page.locator('main').innerText()
  assert.doesNotMatch(text, /No traces found/)
  assert.match(text, /1 call\s+5,000 tokens not in the total above/)
})
