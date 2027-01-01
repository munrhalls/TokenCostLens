// Opens the Costs page on invented Claude Code traces and compares every amount on it with one worked out here,
// from the tokens and the prices typed in below. Nothing in this file uses the app's own sums.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { openChrome, startApp } from '../tools/app.mjs'

// Dollars per million: input, written for 5 minutes, written for 1 hour, read from cache, output.
const PRICE = { 'claude-opus-5-6': [4, 5, 8, .2, 20], 'claude-sonnet-5-6': [2, 2.5, 4, .1, 10], 'claude-haiku-4-5': [1, 1.25, 2, .1, 5], 'claude-fable-5-1': [10, 12.5, 20, .25, 50] }
const FAMILY = { 'claude-opus-5-6': 'Opus', 'claude-sonnet-5-6': 'Sonnet', 'claude-haiku-4-5': 'Haiku', 'claude-fable-5-1': 'Fable' }
const [OPUS, SONNET, HAIKU, FABLE] = Object.keys(PRICE)

// One call: minute, model, then tokens in the order of the prices, and what of its write is a re-write of an expired cache.
// `effort`: the thinking effort named in the trace. `old`: written as older versions do, without how long the cache lives. `apart`: its web searches are recorded only in the tool result.
const call = (minute, model, input, w5, w1, read, output, more = {}) => ({ minute, model, input, w5, w1, read, output, ...more })
const TALKS = [
  // Its own cost total is exactly its calls and those of its subagents, so nothing is without a call.
  { file: 'shop/a', folder: '/work/garden', above: 0, turns: [
    [null, [call(0, OPUS, 100000, 0, 0, 0, 10000)]], // before any prompt: in the total, not in the prompts
    ['Plant the apples', [call(1, OPUS, 5000, 0, 400000, 0, 60000), call(2, OPUS, 1000, 0, 50000, 400000, 90000, { effort: 'high' }), call(3, OPUS, 0, 0, 40000, 410000, 1000)]],
    // 69 minutes later the 1-hour cache is gone: 450,000 of these 500,000 tokens were in it before.
    ['Water the beans', [call(72, OPUS, 1000, 0, 500000, 0, 20000, { again1h: 450000, effort: 'max' })]],
  ] },
  { file: 'shop/a/subagents/agent-1', folder: '/work/garden', parent: 'a', by: 'Plant the apples', turns: [['Look up apple trees', [call(1, HAIKU, 300000, 0, 0, 0, 50000, { effort: 'high' })]]] },
  { file: 'shop/a/subagents/agent-2', folder: '/work/garden', parent: 'a', by: 'Water the beans', turns: [['Look up beans', [call(73, HAIKU, 200000, 0, 0, 0, 70000)]]] },
  // As older versions wrote it: the subagent's lines stand in the file of the conversation.
  { file: 'shop/b', folder: '/work/garden', turns: [
    ['Count the carrots', [call(0, SONNET, 3000, 300000, 0, 0, 40300, { old: true }), call(1, HAIKU, 700000, 0, 0, 0, 30000)]],
    // 10 minutes later the 5-minute cache is gone, except for the 100,000 tokens still read from it.
    ['Sort the carrots', [call(2, SONNET, 1000, 30000, 0, 270000, 70000), call(3, HAIKU, 200000, 0, 0, 0, 20000, { inside: 'Weigh the carrots' }), call(12, SONNET, 1000, 250000, 0, 100000, 5000, { again5m: 200000 })]],
  ] },
  ...['bakery', 'candles', 'daisies', 'eggs'].map((word, i) => ({ file: 'shop/' + word, folder: '/work/' + word, turns: [
    ['Open the ' + word, [call(0, [SONNET, HAIKU][i % 2], 201000 * (i + 1), 0, 0, 0, 30000 * (i + 1), [{ searches: 30 }, {}, { searches: 20, apart: true }, {}][i])]],
  ] })),
  // Its own cost total is $0.75 above its call; one more call has a model without a price; its last line is cut off.
  { file: 'shop/session/subagents/late', folder: '/work/eggs', above: .75, unpriced: 12345, cutOff: true, turns: [['Close the shop', [call(0, OPUS, 0, 0, 0, 0, 200000)]]] },
]

