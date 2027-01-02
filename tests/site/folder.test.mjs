// The website with a folder opened in the browser: the right amounts, kept until deleted, and nothing sent out.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { after, before } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium, firefox, webkit } from 'playwright'
import { textOf, write } from '../tools/invent.mjs'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'invented-')), claude = path.join(home, '.claude'), codex = path.join(home, '.codex')
// 500,000 tokens of output and nothing else. At $20 per million for Opus 5.6 that is $10.00, at $40 for GPT-6.3 Astra $20.00
// (platform.claude.com and developers.openai.com, read 27 December 2026).
const CLAUDE = '$10.00', CODEX = '$20.00'
function put(tool, file, model, id = tool) {
  const call = { kind: 'call', id, model, read: 0, write5m: 0, write1h: 0, input: 0, output: 500000, twice: false, fast: false, us: false, searches: 0 }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, textOf(write({ tool, folder: '/work/garden', minute: 0, sub: false, events: [{ kind: 'prompt', text: 'count the apples' }, call], extra: null })))
}

let site, url
before(async () => {
  put('claude', path.join(claude, 'projects/-work-garden/talk.jsonl'), 'claude-opus-5-6')
  put('codex', path.join(codex, 'sessions/2026/01/01/talk.jsonl'), 'gpt-6.3-astra')
  site = spawn(process.execPath, ['build-site.mjs', '--serve', '0'], { cwd: fileURLToPath(new URL('../..', import.meta.url)) })
  url = await new Promise((resolve, reject) => {
    site.stdout.on('data', d => resolve(String(d).match(/http\S+/)[0]))
    site.on('exit', () => reject(Error('the site did not start')))
  })
})
after(() => { site.kill(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }) })

// A page that writes down what would leave the computer. The price list is refused, so the amounts come from prices.json.
async function visit(t, type, options) {
  let browser
  try { browser = await type.launch(options) } catch (e) {
    if (process.env.CI) throw e
    return t.skip('This browser does not start on this computer.')
  }
  t.after(() => browser.close())
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } }), out = []
  page.on('request', r => {
    if (r.url().startsWith('blob:')) return
    const prices = r.url() === 'https://raw.githubusercontent.com/munrhalls/TokenCostLens/prices/prices.json'
    if (r.method() !== 'GET' || (!r.url().startsWith(url) && !prices)) out.push(`${r.method()} ${r.url()} ${r.postData() ?? ''}`)
  })
  await page.route(u => !u.href.startsWith(url) && u.protocol !== 'blob:', r => r.abort())
  await page.goto(url)
  return { page, out }
}
const shows = (view, amount) => view.locator('.total', { hasText: amount }).waitFor()
const tab = (view, name) => view.getByRole('navigation', { name: 'Tool' }).getByRole('link', { name }).click()
async function choose(page, name, folder) {
  const [dialog] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name, exact: true }).last().click()])
  await dialog.setFiles(folder)
}

for (const [name, type, options] of [['Chrome', chromium, { channel: 'chrome' }], ['Firefox', firefox], ['WebKit', webkit]])
  test(name + ': opens both folders, keeps the costs after a reload, deletes them when asked, and sends nothing', { timeout: 90000 }, async t => {
    const v = await visit(t, type, options)
    if (!v) return
    const { page, out } = v, over = page.frameLocator('iframe')
    await choose(page, 'Open Claude Code', path.join(claude, 'projects'))
    await shows(over, CLAUDE)
    await tab(over, 'Codex')
    await over.getByRole('button', { name: 'Add Codex', exact: true }).click()
    await choose(page, 'Open Codex', path.join(codex, 'sessions'))
    await shows(over, CODEX)
    await tab(over, 'Claude Code')
    await shows(over, CLAUDE)
    await over.getByText('are saved only in this browser').waitFor()

    await page.reload()
    await shows(page, CLAUDE)
    // The limits work from the opened logs alone, and say what these don't have.
    const time = page.locator('.timeline')
    await time.getByRole('button', { name: '5-hour limit', exact: true }).click()
    await time.locator('.parts button:enabled').click()
    assert.deepEqual(await time.locator('.contents .item b').allInnerTexts(), [CLAUDE])
    await time.getByText('The logs don’t have the exact time.').waitFor()
    await time.getByRole('button', { name: 'Week limit', exact: true }).click()
    await time.getByText('The last 7 days: the logs don’t say when your week resets.').waitFor()
    await time.getByRole('button', { name: 'All time', exact: true }).click()
    await tab(page, 'Codex')
    await shows(page, CODEX)

    // Only Codex is opened again: what was saved of Claude Code stays.
    await page.getByRole('button', { name: 'Update' }).click()
    await choose(page, 'Open Codex', path.join(codex, 'sessions'))
    await page.locator('dialog').waitFor({ state: 'detached' })
    await shows(page, CODEX)
    await tab(page, 'Claude Code')
    await shows(page, CLAUDE)

    await page.getByRole('button', { name: 'Delete saved logs' }).click()
    await page.getByRole('heading', { name: 'Open your logs' }).waitFor()
    await page.goto(url + 'costs')
    await page.waitForURL(url + '#run')
    await page.getByRole('button', { name: 'Open Claude Code', exact: true }).waitFor()
    assert.deepEqual(out, [], 'something was sent out')
  })

// Chrome never reads a chosen file again once it has changed, and a conversation in use changes all the time.
for (const [name, late] of [['is counted', false], ['is said to be missing when it can’t be read', true]])
  test('Chrome: a conversation that is being written ' + name, { timeout: 60000 }, async t => {
    const v = await visit(t, chromium, { channel: 'chrome' })
    if (!v) return
    const { page } = v, over = page.frameLocator('iframe'), live = path.join(home, late ? 'late' : 'live', 'projects')
    put('claude', path.join(live, '-work-garden/talk.jsonl'), 'claude-opus-5-6')
    put('claude', path.join(live, '-work-pond/now.jsonl'), 'claude-opus-5-6', 'now')
    // Late: the browser may not copy the log in time, so it has changed before it is read.
    if (late) await page.evaluate(() => { File.prototype.arrayBuffer = async () => { throw Error('changed') } })
    const writing = setInterval(() => fs.appendFileSync(path.join(live, '-work-pond/now.jsonl'), '{"type":"progress"}\n'), 100)
    t.after(() => clearInterval(writing))
    await choose(page, 'Open Claude Code', live)
    await over.getByText('are saved only in this browser').waitFor()
    await shows(over, late ? '$10.00' : '$20.00')
    assert.equal(await over.getByText('1 log not read: press Update').count(), late ? 1 : 0)
    if (!late) return
    await over.getByRole('button', { name: 'Today', exact: true }).click()
    await over.getByText('1 log not read: press Update').waitFor()
  })

// Only Chrome can be told to drop a folder from outside the page.
test('Chrome: .claude and .codex dropped together open both', { timeout: 60000 }, async t => {
  const v = await visit(t, chromium, { channel: 'chrome' })
  if (!v) return
  const { page, out } = v, over = page.frameLocator('iframe')
  await page.getByRole('button', { name: 'Open Claude Code', exact: true }).waitFor()
  const mouse = await page.context().newCDPSession(page), data = { items: [], files: [claude, codex], dragOperationsMask: 1 }
  for (const type of ['dragEnter', 'dragOver', 'drop']) await mouse.send('Input.dispatchDragEvent', { type, x: 700, y: 400, data })
  await tab(over, 'Claude Code')
  await shows(over, CLAUDE)
  await tab(over, 'Codex')
  await shows(over, CODEX)
  assert.deepEqual(out, [], 'something was sent out')
})
