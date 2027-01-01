// Clicks through the app in every browser, from each list down to a call, and writes down every request.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium, firefox, webkit } from 'playwright'
import { price } from '../../costs/costs.mjs'
import { textOf, write } from '../tools/invent.mjs'

const REPO = fileURLToPath(new URL('../..', import.meta.url))
const call = (id, output, model) => ({ kind: 'call', id, model, read: 20000, write5m: 0, write1h: 0, input: 900, output, twice: false, fast: false, us: false, searches: 0 })

const LONG = ', then count again'.repeat(300) + ' and stop'

// Invented traces: 7 conversations in 7 folders for each tool, so that every list has more rows than it shows.
function invent(home) {
  const words = ['apples', 'bread', 'candles', 'daisies', 'eggs', 'flour', 'grapes']
  for (const [tool, model, folder] of [['claude', 'claude-opus-5-6', 'claude/projects/shop'], ['codex', 'gpt-6.3-astra', 'codex/sessions/2026']]) {
    fs.mkdirSync(path.join(home, folder), { recursive: true })
    words.forEach((word, i) => {
      const events = []
      for (let k = 0; k < 7; k++) {
        // The spike has a prompt longer than the app holds, so its whole text is read from the trace.
        const text = `Count the ${word} in basket ${k} for ${tool}` + (tool === 'claude' && i === 6 && k === 6 ? LONG : '')
        // The last Claude Code call costs far more than all the others: a spike at every level.
        events.push({ kind: 'prompt', text }, call(`${tool}-${i}-${k}`, tool === 'claude' && i === 6 && k === 6 ? 600000 : 100 * (i + 1) * (k + 1), model))
      }
      // A call before any prompt, one without a price, and one cost without a call: these belong in Incomplete traces.
      if (i === 0) events.unshift(call(tool + '-early', 50, model))
      if (i === 1) events.push(call(tool + '-unpriced', 50, 'an-unknown-model'))
      const lines = textOf(write({ tool, folder: '/work/' + word, minute: i, sub: false, events, extra: i === 2 ? 5 : null }))
      fs.writeFileSync(path.join(home, folder, word + '.jsonl'), lines + (i === 3 ? '{"cut off' : ''))
    })
  }
  const active = path.join(home, 'codex/sessions/2026'), archive = path.join(home, 'codex/archived_sessions')
  fs.mkdirSync(archive)
  fs.renameSync(path.join(active, 'grapes.jsonl'), path.join(archive, 'grapes.jsonl'))
  fs.copyFileSync(path.join(active, 'eggs.jsonl'), path.join(archive, 'eggs.jsonl'))
}

// Chrome, Firefox and WebKit (Safari's engine), and on Windows also Edge.
const BROWSERS = [['Chrome', chromium, { channel: 'chrome' }], ['Firefox', firefox], ['WebKit', webkit],
  ...process.platform === 'win32' ? [['Edge', chromium, { channel: 'msedge' }]] : []]