const dollars = c => {
  const [input, w5, w1, read, output] = PRICE[c.model].map((p, i) => p * [c.input, c.w5, c.w1, c.read, c.output][i] / 1e6)
  const five = (c.again5m ?? 0) * PRICE[c.model][1] / 1e6, hour = (c.again1h ?? 0) * PRICE[c.model][2] / 1e6
  return { 'Cache write': w5 + w1 - five - hour, Output: output, 'Cache read': read, '1h cache re-write': hour, 'Input, search': input + (c.searches ?? 0) * .01, '5min cache re-write': five }
}
const cost = calls => calls.reduce((t, c) => Object.values(dollars(c)).reduce((a, b) => a + b, t), 0)
const usd = v => '$' + v.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

const callsOf = talk => talk.turns.flatMap(([, calls]) => calls)
const within = talk => TALKS.filter(s => s.parent && s.parent === path.basename(talk.file)).flatMap(callsOf)

// A talk with a parent is a subagent: its own file, whose lines carry the parent's id.
function trace(talk, id) {
  const lines = [], own = []
  let n = 0
  const add = (minute, o) => lines.push(JSON.stringify({ timestamp: new Date(Date.UTC(2026, 10, 3, 9, minute)).toISOString(), cwd: talk.folder, sessionId: talk.parent ?? id, isSidechain: !!talk.parent, ...o }))
  const answer = (minute, model, usage, content = { type: 'text', text: 'Done' }, more = {}) => add(minute, { ...more, type: 'assistant', requestId: `req-${id}-${++n}`, message: { id: `msg-${id}-${n}`, role: 'assistant', model, content: [content], usage } })
  for (const [prompt, calls] of talk.turns) {
    if (prompt) add(calls[0].minute, { type: 'user', message: { role: 'user', content: prompt } })
    for (const c of calls) {
      own.push(c)
      if (c.inside) add(c.minute, { type: 'user', isSidechain: true, message: { role: 'user', content: c.inside } })
      answer(c.minute, c.model, { input_tokens: c.input, output_tokens: c.output, cache_read_input_tokens: c.read, cache_creation_input_tokens: c.w5 + c.w1,
        speed: c.fast ? 'fast' : 'standard', inference_geo: c.us ? 'us' : 'global', ...c.old ? {} : { cache_creation: { ephemeral_5m_input_tokens: c.w5, ephemeral_1h_input_tokens: c.w1 } }, server_tool_use: { web_search_requests: c.apart ? 0 : c.searches ?? 0 } },
      c.apart ? { type: 'tool_use', id: 'search-' + id, name: 'WebSearch', input: { query: 'flowers' } } : undefined, { effort: c.effort, ...c.inside ? { isSidechain: true } : {} })
      if (c.apart) add(c.minute, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'search-' + id, content: 'Found' }] }, toolUseResult: { searchCount: c.searches } })
    }
  }
  if (talk.unpriced) answer(1, 'an-unknown-model', { input_tokens: talk.unpriced, output_tokens: 0 })
  if (talk.above != null) add(2, { type: 'cost-state', totalCostUSD: cost([...own, ...within(talk)]) + talk.above })
  return lines.join('\n') + '\n' + (talk.cutOff ? '{"type":"assis' : '')
}

// Opens the Costs page on these traces.
async function open(t, talks) {
  const url = await startApp(t, home => {
    for (const talk of talks) {
      const file = path.join(home, 'claude/projects', talk.file + '.jsonl')
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, trace(talk, path.basename(talk.file)))
    }
  })
  const page = await openChrome(t, { viewport: { width: 1400, height: 1000 } })
  if (!page) return
  await page.goto(url + 'costs#claude')
  await page.locator('section.list').first().waitFor({ timeout: 30000 })
  return page
}

