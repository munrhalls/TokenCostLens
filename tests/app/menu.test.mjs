// The address of the app, and the keys under it. The keys are pressed on a stand-in for the terminal.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { EventEmitter, once } from 'node:events'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { menu, MENU } from '../../terminal/menu.mjs'

const REPO = fileURLToPath(new URL('../..', import.meta.url))

// Listens on the port if it is free. Returns null if somebody else has it.
const hold = port =>
  new Promise(done => {
    const server = net.createServer()
    server.once('error', () => done(null)).listen(port, '127.0.0.1', () => done(server))
  })

// The app with pipes, as a script runs it, once its two lines are there.
async function app(t, ...args) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'invented-'))
  const child = spawn(process.execPath, ['start.mjs', '--no-open', ...args], { cwd: REPO, env: { ...process.env, CLAUDE_CONFIG_DIR: home, CODEX_HOME: home } })
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) { child.kill(); await once(child, 'close') }
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 })
  }
  t.after(stop)
  const out = { text: '', child, stop }
  await new Promise((resolve, reject) => {
    child.stdout.on('data', d => { if ((out.text += d).split('\n').length > 2) resolve() })
    child.on('exit', () => reject(Error('the app stopped')))
  })
  out.port = Number(out.text.match(/127\.0\.0\.1:(\d+)/)[1])
  return out
}

test('Plain tcl and tcl open take port 4777, and another one when that is taken; --port 0 takes any.', async t => {
  const free = await hold(4777)
  if (free) {
    await new Promise(done => free.close(done))
    for (const args of [[], ['open']]) {
      const it = await app(t, ...args)
      // Somebody else may have taken it just now.
      if (it.port !== 4777) assert.equal(await hold(4777), null)
      await it.stop()
    }
  } else t.diagnostic('4777 is taken: only the other port was checked.')
  const busy = await hold(4777)
  t.after(() => busy?.close())
  assert.notEqual((await app(t)).port, 4777)
  assert.notEqual((await app(t, '--port', '0')).port, 4777)
})

test('Without a terminal there are the two lines only, and keys are not read.', async t => {
  const it = await app(t)
  it.child.stdin.on('error', () => {}).write('q')
  await new Promise(done => setTimeout(done, 300))
  assert.equal(it.text, `TokenCostLens: http://127.0.0.1:${it.port}/costs\nCtrl+C stops it.\n`)
  assert.equal((await fetch(`http://127.0.0.1:${it.port}/costs`)).status, 200)
})

// A menu on a stand-in terminal. A command stays running until `end` is called.
function terminal(ask) {
  const input = new EventEmitter(), seen = { ran: [], killed: 0, quit: 0, raw: null, out: '', end: null }
  Object.assign(input, { setRawMode: on => { seen.raw = on }, setEncoding() {}, pause() {} })
  const run = args => {
    seen.ran.push(args.join(' '))
    return { done: new Promise((resolve, reject) => { seen.end = error => (error ? reject(error) : resolve()) }), kill: () => seen.killed++ }
  }
  menu({ input, output: { write: s => { seen.out += s } }, run, ask, quit: () => seen.quit++ })
  const press = async (...keys) => {
    for (const key of keys) input.emit('data', key)
    await new Promise(setImmediate)
  }
  const end = async error => { seen.end(error); await new Promise(setImmediate) }
  return { seen, press, end }
}

test('One key runs one command, capitals too; none starts while one is printing; other keys do nothing.', async () => {
  const { seen, press, end } = terminal()
  assert.equal(seen.raw, true)
  assert.equal(seen.out, MENU + '\n')
  await press('x', 'y', '\r', '\x1b[A')
  assert.deepEqual([seen.ran, seen.out], [[], MENU + '\n'])
  for (const key of ['t', 'W', 'm', 'L', 'c']) {
    await press(key, 't', 'w', 'i')
    await end()
  }
  assert.deepEqual(seen.ran, ['today', 'week', 'month', 'last', 'compare'])
  assert.equal(seen.out.split(MENU).length, 7)
})

test('A command that fails leaves the menu working.', async () => {
  const { seen, press, end } = terminal()
  await press('t')
  await end(Error('no such thing'))
  assert.match(seen.out, /This did not work: no such thing/)
  await press('w')
  assert.deepEqual([seen.ran, seen.quit], [['today', 'week'], 0])
})

test('The live line changes only after y.', async () => {
  const { seen, press, end } = terminal(async () => ({ args: ['line', 'on'], words: 'Off. y turns it on.' }))
  for (const key of ['n', '\r', 'q', 't', 'i', '\x1b']) {
    await press('i')
    await press(key)
  }
  assert.deepEqual([seen.ran, seen.quit], [[], 0])
  assert.match(seen.out, /y turns it on\.\nNot changed\./)
  await press('I')
  await press('Y')
  assert.deepEqual(seen.ran, ['line on'])
  // Leaving doesn't break off a change of the settings.
  await press('q')
  assert.deepEqual([seen.killed, seen.quit], [0, 1])
  await end()
})

test('With the real commands: i names the settings file, y turns the line on, and again off.', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'invented-'))
  const before = { ...process.env }
  t.after(() => { process.env = before; fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }) })
  Object.assign(process.env, { HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: path.join(home, 'claude'), CODEX_HOME: path.join(home, 'codex'), TOKENCOSTLENS_HOME: path.join(home, 'own') })
  fs.mkdirSync(path.join(home, 'claude'))
  const settings = path.join(home, 'claude', 'settings.json')
  const input = new EventEmitter()
  Object.assign(input, { setRawMode() {}, setEncoding() {}, pause() {} })
  let out = ''
  menu({ input, output: { write: s => { out += s } }, quit() {} })
  const until = async done => {
    for (let i = 0; i < 300 && !done(); i++) await new Promise(resolve => setTimeout(resolve, 100))
    assert.ok(done(), out)
  }
  const menus = () => out.split(MENU).length - 1
  input.emit('data', 'i')
  await until(() => out.includes('Any other key cancels.'))
  assert.ok(out.includes(`The live line is off. y turns it on and changes ${settings}.`), out)
  assert.equal(fs.existsSync(settings), false)
  input.emit('data', 'y')
  await until(() => menus() === 2)
  assert.match(fs.readFileSync(settings, 'utf8'), /"statusLine"/)
  input.emit('data', 'i')
  await until(() => out.includes('The live line is on. y turns it off'))
  input.emit('data', 'y')
  await until(() => menus() === 3)
  assert.equal(fs.existsSync(settings), false)
})

test('q and Ctrl+C leave, also while printing, and give the terminal back.', async () => {
  for (const keys of [['q'], ['Q'], ['\x03'], ['t', 'q'], ['t', '\x03']]) {
    const { seen, press } = terminal()
    await press(...keys)
    assert.deepEqual([seen.raw, seen.quit, seen.killed], [false, 1, keys.length - 1])
  }
})
