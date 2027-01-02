// The app around the numbers, with Claude Code logs: who can open it, what --json prints, and that nothing missing looks fine.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { openChrome, startApp } from '../tools/app.mjs'

const REPO = fileURLToPath(new URL('../..', import.meta.url)), OPUS = 'claude-opus-5-6'
// Input costs $4 per million and output $20, so 250,000 input is $1 and 100,000 output is $2.
const prompt = (timestamp, content) => ({ type: 'user', timestamp, cwd: '/work/hidden/garden', message: { role: 'user', content } })
const call = (timestamp, id, input, output) => ({ type: 'assistant', timestamp, cwd: '/work/hidden/garden', requestId: 'r' + id, message: { id, model: OPUS, content: [], usage: { input_tokens: input, output_tokens: output } } })
const save = (home, name, ...lines) => {
  const file = path.join(home, 'projects/shop', name + '.jsonl')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, lines.map(l => JSON.stringify(l) + '\n').join(''))
  return file
}
const PLANT = prompt('2026-12-03T12:00:00.000Z', 'Plant the apples'), ONE = call('2026-12-03T12:01:00.000Z', 'one', 250000, 0), TWO = call('2026-12-05T12:00:00.000Z', 'two', 0, 100000)

test('Only this computer can open the app, and its pages may contact only the app.', async t => {
  const { port } = new URL(await startApp(t, () => {}))
  const get = async host => { const [res] = await once(http.get({ port, host: '127.0.0.1', path: '/costs', headers: { host } }), 'response'); res.resume(); return res }
  // Another site can point its own name at this computer. Then the browser sends that name.
  assert.equal((await get('evil.example:' + port)).statusCode, 403)
  const own = await get('127.0.0.1:' + port), rules = own.headers['content-security-policy'].split('; ').map(r => r.split(' '))
  assert.equal(own.statusCode, 200)
  assert.deepEqual(rules.find(r => r[0] === 'default-src'), ['default-src', "'none'"])
  for (const [rule, ...from] of rules) assert.ok(from.every(f => ["'none'", "'self'"].includes(f)), rule + ' allows ' + from)
  // From the network, under this computer's own addresses, nothing answers.
  for (const { address } of Object.values(os.networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal)) {
    const answered = await new Promise(done => { const s = net.connect({ port, host: address, timeout: 2000 }, () => done(true)); s.on('error', () => done(false)); s.on('timeout', () => { s.destroy(); done(false) }); t.after(() => s.destroy()) })
    assert.equal(answered, false, 'open to the network')
  }
})

test('--json prints the costs of the logs in the home folder, and no prompt, title or path.', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'invented-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }))
  save(path.join(home, '.claude'), 'talk', PLANT, { type: 'custom-title', customTitle: 'My secret title' }, ONE, TWO)
  const env = { ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: path.join(home, 'codex') }
  delete env.CLAUDE_CONFIG_DIR
  const { stdout } = spawnSync(process.execPath, ['start.mjs', '--json'], { cwd: REPO, env, encoding: 'utf8', timeout: 30000 })
  // The whole answer: anything added to it has to be added here, after a thought about privacy.
  assert.deepEqual(JSON.parse(stdout).claude, {
    found: 3, total: 3, incomplete: { total: 0, noCall: 0, noPrompt: 0, noPrice: 0, damaged: 0 },
    projects: [{ name: 'garden', total: 3, conversations: 1 }],
    conversations: [{ id: 'talk', project: 'garden', total: 3, calls: 2, mostExpensiveCall: { number: 2, model: OPUS, cost: 2 } }],
    jumps: [{ conversation: 'talk', project: 'garden', call: 2, model: OPUS, from: 1, cost: 2 }],
  })
})

const records = async url => (await (await fetch(url + 'traces')).text()).trim().split('\n').map(l => JSON.parse(l)).filter(r => r.calls)

test('A log that can’t be read is listed as damaged.', async t => {
  let file
  const url = await startApp(t, home => { file = save(path.join(home, 'claude'), 'locked', PLANT, ONE); fs.chmodSync(file, 0) })
  try { fs.readFileSync(file); return t.skip('This system reads a locked file anyway.') } catch { /* locked, as it should be */ }
  const [{ calls, damaged }] = await records(url)
  assert.equal(calls.length, 0)
  assert.match(damaged[0].reason, /This file can’t be read/)
})

