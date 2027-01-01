// Serves the page and the traces, on this computer only.
import fs from 'node:fs'
import http from 'node:http'
import { list, refresh } from './costs/prices.mjs'
import { claudePlan, folders, listed, readTraces } from './read/traces.mjs'

const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
}
const PAGE = {
  // The code of both pages, each file under its own path.
  '/costs/amounts.mjs': ['costs/amounts.mjs', 'text/javascript'],
  '/costs/costs.mjs': ['costs/costs.mjs', 'text/javascript'],
  '/costs/data.mjs': ['costs/data.mjs', 'text/javascript'],
  '/costs/quota.mjs': ['costs/quota.mjs', 'text/javascript'],
  '/costs/spikes-data.mjs': ['costs/spikes-data.mjs', 'text/javascript'],
  '/page/overview/charts.mjs': ['page/overview/charts.mjs', 'text/javascript'],
  '/page/overview/check.mjs': ['page/overview/check.mjs', 'text/javascript'],
  '/page/overview/columns.mjs': ['page/overview/columns.mjs', 'text/javascript'],
  '/page/overview/dialog.mjs': ['page/overview/dialog.mjs', 'text/javascript'],
  '/page/overview/dom.mjs': ['page/overview/dom.mjs', 'text/javascript'],
  '/page/overview/explain.mjs': ['page/overview/explain.mjs', 'text/javascript'],
  '/page/overview/explainer.mjs': ['page/overview/explainer.mjs', 'text/javascript'],
  '/page/overview/gaps.mjs': ['page/overview/gaps.mjs', 'text/javascript'],
  '/page/overview/overview.mjs': ['page/overview/overview.mjs', 'text/javascript'],
  '/page/overview/quota.mjs': ['page/overview/quota.mjs', 'text/javascript'],
  '/page/overview/smooth.mjs': ['page/overview/smooth.mjs', 'text/javascript'],
  '/page/overview/spikes.mjs': ['page/overview/spikes.mjs', 'text/javascript'],
  '/page/overview/talk.mjs': ['page/overview/talk.mjs', 'text/javascript'],
  '/page/overview/terms.mjs': ['page/overview/terms.mjs', 'text/javascript'],
  '/page/overview/time.mjs': ['page/overview/time.mjs', 'text/javascript'],
  '/costs/trends-data.mjs': ['costs/trends-data.mjs', 'text/javascript'],
  '/page/trends/trends.mjs': ['page/trends/trends.mjs', 'text/javascript'],
  '/page/page.mjs': ['page/page.mjs', 'text/javascript'],
  '/read/lines.mjs': ['read/lines.mjs', 'text/javascript'],
  '/': ['page/index.html', 'text/html'],
  '/page/page.css': ['page/page.css', 'text/css'],
  '/page/logo.svg': ['page/logo.svg', 'image/svg+xml'], '/page/icon.svg': ['page/icon.svg', 'image/svg+xml'],
  '/page/local.svg': ['page/local.svg', 'image/svg+xml'], '/page/jost.woff2': ['page/jost.woff2', 'font/woff2'],
  // The Costs page, the first thing the app opens. '/' keeps the older screens.
  '/costs': ['page/overview/index.html', 'text/html'], '/page/overview/overview.css': ['page/overview/overview.css', 'text/css'],
  '/page/overview/time.css': ['page/overview/time.css', 'text/css'],
  '/page/overview/clock.svg': ['page/overview/clock.svg', 'image/svg+xml'], '/page/overview/grip.svg': ['page/overview/grip.svg', 'image/svg+xml'],
  '/page/overview/clean.css': ['page/overview/clean.css', 'text/css'],
  '/page/overview/spikes.css': ['page/overview/spikes.css', 'text/css'],
  '/page/jost-bold.woff2': ['page/jost-bold.woff2', 'font/woff2'],
  // This day, week and month next to the ones before.
  '/trends': ['page/trends/index.html', 'text/html'], '/page/trends/trends.css': ['page/trends/trends.css', 'text/css'],
  // How it works, also on the website.
  '/page/how.html': ['page/how.html', 'text/html'], '/page/how.css': ['page/how.css', 'text/css'], '/page/how.js': ['page/how.js', 'text/javascript'],
  // About, also on the website.
  '/page/about.html': ['page/about.html', 'text/html'], '/page/about.css': ['page/about.css', 'text/css'], '/page/about.js': ['page/about.js', 'text/javascript'],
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
    if (where === '/costs/prices.mjs') return refresh().then(() => res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/javascript; charset=utf-8' }).end('export const list = ' + JSON.stringify(list)))
    if (where === '/line') return sendLine(res, new URLSearchParams(query), refuse)
    if (where === '/favicon.ico') return res.writeHead(204, HEADERS).end()
    if (!Object.hasOwn(PAGE, where)) return refuse(404, 'Nothing here.')
    const [file, type] = PAGE[where]
    res.writeHead(200, { ...HEADERS, 'Content-Type': type + '; charset=utf-8' }).end(fs.readFileSync(new URL(file, import.meta.url)))
  })
  server.on('error', reject)
  server.listen(port, '127.0.0.1', () => resolve(server.address().port))
})
