// Serves the page and the traces, on this computer only. Files are read by 4 worker threads, newest first.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { isMainThread, parentPort, Worker } from 'node:worker_threads'
import { list, refresh } from './prices.mjs'
import { readClaude } from './read-claude.mjs'
import { readCodex } from './read-codex.mjs'

if (!isMainThread) parentPort?.on('message', ({ file, tool, name }) => {
  let record
  try { record = (tool === 'claude' ? readClaude : readCodex)(fs.readFileSync(file, 'utf8'), file); if (name) record.title = name } catch (e) { record = unreadable(file, tool, e) }
  parentPort.postMessage(JSON.stringify(record))
})

const unreadable = (file, tool, e) => ({ tool, file, title: '', cwd: '', start: null, end: null, calls: [], prompts: [], own: null, damaged: [{ line: 1, reason: 'This file can’t be read: ' + (e.code ?? e.message) }] })

const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
}
const PAGE = {
  '/': ['page/index.html', 'text/html'], '/page/page.mjs': ['page/page.mjs', 'text/javascript'],
  '/page/page.css': ['page/page.css', 'text/css'], '/costs.mjs': ['costs.mjs', 'text/javascript'], '/read-claude.mjs': ['read-claude.mjs', 'text/javascript'],
  '/page/logo.svg': ['page/logo.svg', 'image/svg+xml'], '/page/icon.svg': ['page/icon.svg', 'image/svg+xml'],
  '/page/local.svg': ['page/local.svg', 'image/svg+xml'], '/page/jost.woff2': ['page/jost.woff2', 'font/woff2'],
  // The Costs page, the first thing the app opens. '/' keeps the older screens.
  '/costs': ['page/overview/index.html', 'text/html'], '/page/overview/overview.css': ['page/overview/overview.css', 'text/css'],
  '/page/overview/overview.mjs': ['page/overview/overview.mjs', 'text/javascript'], '/page/overview/data.mjs': ['page/overview/data.mjs', 'text/javascript'],
  '/page/overview/spikes.mjs': ['page/overview/spikes.mjs', 'text/javascript'], '/page/overview/spikes-data.mjs': ['page/overview/spikes-data.mjs', 'text/javascript'],
  '/page/overview/time.mjs': ['page/overview/time.mjs', 'text/javascript'], '/page/overview/time.css': ['page/overview/time.css', 'text/css'],
  '/page/overview/quota.mjs': ['page/overview/quota.mjs', 'text/javascript'], '/page/overview/explainer.mjs': ['page/overview/explainer.mjs', 'text/javascript'], '/page/overview/unit.mjs': ['page/overview/unit.mjs', 'text/javascript'],
  '/page/overview/clock.svg': ['page/overview/clock.svg', 'image/svg+xml'], '/page/overview/grip.svg': ['page/overview/grip.svg', 'image/svg+xml'],
  '/page/overview/dom.mjs': ['page/overview/dom.mjs', 'text/javascript'],
  '/page/overview/smooth.mjs': ['page/overview/smooth.mjs', 'text/javascript'],
  '/page/overview/dialog.mjs': ['page/overview/dialog.mjs', 'text/javascript'], '/page/overview/explain.mjs': ['page/overview/explain.mjs', 'text/javascript'],
  '/page/overview/clean.css': ['page/overview/clean.css', 'text/css'],
  '/page/overview/gaps.mjs': ['page/overview/gaps.mjs', 'text/javascript'],
  '/page/overview/spikes.css': ['page/overview/spikes.css', 'text/css'],
  '/page/jost-bold.woff2': ['page/jost-bold.woff2', 'font/woff2'],
  // How it works, also on the website.
  '/page/how.html': ['page/how.html', 'text/html'], '/page/how.css': ['page/how.css', 'text/css'], '/page/how.js': ['page/how.js', 'text/javascript'],
  // About, also on the website.
  '/page/about.html': ['page/about.html', 'text/html'], '/page/about.css': ['page/about.css', 'text/css'], '/page/about.js': ['page/about.js', 'text/javascript'],
}

function folders() {
  const claude = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), codex = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
  return { claude: [path.join(claude, 'projects')], codex: [path.join(codex, 'sessions'), path.join(codex, 'archived_sessions')] }
}

// The kind of Claude plan, such as claude_pro. Nothing else in this file is kept or sent to the page.
export function claudePlan() {
  try {
    const type = JSON.parse(fs.readFileSync(path.join(process.env.CLAUDE_CONFIG_DIR || os.homedir(), '.claude.json'), 'utf8')).oauthAccount?.organizationType
    return typeof type === 'string' ? type : ''
  } catch { return '' }
}