test('Every Claude Code amount on the Costs page is the hand-made sum of its calls, and what is missing is listed.', async t => {
  const page = await open(t, TALKS)
  if (!page) return

  // Both charts of a section: the amount beside each name, and the same amounts drawn as text.
  const charts = async (section, calls, what) => {
    const models = {}, kinds = {}
    for (const name of Object.values(FAMILY)) models[name] = cost(calls.filter(c => FAMILY[c.model] === name))
    for (const c of calls) for (const [k, v] of Object.entries(dollars(c))) kinds[k] = (kinds[k] ?? 0) + v
    for (const [chart, amounts] of [['.model', models], ['.cache', kinds]]) {
      const expected = Object.fromEntries(Object.entries(amounts).map(([k, v]) => [k, usd(v)]))
      const svg = section.locator(chart + ' svg[role=img]'), label = await svg.getAttribute('aria-label')
      const shown = Object.fromEntries([...label.matchAll(/(.+?) (\$[\d,.]+\d)(?:, |$)/g)].map(m => [m[1], m[2]]))
      for (const k in expected) if (expected[k] === '$0.00' && !(k in shown)) delete expected[k]
      assert.deepEqual(shown, expected, what + ' ' + chart)
      const drawn = (await svg.locator('text').allTextContents()).join(' ')
      for (const v of Object.values(shown)) if (v !== '$0.00') assert.ok(drawn.includes(v), `${what} ${chart}: ${v} is not drawn`)
      // The drawing itself: every slice and bar is as big as its share of the dollars.
      const sizes = chart === '.cache' ? await svg.locator('rect').evaluateAll(l => l.map(r => Number(r.getAttribute('width'))))
        : await svg.locator('path[d*=" A"]').evaluateAll(l => l.map(p => {
          const [x1, y1, , , , big, , x2, y2] = p.getAttribute('d').match(/-?[\d.]+(?:e-?\d+)?/g).slice(2).map(Number), turn = (Math.atan2(x2, -y2) - Math.atan2(x1, -y1) + 4 * Math.PI) % (2 * Math.PI)
          return turn > Math.PI === (big === 1) ? turn : NaN
        }))
      const parts = Object.values(amounts).filter(v => v), total = l => l.reduce((a, b) => a + b, 0), big = (a, b) => b - a
      const drawnParts = sizes.filter(v => v).sort(big).map(v => v / total(sizes)), realParts = parts.sort(big).map(v => v / total(parts))
      assert.equal(drawnParts.length, realParts.length, what + ' ' + chart)
      drawnParts.forEach((v, i) => assert.ok(Math.abs(v - realParts[i]) < .001, `${what} ${chart}: a part of ${realParts[i]} is drawn as ${v}`))
    }
  }

  const all = TALKS.flatMap(talk => talk.turns.flatMap(([, calls]) => calls))
  assert.equal(await page.locator('.total').innerText(), usd(cost(all)))
  await charts(page.locator('section.top'), all, 'top')

  const effort = page.locator('.effort svg[role=img]'), levels = [['Max', 'max'], ['High', 'high'], ['Not recorded']].map(([name, level]) => [name, cost(all.filter(c => c.effort === level))])
  assert.equal(await effort.getAttribute('aria-label'), levels.map(([name, v]) => name + ' ' + usd(v)).join(', '))
  const drawn = (await effort.locator('text').allTextContents()).join(' '), bars = await effort.locator('rect').evaluateAll(l => l.map(r => [r.textContent.match(/, (.+):/)[1], Number(r.getAttribute('width'))]))
  const length = name => bars.filter(b => b[0] === name).reduce((t, b) => t + b[1], 0)
  for (const [name, v] of levels) {
    assert.ok(drawn.includes(usd(v)), `effort ${name}: ${usd(v)} is not drawn`)
    assert.ok(Math.abs(length(name) / length('Not recorded') - v / levels[2][1]) < .001, `the bar of effort ${name} has the wrong length`)
  }

  const byFolder = Object.groupBy(TALKS, talk => talk.folder.split('/').pop())
  const lists = {
    projects: Object.entries(byFolder).map(([name, talks]) => [name, talks.flatMap(callsOf)]),
    conversations: TALKS.filter(talk => !talk.parent).map(talk => [talk.turns.find(([p]) => p)[0], [...callsOf(talk), ...within(talk)]]),
    // A subagent's cost belongs to the prompt that started it, not to a prompt of its own.
    prompts: TALKS.filter(talk => !talk.parent).flatMap(talk => talk.turns.filter(([p]) => p).map(([p, calls]) => [p, [...calls, ...TALKS.filter(s => s.parent && s.by === p).flatMap(callsOf)]])),
  }
  for (const [what, items] of Object.entries(lists)) {
    const section = page.locator('section.list', { has: page.getByRole('heading', { name: new RegExp(`^Top \\d+ ${what}$`) }) })
    const more = section.getByRole('button', { name: 'Show more' })
    if (await more.count()) await more.click()
    const shown = await section.locator('.item:visible').evaluateAll(rows => rows.map(r => [r.querySelector('.name').textContent, r.querySelector('.track b').textContent, r.querySelector('i').getBoundingClientRect().width]))
    const expected = items.map(([name, calls]) => [name, cost(calls)]).sort((a, b) => b[1] - a[1])
    assert.deepEqual(shown.map(r => r.slice(0, 2)), expected.map(([name, v]) => [name, usd(v)]), what)
    shown.forEach((r, i) => assert.ok(Math.abs(r[2] / shown[0][2] - expected[i][1] / expected[0][1]) < .001, `the bar of ${r[0]} has the wrong length`))
    await charts(section, items.flatMap(([, calls]) => calls), what)
  }

  // What the total leaves out comes first. Each kind opens in place, and each item in it down to its line in the trace.
  const gaps = page.locator('.gaps'), kind = name => gaps.locator('.kind', { hasText: name }), known = usd(cost(TALKS[0].turns[0][1])), late = cost(callsOf(TALKS.at(-1)))
  const rows = await gaps.locator('.sort').evaluateAll(l => l.map(r => [r.querySelector('.what b').textContent, r.querySelector('.track b').textContent, r.querySelector('.track span').textContent]))
  assert.deepEqual(rows, [
    ['Calls missing from the trace', '$0.75', 'not in the total · 1 conversation'],
    ['No public price', '12,345 tokens', 'not in the total · 1 call'],
    ['No readable prompt', known, 'in the total · 1 call'],
    ['Damaged lines', 'Unknown cost', 'not in the total · 1 line'],
  ])
  assert.equal(await gaps.locator('.lead').innerText(), `Not in the total of ${await page.locator('.intro .total').innerText()}: $0.75, 1 call without a price and any cost in 1 damaged line.`)
  const openItem = async name => { await kind(name).locator('.sort').click(); await kind(name).locator('.names a').click(); return kind(name).locator('.names + .slot') }
  const missing = await openItem('Calls missing from the trace')
  assert.deepEqual(await missing.locator('td').allInnerTexts(), ['Its own total for the conversation', usd(late + .75), 'The calls in the trace', usd(late), 'Missing from the trace', '$0.75'])
  await missing.getByRole('button', { name: 'Show the line' }).click()
  assert.match(await missing.locator('pre b').innerText(), /^"totalCostUSD":\d+\.?\d*$/)
  const unpriced = await openItem('No public price')
  assert.deepEqual(await unpriced.locator('td').allInnerTexts(), ['Input', '12,345', 'All, without a price', '12,345'])
  assert.equal(await gaps.locator('.slot').count(), 1, 'opening one item closes the other')
  const prompt = await openItem('No readable prompt')
  assert.match(await prompt.locator('.one h3').innerText(), new RegExp('^Call \\d+, \\' + known + '$'))
  await (await openItem('Damaged lines')).locator('pre', { hasText: '{"type":"assis' }).waitFor()
  await gaps.getByRole('button', { name: 'Close' }).click()
  assert.equal(await gaps.locator('.slot').count(), 0)

  // In a chosen time the page says which kinds it can't show.
  await page.locator('.intro .when').click()
  await page.getByRole('button', { name: 'Today' }).click()
  assert.equal(await gaps.innerText().then(s => s.split('\n').at(-1)), 'Only under All time, because the trace gives them no time: calls missing from the trace and damaged lines.')
})