// Starts the app on invented traces, opens it in each browser and clicks through both tabs the way a person would:
// every row on every list, level by level, down to a call. Each call must show a prompt from its trace.
// Each part has its own name and a freshly opened page, so a red line says what broke and the other parts still run.
// In every part each request the browser makes is written down; none may leave this computer.
// A browser that can't start is left out with a note; on GitHub's machines (CI) that fails the test.
test('The app in every browser, and it contacts nothing outside this computer', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'invented-'))
  invent(home)
  const app = spawn(process.execPath, ['start.mjs', '--no-open'], { cwd: REPO, env: { ...process.env, CLAUDE_CONFIG_DIR: path.join(home, 'claude'), CODEX_HOME: path.join(home, 'codex') } })
  t.after(() => { app.kill(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }) })
  const url = await new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(Error('No app URL in 60 seconds: ' + output)), 60000)
    app.once('error', e => { clearTimeout(timer); reject(e) })
    app.stdout.on('data', d => {
      output += d
      const m = output.match(/^TokenCostLens: (http:\/\/127\.0\.0\.1:\d+\/)costs$/m)
      if (m) { clearTimeout(timer); resolve(m[1]) }
    })
    app.once('exit', () => { clearTimeout(timer); reject(Error('the app stopped')) })
  })
  const openTool = async (page, tool) => {
    await page.locator(`.switch a[href="#${tool}"]`).click()
    await page.locator(`html[data-tool=${tool}]`).waitFor()
  }
  let ran = 0
  for (const [browserName, engine, options] of BROWSERS) {
    let browser
    try { browser = await engine.launch(options) } catch (e) {
      if (process.env.CI) throw e
      t.diagnostic(browserName + ' does not start on this computer, so it was left out.')
      continue
    }
    t.after(() => browser.close())
    ran++
    const part = (name, steps) => t.test(`${browserName}: ${name}`, async () => {
      const page = await browser.newPage({ reducedMotion: 'reduce' }), outside = [], errors = []
      try {
        page.on('request', r => { if (!r.url().startsWith(url)) outside.push(r.url()) })
        page.on('pageerror', e => errors.push(e.message))
        page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
        page.setDefaultTimeout(30000) // the Windows and macOS test machines can be slow
        await page.goto(url)
        assert.equal(new URL(page.url()).pathname, '/costs')
        await page.getByRole('heading', { name: 'Top 25 projects' }).waitFor()
        await steps(page)
        assert.deepEqual(outside, [], 'asked for something outside this computer')
        assert.deepEqual(errors, [])
      } finally { await page.close() }
    })

    await part('the menu leads to How it works and About, and the examples there are priced right', async page => {
      // The two other pages in the menu, and back to the costs.
      const menu = page.getByRole('navigation', { name: 'Pages' })
      await menu.getByRole('link', { name: 'How it works' }).click()
      // The examples are typed into the page, so here they are priced again.
      for (const [tool, name, model] of [['claude', 'Claude Code', 'claude-opus-5-6'], ['codex', 'Codex', 'gpt-6.3-astra']]) {
        await page.locator('.switch').getByRole('link', { name, exact: true }).click()
        const side = page.locator(`.side[data-for=${tool}]`), cells = await side.locator('tbody tr').evaluateAll(rows => rows.map(r => [...r.cells].slice(1).map(c => Number(c.innerText.match(/[\d,.]+/)[0].replaceAll(',', '')))))
        await side.getByRole('heading', { name: 'Is this what I paid?' }).waitFor()
        const [read, write, input, output] = cells.map(c => c[0]), real = price({ model, tokens: { cacheRead: read, cacheWrite5m: write, cacheWrite1h: 0, input, output } })
        const kinds = [0, 1, 3, 4]
        assert.deepEqual(cells.map(c => c[1]), kinds.map(i => real.rates[i]), tool)
        assert.deepEqual(cells.map(c => c[2].toFixed(2)), kinds.map(i => real.dollars[i].toFixed(2)), tool)
        assert.equal(await side.locator('tfoot td').innerText(), '$' + real.cost.toFixed(2), tool)
        assert.equal(await side.locator('.read').textContent(), real.read)
        await side.getByText('How the numbers are tested').click()
        await side.getByRole('link', { name: 'Read the tests' }).waitFor()
        assert.equal(await page.locator('.go:visible').getAttribute('href'), '/costs#' + tool)
      }
      await menu.getByRole('link', { name: 'About' }).click()
      await page.getByText('Nothing is sent out').waitFor()
      await menu.getByRole('link', { name: 'Costs' }).click()
      await page.getByRole('heading', { name: 'Top 25 projects' }).waitFor()
    })

    await part('Why no quota? is answered in place', async page => {
      // Without limit hits or a known plan there is no quota to show. The question is answered in place, for the tool on the page.
      for (const [tool, answer] of [['claude', 'one 5-hour limit reached'], ['codex', 'at least three 5-hour windows']]) {
        await page.locator(`.switch a[href="#${tool}"]`).click()
        const why = page.getByRole('link', { name: 'Why no quota?' }), box = page.getByRole('dialog', { name: 'Why no quota?' })
        await page.locator(`html[data-tool=${tool}]`).waitFor()
        assert.equal(await why.getAttribute('href'), `/page/how.html#${tool}-quota`)
        await why.click()
        await box.getByText(answer).waitFor()
        await box.getByRole('button', { name: 'Close' }).click()
        await box.waitFor({ state: 'detached' })
      }
    })

    await part('a cost spike at every level leads to its prompt', async page => {
      await openTool(page, 'claude')
      // Cost spikes: from the section to the spike at every level, down to its prompt, and back.
      for (const level of ['projects', 'conversations', 'prompts', 'calls']) {
        await page.getByRole('link', { name: 'View details: ' + level }).click()
        await page.getByRole('heading', { name: `All ${level}`, exact: true }).waitFor()
        await page.locator('.biggest button').first().click()
        if (level === 'projects') {
          const chart = page.locator('.talk svg'), { width, height } = await chart.boundingBox()
          await chart.click({ position: { x: width / 2, y: height / 2 } })
        }
        assert.equal(await page.locator('.biggest > li:first-child .talk').count(), level === 'projects' ? 2 : 1, 'opened under the clicked item: ' + level)
        const shown = await page.locator('.talk').last().innerText()
        assert.match(shown, /Count the grapes in basket 6 for claude/, level)
        assert.match(shown, /Spike 1 of 1/, level)
        assert.doesNotMatch(await page.locator('main').innerText(), /undefined|NaN|\[object/)
        await page.getByRole('link', { name: 'All costs' }).click()
        await page.getByRole('heading', { name: 'Cost spikes' }).waitFor()
      }
    })

    await part('a row on every list leads to its prompt and its sum', async page => {
      await openTool(page, 'claude')
      // Every list on the Costs page: a row opens with the same amount, down to a prompt and its "Check this number".
      for (const list of ['projects', 'conversations', 'prompts']) {
        const row = page.locator('section.list', { has: page.getByRole('heading', { name: 'Top 25 ' + list }) }).locator('.item').first()
        const amount = await row.locator('.track b').innerText()
        await row.click()
        const view = page.locator('.list .talk').first()
        if (list === 'projects') {
          const chart = view.locator('svg'), { width, height } = await chart.boundingBox()
          assert.ok((await view.innerText()).includes(amount), list)
          await chart.click({ position: { x: width / 2, y: height / 2 } })
        } else if (list === 'conversations') assert.ok((await view.innerText()).includes(amount), list)
        const talk = page.locator('.list .talk').last()
        assert.match(await talk.innerText(), /Count the grapes in basket \d for claude/, list)
        // The whole prompt opens in place, this call's first, and the sum replaces it.
        await talk.getByRole('button', { name: 'Full prompt' }).click()
        await talk.locator('.prompts pre', { hasText: 'and stop' }).waitFor()
        assert.deepEqual(await talk.locator('.prompts pre').allTextContents(), ['Count the grapes in basket 6 for claude' + LONG, 'Count the grapes in basket 0 for claude'], list)
        // The sum opens in place: its total is the amount of the call, and its line is the one in the trace.
        await talk.getByRole('button', { name: 'Check this number' }).click()
        assert.equal(await talk.locator('.prompts').isVisible(), false, list)
        const cost = Number((await talk.locator('.check tr').last().innerText()).match(/\$([\d.]+)/)[1])
        assert.ok((await talk.locator('.titled').first().innerText()).includes('$' + cost.toFixed(2)), list)
        await talk.getByRole('button', { name: 'Show the line' }).click()
        await talk.locator('.check pre b', { hasText: /^"output_tokens": ?\d+$/ }).waitFor()
        await row.click()
        assert.equal(await page.locator('.list .talk').count(), 0, list)
      }
    })

    await part('Codex without spikes says so', async page => {
      await openTool(page, 'codex')
      await page.getByText('None of the 7 projects costs 5x the average').waitFor()
      await page.getByRole('link', { name: 'View details: calls' }).click()
      await page.getByText('0 of 50 calls').waitFor()
    })
    await browser.close()
  }
  assert.ok(ran, 'no browser started')

  await t.test('Other sites and other files are refused.', async () => {
    const status = (where, headers) => fetch(url + where, { headers }).then(r => r.status)
    assert.equal(await status('traces', { 'Sec-Fetch-Site': 'cross-site' }), 403)
    assert.equal(await status('line?line=1&file=' + encodeURIComponent(path.join(REPO, 'package.json'))), 404)
  })
})
