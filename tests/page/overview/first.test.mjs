// What a first look answers: where the usage went. The biggest prompt first, the top conversation beside the total,
// an answer on a narrow window, and the same view when you come back.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { openChrome, startApp } from '../../tools/app.mjs'
import { textOf, write } from '../../tools/invent.mjs'

// Output only, at $20 a million: 100,000 tokens are $2.
const call = (id, output, model) => ({
  kind: 'call',
  id,
  model,
  read: 0,
  write5m: 0,
  write1h: 0,
  input: 0,
  output,
  twice: false,
  fast: false,
  us: false,
  searches: 0,
})
const LONG = 'Sweep the very long path behind the old shed ' + 'and then the next one '.repeat(12)

// "Water the garden" is $10.10: its first prompt holds $6.00 in 3 calls, its second the single dearest call, $4.00.
const TALKS = [
  [
    'claude',
    'garden',
    [
      ['Water the garden', [100000, 100000, 100000]],
      ['Paint the fence', [5000, 200000]],
    ],
  ],
  ['claude', 'shed', [[LONG, [50000]]]],
  ['claude', 'roof', [['Fix the roof', [25000]]]],
  ['claude', 'gate', [['Oil the gate', [5000]]]],
  ['codex', 'attic', [['Clear the attic', [1000]]]],
]
function invent(home) {
  TALKS.forEach(([tool, name, prompts], i) => {
    const model = tool === 'claude' ? 'claude-opus-5-6' : 'gpt-6.3-astra'
    const events = prompts.flatMap(([text, calls], p) => [
      { kind: 'prompt', text },
      ...calls.map((o, c) => call(`${name}-${p}-${c}`, o, model)),
    ])
    const folder = path.join(home, tool === 'claude' ? 'claude/projects/home' : 'codex/sessions/2026')
    fs.mkdirSync(folder, { recursive: true })
    fs.writeFileSync(
      path.join(folder, name + '.jsonl'),
      textOf(write({ tool, folder: '/work/' + name, minute: i, sub: false, events, extra: null })),
    )
  })
  fs.writeFileSync(path.join(home, 'claude/.claude.json'), JSON.stringify({ oauthAccount: { organizationType: 'claude_pro' } }))
}

const KEY = 'tokencostlens-view'