test('Costs and Simple say that a log could not be read, and a reload tries again.', async t => {
  let file
  const url = await startApp(t, home => {
    save(path.join(home, 'claude'), 'talk', PLANT, ONE)
    file = save(path.join(home, 'claude'), 'locked', PLANT, TWO)
    const codex = path.join(home, 'codex/sessions/2026/locked.jsonl')
    fs.mkdirSync(path.dirname(codex), { recursive: true })
    fs.writeFileSync(codex, '{}\n')
    for (const f of [file, codex]) fs.chmodSync(f, 0)
  })
  try { fs.readFileSync(file); return t.skip('This system reads a locked file anyway.') } catch { /* locked, as it should be */ }
  const page = await openChrome(t)
  if (!page) return
  page.setDefaultTimeout(10000)
  await page.goto(url + 'costs#claude')
  await page.locator('.checked').waitFor()
  assert.equal(await page.locator('.intro .total').innerText(), '$1.00')
  assert.equal(await page.locator('.intro .unread').innerText(), '1 log not read')
  const gaps = page.locator('.gaps')
  assert.equal(await gaps.locator('.sort .what').innerText(), 'Logs not read\nThe app could not read them. Reload the page to try again')
  assert.doesNotMatch(await page.locator('body').innerText(), /damaged line|press Update/i)
  // Written today, so today may miss a cost too.
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  assert.equal(await page.locator('.intro .unread').innerText(), '1 log not read')
  await page.goto(url + 'simple#claude')
  await page.locator('.periods').waitFor()
  assert.equal(await page.locator('.titled .left').innerText(), '1 log not read')
  // Codex has no other log: no calls were found, and that is not the whole story.
  await page.goto(url + 'simple#codex')
  await page.getByText('No Codex calls found in your logs.').waitFor()
  assert.equal(await page.locator('.titled .left').innerText(), '1 log not read')
  // A lock is no change of the file itself, so the app may not remember its first answer.
  fs.chmodSync(file, 0o644)
  await page.goto(url + 'costs#claude')
  // The page keeps the choice of today, which has no calls.
  await page.getByRole('button', { name: 'All time', exact: true }).click()
  await page.locator('.checked').waitFor()
  assert.equal(await page.locator('.intro .total').innerText(), '$3.00')
  assert.equal(await page.locator('.intro .unread').count(), 0)
})

test('A log that grew while the app is open is read again.', async t => {
  let file
  const url = await startApp(t, home => { file = save(path.join(home, 'claude'), 'talk', PLANT, ONE) })
  assert.equal((await records(url))[0].calls.length, 1)
  fs.appendFileSync(file, JSON.stringify(TWO) + '\n')
  assert.equal((await records(url))[0].calls.length, 2)
})

test('A new price counts only for later calls, and the page says whether its prices are the newest.', async t => {
  // Opus costs twice as much from 4 December on: the call before it stays $1, the one after it is $4 instead of $2.
  const list = JSON.parse(fs.readFileSync(path.join(REPO, 'prices.json'), 'utf8'))
  list.checked = '2099-01-01T12:00:00.000Z'
  list.models[OPUS] = [{ read: '2026-12-01T12:00:00.000Z', rates: [.2, 5, 8, 4, 20] }, { read: '2026-12-04T12:00:00.000Z', rates: [.4, 10, 16, 8, 40] }]
  const asked = [], prices = http.createServer((req, res) => { asked.push(req); res.end(JSON.stringify(list)) }).listen(0, '127.0.0.1')
  await once(prices, 'listening')
  t.after(() => { prices.closeAllConnections(); prices.close() })
  const fill = home => save(path.join(home, 'claude'), 'talk', PLANT, ONE, TWO)
  const newest = await startApp(t, fill, { TOKENCOSTLENS_PRICES: `http://127.0.0.1:${prices.address().port}/` }), shipped = await startApp(t, fill)
  const page = await openChrome(t)
  if (!page) return
  const top = async url => {
    await page.goto(url + 'costs#claude')
    await page.locator('.checked').waitFor()
    return Promise.all(['.total', '.range >> nth=0', '.checked'].map(s => page.locator(s).innerText()))
  }
  const [total, range, checked] = await top(newest)
  assert.equal(total, '$5.00')
  // The time slice starts as all time: from the first call to today.
  assert.equal(range, `All time, Dec 3${new Date().getFullYear() === 2026 ? '' : ', 2026'} – ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`)
  assert.match(checked, /^Prices checked .*last change Dec 4, 2026: claude-opus-5-6/)
  // Getting the prices is all the app itself sends out: a plain download, with nothing about the user or the logs.
  const PLAIN = ['host', 'connection', 'accept', 'accept-language', 'accept-encoding', 'sec-fetch-mode', 'user-agent']
  assert.ok(asked.length)
  for (const { method, url, headers } of asked) assert.deepEqual([method, url, headers['user-agent'], Object.keys(headers).filter(h => !PLAIN.includes(h))], ['GET', '/', 'node', []])
  const [before, , old] = await top(shipped)
  assert.equal(before, '$3.00')
  assert.match(old, /^Newer prices could not be loaded/)
  // The app stops in the middle: 2 logs were announced, 1 came, and no end.
  await page.route('**/traces', async route => route.fulfill({ body: '{"files":2}\n' + JSON.stringify((await records(shipped))[0]) + '\n' }))
  await page.reload()
  await page.getByText('The app stopped before every log was read.').waitFor({ timeout: 10000 })
})