// Codex keeps its conversation names in one file next to the traces. The last line for an id is its current name.
function codexNames() {
  const names = new Map()
  let text = ''
  try { text = fs.readFileSync(path.join(path.dirname(folders().codex[0]), 'session_index.jsonl'), 'utf8') } catch { /* no such file: the first prompt is the name */ }
  for (const line of text.split('\n')) try { const { id, thread_name: name } = JSON.parse(line); if (id && typeof name === 'string') names.set(id, name.trim()) } catch { /* an empty or damaged line */ }
  return names
}

function listTraces() {
  const found = [], names = codexNames()
  for (const [tool, list] of Object.entries(folders())) for (const folder of list) {
    let entries = []
    try { entries = fs.readdirSync(folder, { recursive: true, withFileTypes: true }) } catch { /* no such folder: no traces there */ }
    for (const e of entries) if (e.isFile() && e.name.endsWith('.jsonl')) try {
      const file = path.join(e.parentPath, e.name), { size, mtimeMs } = fs.statSync(file)
      found.push({ file, tool, size, time: mtimeMs, name: tool === 'codex' ? names.get(e.name.slice(-42, -6)) : undefined })
    } catch { /* deleted a moment ago */ }
  }
  return found.sort((a, b) => b.time - a.time)
}

const listed = new Set(), read = new Map()

// Gives `send` one line of JSON per record: first the number of files, then each trace. Calls `end` when all are read.
// `pick` chooses the files, all of them when left out. Returns how to stop early.
export function readTraces(send, end, pick = files => files) {
  const list = pick(listTraces()), wanted = []
  let left = list.length, open = true
  const workers = new Set()
  const finish = () => { workers.forEach(w => w.terminate()); if (open) end() }
  const stop = () => { open = false; workers.forEach(w => w.terminate()) }
  send(JSON.stringify({ files: left }))
  for (const f of list) {
    listed.add(f.file)
    const known = read.get(f.file)
    if (known?.size === f.size && known.time === f.time && known.name === f.name) { send(known.record); left-- } else wanted.push(f)
  }
  if (!left) { finish(); return stop }

  const start = () => {
    const worker = new Worker(new URL(import.meta.url))
    let f
    const next = () => { if (open && (f = wanted.shift())) worker.postMessage({ file: f.file, tool: f.tool, name: f.name }) }
    const done = record => { read.set(f.file, { size: f.size, time: f.time, name: f.name, record }); if (open) send(record); if (!--left) finish() }
    workers.add(worker)
    worker.on('message', record => { done(record); next() })
    // A file that breaks its worker (too big for memory) is listed like any other damaged one.
    worker.on('error', e => { workers.delete(worker); if (f) done(JSON.stringify(unreadable(f.file, f.tool, e))); if (open && wanted.length) start() })
    next()
  }
  for (let i = Math.min(4, wanted.length); i > 0; i--) start()
  return stop
}

function sendTraces(res) {
  res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/x-ndjson; charset=utf-8' })
  res.on('close', readTraces(o => res.write(o + '\n'), () => res.end(JSON.stringify({ done: true, folders: folders(), plan: claudePlan() }) + '\n')))
}

function sendLine(res, query, refuse) {
  const file = query.get('file'), number = Number(query.get('line'))
  if (!listed.has(file) || !(number >= 1)) return refuse(404, 'Not a trace this app listed.')
  fs.readFile(file, 'utf8', (e, text) => {
    const line = e ? undefined : text.split('\n')[number - 1]?.replace(/\r$/, '')
    if (line === undefined) return refuse(404, 'This line is no longer in the trace.')
    res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' }).end(line)
  })
}

export const serve = port => new Promise((resolve, reject) => {
  const server = http.createServer((req, res) => {
    const refuse = (code, why) => res.writeHead(code, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' }).end(why), at = server.address().port
    if (![`127.0.0.1:${at}`, `localhost:${at}`].includes(req.headers.host)) return refuse(403, 'Only this computer can open this app.')
    if (!['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site'])) return refuse(403, 'Other sites can’t open this app.')
    if (req.method !== 'GET') return refuse(405, 'Only GET.')
    const [where, query] = req.url.split('?')
    if (where === '/traces') return sendTraces(res)
    // Every opening of the page starts with the newest prices, so no amount changes after it is shown.
    if (where === '/prices.mjs') return refresh().then(() => res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/javascript; charset=utf-8' }).end('export const list = ' + JSON.stringify(list)))
    if (where === '/line') return sendLine(res, new URLSearchParams(query), refuse)
    if (where === '/favicon.ico') return res.writeHead(204, HEADERS).end()
    if (!Object.hasOwn(PAGE, where)) return refuse(404, 'Nothing here.')
    const [file, type] = PAGE[where]
    res.writeHead(200, { ...HEADERS, 'Content-Type': type + '; charset=utf-8' }).end(fs.readFileSync(new URL(file, import.meta.url)))
  })
  server.on('error', reject)
  server.listen(port, '127.0.0.1', () => resolve(server.address().port))
})