test('Calls without a price are never reported as no traces.', async t => {
  const page = await open(t, [{ file: 'shop/new', folder: '/work/garden', unpriced: 5000, turns: [] }])
  if (!page) return
  const text = await page.locator('main').innerText()
  assert.doesNotMatch(text, /No traces found/)
  assert.match(text, /5,000 tokens\s*not in the total · 1 call/)
})

test('With four model families the smaller ones are added up as Other, and a tiny cost is never shown as nothing.', async t => {
  const talk = (name, model, input) => ({ file: 'shop/' + name, folder: '/work/' + name, turns: [['Ask about ' + name, [call(0, model, input, 0, 0, 0, 0)]]] })
  const page = await open(t, [talk('roses', FABLE, 900000), talk('tulips', OPUS, 1000000), talk('lilies', SONNET, 600000), talk('moss', HAIKU, 300000), talk('seeds', HAIKU, 400)])
  if (!page) return
  assert.equal(await page.locator('.total').innerText(), '$14.50')
  assert.equal(await page.locator('.top .model svg[role=img]').getAttribute('aria-label'), 'Fable $9.00, Opus $4.00, Other $1.50')
  assert.match(await page.locator('.top .model svg[role=img]').textContent(), /^Other\$1\.5010\.3%Opus\$4\.0027\.6%Fable\$9\.0062\.1%$/)
  const row = page.locator('.item', { has: page.getByText('Ask about seeds', { exact: true }) })
  assert.deepEqual(await row.locator('.track b').allTextContents(), ['<$0.01', '<$0.01'])
})