test('While the logs are still being read, the page says that its total is not the whole.', async t => {
  const url = await startApp(t, home => ['one', 'two', 'three'].forEach(n => save(path.join(home, 'claude'), n, PLANT, call('2026-12-03T12:01:00.000Z', n, 250000, 0)))), logs = await records(url)
  // Between the app and the browser: gives the logs one by one, and the last only when it is asked to.
  let last
  const slow = http.createServer(async (req, res) => {
    if (req.url !== '/traces') {
      const r = await fetch(url + req.url.slice(1))
      return res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') ?? 'text/plain' }).end(Buffer.from(await r.arrayBuffer()))
    }
    const send = o => res.write(JSON.stringify(o) + '\n')
    send({ files: 3 })
    send(logs[0])
    setTimeout(send, 5000, logs[1]) // after 3 seconds the page shows what it has; a slow page starts to count later
    last = () => { send(logs[2]); send({ done: true, folders: {} }); res.end() }
  }).listen(0, '127.0.0.1')
  await once(slow, 'listening')
  t.after(() => { slow.closeAllConnections(); slow.close() })
  const page = await openChrome(t)
  if (!page) return
  await page.goto(`http://127.0.0.1:${slow.address().port}/costs#claude`)
  await page.getByText('Reading your logs: 1 of 3').waitFor()
  assert.equal((await page.locator('.total').innerText()).trim(), '', 'no total before it means something')
  await page.getByText('$2.00', { exact: true }).first().waitFor({ timeout: 15000 })
  assert.equal(await page.locator('.range').first().innerText(), 'Reading your logs: 2 of 3')
  assert.equal(await page.getByText('Why no quota?').count(), 0, 'nothing about quota before every trace is read')
  await page.getByRole('heading', { name: 'Your Claude Code costs so far' }).waitFor()
  last()
  await page.getByText(/^All time, Dec 3/).waitFor()
  assert.equal(await page.locator('.total').innerText(), '$3.00')
})

test('The app opens its Costs page in the browser.', { skip: process.platform === 'win32' && 'Windows opens it with its own command.' }, async t => {
  // A stand-in for the command that opens a browser writes down what it is asked to open.
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'invented-')), asked = path.join(home, 'asked')
  for (const name of ['xdg-open', 'open']) fs.writeFileSync(path.join(home, name), `#!/bin/sh\nprintf %s "$1" > '${asked}.new' && mv '${asked}.new' '${asked}'\n`, { mode: 0o755 })
  const app = spawn(process.execPath, ['start.mjs'], { cwd: REPO, env: { ...process.env, PATH: home + path.delimiter + process.env.PATH, CLAUDE_CONFIG_DIR: home, CODEX_HOME: home } })
  t.after(() => { app.kill(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }) })
  let out = ''
  app.stdout.on('data', d => { out += d })
  for (let i = 0; i < 100 && !fs.existsSync(asked); i++) await new Promise(done => setTimeout(done, 100))
  assert.match(out, /^TokenCostLens: http:\/\/127\.0\.0\.1:\d+\/costs$/m)
  assert.equal(fs.readFileSync(asked, 'utf8'), out.match(/http\S+/)[0])
})

test('A wrong option or a port in use stops the app with the reason.', async t => {
  const busy = net.createServer().listen(0, '127.0.0.1')
  await once(busy, 'listening')
  t.after(() => busy.close())
  const { port } = busy.address()
  const start = async (...args) => {
    const app = spawn(process.execPath, ['start.mjs', '--no-open', ...args], { cwd: REPO, timeout: 15000 })
    let why = ''
    app.stderr.on('data', d => { why += d })
    const [code] = await once(app, 'close')
    return [code, why.split('\n')[0]]
  }
  assert.deepEqual(await start('--jsn'), [2, 'Unknown option: --jsn. Did you mean --json?'])
  assert.deepEqual(await start('--port', String(port)), [1, `Port ${port} is in use. Leave out --port to get a free one.`])
})
