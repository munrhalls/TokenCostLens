// Serves the page and the traces, on this computer only.
import fs from 'node:fs'
import http from 'node:http'
import { list, refresh } from './costs/prices.mjs'
import { claudePlan, claudeUsage, folders, listed, readTraces } from './read/traces.mjs'

const HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
}
const PAGE = {
  // The code of the page, each file under its own path.
  ...Object.fromEntries(
    [
      ['costs', 'costs', 'groups', 'kinds', 'words'],
      ['costs/units', 'amounts', 'quota', 'windows'],
      ['costs/overview', 'data', 'spikes-data', 'why'],
      ['costs/trends', 'trends-data'],
      ['page/trends', 'trends'],
      ['read', 'lines'],
      ['page', 'newest', 'traces'],
      ['page/overview', 'kept', 'overview'],
      ['page/overview/sections/totals', 'charts', 'gaps', 'list'],
      ['page/overview/sections/spikes', 'spike-facts', 'spikes'],
      ['page/overview/sections/time', 'limits', 'time'],
      ['page/overview/sections/quota', 'explainer', 'quota'],
      ['page/overview/call', 'check', 'explain', 'result', 'talk'],
      ['page/overview/elements', 'columns', 'dialog', 'dom', 'smooth', 'terms'],
    ]
      .flatMap(([folder, ...names]) => names.map(name => `${folder}/${name}.mjs`))
      .map(f => ['/' + f, [f, 'text/javascript']]),
  ),
  // Pages, styles and pictures: an address stays when its file moves. The styles find the font and pictures by address.
  '/page/page.css': ['page/overview/style/page.css', 'text/css'],
  '/page/logo.svg': ['page/look/images/logo.svg', 'image/svg+xml'],
  '/page/icon.svg': ['page/look/images/icon.svg', 'image/svg+xml'],
  '/page/local.svg': ['page/look/images/local.svg', 'image/svg+xml'],
  '/page/jost.woff2': ['page/look/font/jost.woff2', 'font/woff2'],
  // The Costs page, the first thing the app opens. '/' leads to it.
  '/costs': ['page/overview/index.html', 'text/html'],
  '/page/overview/overview.css': ['page/overview/style/overview.css', 'text/css'],
  '/page/overview/time.css': ['page/overview/sections/time/time.css', 'text/css'],
  '/page/overview/clock.svg': ['page/overview/sections/time/clock.svg', 'image/svg+xml'],
  '/page/overview/grip.svg': ['page/overview/sections/time/grip.svg', 'image/svg+xml'],
  '/page/overview/clean.css': ['page/overview/style/clean.css', 'text/css'],
  '/page/overview/spikes.css': ['page/overview/sections/spikes/spikes.css', 'text/css'],
  '/page/jost-bold.woff2': ['page/look/font/jost-bold.woff2', 'font/woff2'],
  // Compare: this day, week and month next to the ones before.
  '/simple': ['page/trends/index.html', 'text/html'],
  '/page/trends/trends.css': ['page/trends/trends.css', 'text/css'],
  // How it works, also on the website.
  '/page/how.html': ['page/guides/how/how.html', 'text/html'],
  '/page/how.css': ['page/guides/how/how.css', 'text/css'],
  '/page/how.js': ['page/guides/how/how.js', 'text/javascript'],
  '/page/check-claude.png': ['page/look/images/check-claude.png', 'image/png'],
  '/page/check-codex.png': ['page/look/images/check-codex.png', 'image/png'],
  // About, also on the website.
  '/page/about.html': ['page/guides/about/about.html', 'text/html'],
  '/page/about.css': ['page/guides/about/about.css', 'text/css'],
  '/page/about.js': ['page/guides/about/about.js', 'text/javascript'],
}

function sendTraces(res) {
  res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/x-ndjson; charset=utf-8' })
  res.on(
    'close',
    readTraces(
      o => res.write(o + '\n'),
      () => res.end(JSON.stringify({ done: true, folders: folders(), plan: claudePlan(), usage: claudeUsage() }) + '\n'),
    ),
  )
}

function sendLine(res, query, refuse) {
  const file = query.get('file'),
    number = Number(query.get('line'))
  if (!listed.has(file) || !(number >= 1)) return refuse(404, 'Not a log this app listed.')
  fs.readFile(file, 'utf8', (e, text) => {
    const line = e ? undefined : text.split('\n')[number - 1]?.replace(/\r$/, '')
    if (line === undefined) return refuse(404, 'This line is no longer in the log.')
    res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' }).end(line)
  })
}

export const serve = port =>
  new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const refuse = (code, why) => res.writeHead(code, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' }).end(why),
        at = server.address().port
      if (![`127.0.0.1:${at}`, `localhost:${at}`].includes(req.headers.host)) return refuse(403, 'Only this computer can open this app.')
      if (!['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site']))
        return refuse(403, 'Other sites can’t open this app.')
      if (req.method !== 'GET') return refuse(405, 'Only GET.')
      const [where, query] = req.url.split('?')
      if (where === '/') return res.writeHead(302, { ...HEADERS, Location: '/costs' }).end()
      if (where === '/traces') return sendTraces(res)
      // Every opening of the page starts with the newest prices, so no amount changes after it is shown.
      if (where === '/costs/prices.mjs')
        return refresh().then(() =>
          res
            .writeHead(200, { ...HEADERS, 'Content-Type': 'text/javascript; charset=utf-8' })
            .end('export const list = ' + JSON.stringify(list)),
        )
      if (where === '/line') return sendLine(res, new URLSearchParams(query), refuse)
      if (where === '/favicon.ico') return res.writeHead(204, HEADERS).end()
      if (!Object.hasOwn(PAGE, where)) return refuse(404, 'Nothing here.')
      const [file, type] = PAGE[where]
      res.writeHead(200, { ...HEADERS, 'Content-Type': type + '; charset=utf-8' }).end(fs.readFileSync(new URL(file, import.meta.url)))
    })
    server.on('error', reject)
    server.listen(port, '127.0.0.1', () => resolve(server.address().port))
  })