test('"Check this number" shows every kind of tokens x its list price, under the name it has in the trace.', async t => {
  const talk = (name, c) => ({ file: 'shop/' + name, folder: '/work/' + name, turns: [['Ask about ' + name, [c]]] })
  const page = await open(t, [
    talk('roses', call(0, OPUS, 5000, 20000, 300000, 400000, 60000, { searches: 30 })),
    // As older versions wrote it, and web searches that stand only in the tool result.
    talk('tulips', call(0, SONNET, 3000, 300000, 0, 0, 40000, { old: true, searches: 20, apart: true })),
    talk('lilies', call(0, OPUS, 100000, 0, 0, 0, 0, { fast: true, us: true })),
  ])
  if (!page) return
  let note
  const table = async name => {
    const row = page.locator('section.list', { has: page.getByRole('heading', { name: 'Top 25 prompts' }) }).locator('.item', { hasText: 'Ask about ' + name })
    await row.click()
    const talk = page.locator('.list .talk').last()
    await talk.getByRole('button', { name: 'Check this number' }).click()
    const rows = await talk.locator('.check tr').evaluateAll(l => l.slice(1).map(r => [r.querySelector('small')?.textContent ?? '', ...[...r.cells].slice(1).map(c => c.textContent)]))
    note = await talk.locator('.check').innerText()
    await row.click()
    return rows
  }
  assert.deepEqual(await table('roses'), [
    ['cache_read_input_tokens', '400,000', '$0.20', '$0.080000'],
    ['ephemeral_5m_input_tokens', '20,000', '$5.00', '$0.100000'],
    ['ephemeral_1h_input_tokens', '300,000', '$8.00', '$2.400000'],
    ['input_tokens', '5,000', '$4.00', '$0.020000'],
    ['output_tokens', '60,000', '$20.00', '$1.200000'],
    ['web_search_requests', '30', '$10 per 1,000', '$0.300000'],
    ['', '', '', '$4.100000'],
  ])
  assert.deepEqual(await table('tulips'), [
    ['cache_creation_input_tokens', '300,000', '$2.50', '$0.750000'],
    ['input_tokens', '3,000', '$2.00', '$0.006000'],
    ['output_tokens', '40,000', '$10.00', '$0.400000'],
    ['searchCount, in the search result', '20', '$10 per 1,000', '$0.200000'],
    ['', '', '', '$1.356000'],
  ])
  // Fast mode doubles the price and US-only inference adds a tenth; the reason stands beside it.
  assert.deepEqual(await table('lilies'), [['input_tokens', '100,000', '$8.80', '$0.880000'], ['', '', '', '$0.880000']])
  assert.match(note, /fast mode price; US-only inference/)
})

test('With many incomplete conversations the opened one stands under its row, and the list stays whole.', async t => {
  // 30 conversations, each with Claude Code's own total $1 to $30 above its calls.
  const page = await open(t, Array.from({ length: 30 }, (_, i) => ({ file: 'shop/t' + i, folder: '/work/garden', above: i + 1, turns: [['Ask ' + (i + 1), [call(0, OPUS, 0, 0, 0, 0, 1000)]]] })))
  if (!page) return
  const gaps = page.locator('.gaps'), names = () => gaps.locator('.names a > span:visible').allInnerTexts(), biggest = n => Array.from({ length: n }, (_, i) => 'Ask ' + (30 - i))
  await gaps.locator('.sort').click()
  assert.deepEqual(await names(), biggest(5))
  await gaps.getByRole('button', { name: 'Show more' }).click()
  assert.equal(await gaps.locator('.others').innerText(), 'The other 5 together: $15.00')
  for (const at of [2, 7, 3]) {
    const row = gaps.locator('.names a', { hasText: 'Ask ' + (30 - at) })
    await row.click()
    assert.deepEqual(await names(), biggest(25))
    // Smooth scrolling can move the viewport between two Playwright calls.
    const [a, b] = await row.evaluate(e => [e, e.closest('.gaps').querySelector('.slot')].map(node => {
      const { y, height } = node.getBoundingClientRect()
      return { y, height }
    }))
    assert.ok(b.y - a.y - a.height < 20 && b.y > a.y, 'the opened conversation is not under its row')
  }
  await gaps.getByRole('button', { name: 'Show less' }).click()
  assert.deepEqual(await names(), biggest(5))
  assert.equal(await gaps.locator('.slot').count(), 0)
})