test('The biggest prompt first, the top conversation beside the total, and the view is kept.', async t => {
  const url = await startApp(t, invent)
  const page = await openChrome(t, { viewport: { width: 1440, height: 900 } })
  if (!page) return
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const asked = () => page.locator('.talk .asked').innerText()
  const heading = () => page.locator('.talk .one h3').innerText()
  const noSideways = async what =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), what + ' scrolls sideways')

  // Beside the total, without scrolling: the most expensive conversation. One click opens it at its most expensive prompt.
  await page.goto(url + 'costs#claude')
  const top = page.locator('.intro .topone')
  await top.waitFor()
  assert.match(await top.innerText(), /Water the garden\s*\$10\.10/)
  const box = await top.boundingBox()
  assert.ok(box.y + box.height <= 900, 'below the first screen')
  await top.click()
  await page.locator('.talk .asked').waitFor()
  assert.match(await asked(), /Water the garden[^]*3 calls · \$6\.00 of \$10\.10/)
  assert.equal(await heading(), 'Call 1, $2.00')
  // Another column, here the dearest call of all: the prompt part follows.
  const chart = page.locator('.talk svg[role=img]'),
    { width, height } = await chart.boundingBox()
  await chart.click({ position: { x: (width * 4.5) / 5, y: height / 2 } })
  assert.match(await asked(), /Paint the fence[^]*2 calls · \$4\.10 of \$10\.10/)
  assert.equal(await heading(), 'Call 5, $4.00')
  // A call spike, or the dearest call, starts at that call; a prompt at its own dearest.
  await page.goto(url + 'costs#claude/calls/1')
  await page.locator('.talk .asked').waitFor()
  assert.equal(await heading(), 'Call 5, $4.00')
  assert.match(await asked(), /Paint the fence/)
  await page.goto(url + 'costs#claude/prompts/1')
  await page.locator('.talk .asked', { hasText: 'Water the garden' }).waitFor()
  assert.match(await asked(), /3 calls · \$6\.00 of \$10\.10/)

  // A narrow window answers too, with the 3 most expensive conversations and no sideways scrolling.
  await page.goto(url + 'costs#claude')
  await top.waitFor()
  for (const narrow of [800, 390]) {
    await page.setViewportSize({ width: narrow, height: 844 })
    await page.locator('#small .brief h2').waitFor()
    const small = await page.locator('#small').innerText()
    assert.match(small, /Your Claude Code costs\s+All time\s+\$11\.70/, String(narrow))
    assert.match(
      small,
      /Water the garden\s*\$10\.10[^]*Sweep the very long path[^]*\$1\.00[^]*Fix the roof\s*\$0\.50\s+Open this on a desktop/,
    )
    assert.doesNotMatch(small, /Oil the gate/)
    await noSideways(narrow + ' px')
  }
  assert.equal(await page.locator('#app').isVisible(), false)
  for (const wide of [900, 1200, 1440]) {
    await page.setViewportSize({ width: wide, height: 900 })
    assert.equal(await page.locator('#app').isVisible(), true)
    assert.equal(await page.locator('#small').isVisible(), false)
    await noSideways(wide + ' px')
  }

  // Coming back: the tool, its unit and the choice of time, and nothing else.
  await page.getByRole('button', { name: 'Quota units' }).click()
  await page.locator('.intro .price', { hasText: 'Estimate' }).waitFor()
  assert.doesNotMatch(await top.innerText(), /\$/, 'the top conversation follows the unit')
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await page.locator('html[data-sliced]').waitFor()
  assert.equal(await top.count(), 0, 'no costs today, so no top conversation')
  assert.deepEqual(JSON.parse(await page.evaluate(k => localStorage.getItem(k), KEY)), {
    tool: 'claude',
    quota: { claude: true, codex: false },
    time: 'today',
  })

  // Leaving and arriving again is a new document with an empty history entry, as in a new tab.
  const again = async address => {
    await page.goto('about:blank')
    await page.goto(url + address)
    await page.locator('.timebar .line').waitFor({ state: 'attached' })
    return {
      tool: await page.locator('html').getAttribute('data-tool'),
      sliced: (await page.locator('html[data-sliced]').count()) === 1,
      price: await page.locator('.intro').innerText(),
    }
  }
  let seen = await again('costs')
  assert.deepEqual([seen.tool, seen.sliced], ['claude', true])
  assert.match(seen.price, /Estimate from list price/)
  // A time kept as "today" is today's, and days picked by hand come back as all time.
  await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ tool: 'codex', time: null })), KEY)
  seen = await again('costs')
  assert.deepEqual([seen.tool, seen.sliced], ['codex', false])
  seen = await again('costs?time=today#claude')
  assert.deepEqual([seen.tool, seen.sliced], ['claude', true], 'the address wins')
  await page.evaluate(k => localStorage.setItem(k, '{junk'), KEY)
  seen = await again('costs')
  assert.deepEqual([seen.sliced, /API list price/.test(seen.price)], [false, true], 'junk in storage')

  // Back goes to what the tab opened with, not to what was kept since.
  await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ tool: 'claude' })), KEY)
  await again('costs')
  await page.locator('.switch a[href="#codex"]').click()
  await page.locator('html[data-tool=codex]').waitFor()
  await page.goBack()
  await page.locator('html[data-tool=claude]').waitFor()

  // Blocked storage: the page opens as without it.
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw Error('blocked')
      },
    }),
  )
  await again('costs#claude')
  await page.locator('.intro .topone').waitFor()
  assert.deepEqual(errors, [])
})
