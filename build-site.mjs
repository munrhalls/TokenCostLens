// Puts the website together in dist/: site/, the shared guides, and the app itself, which reads a folder the user opens.
// The same page and cost code as the app; only the two modules that need Node are swapped. `--serve 4000` shows it on this computer.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const out = (from, to) => {
  fs.mkdirSync(path.dirname('dist/' + to), { recursive: true })
  fs.copyFileSync(from, 'dist/' + to)
}
fs.rmSync('dist', { recursive: true, force: true })
fs.cpSync('site', 'dist', { recursive: true })
const GUIDES = ['page/guides/how/how', 'page/guides/about/about'].flatMap(f => ['.html', '.css', '.js'].map(e => f + e)),
  LOOK = [
    'images/logo.svg',
    'images/icon.svg',
    'images/local.svg',
    'images/check-claude.png',
    'images/check-codex.png',
    'font/jost.woff2',
    'font/jost-bold.woff2',
  ].map(f => 'page/look/' + f)
for (const f of [...GUIDES, ...LOOK, 'page/look/font/OFL.txt', 'docs/screenshot.png', 'llms.txt']) out(f, path.basename(f))

// The app. Addresses are the ones server.mjs gives.
for (const f of [...GUIDES, ...LOOK]) out(f, 'page/' + path.basename(f))
for (const f of fs.globSync('{costs,page}/**/*.mjs')) out(f, f)
for (const f of ['lines', 'read-claude', 'read-codex']) out(`read/${f}.mjs`, `read/${f}.mjs`)
for (const [from, to] of Object.entries({
  'page/overview/style/page.css': 'page/page.css',
  'page/overview/style/overview.css': 'page/overview/overview.css',
  'page/overview/style/clean.css': 'page/overview/clean.css',
  'page/overview/sections/time/time.css': 'page/overview/time.css',
  'page/overview/sections/time/clock.svg': 'page/overview/clock.svg',
  'page/overview/sections/time/grip.svg': 'page/overview/grip.svg',
  'page/overview/sections/spikes/spikes.css': 'page/overview/spikes.css',
  'page/trends/trends.css': 'page/trends/trends.css',
  'site/open/traces.mjs': 'page/traces.mjs',
  'site/open/prices.mjs': 'costs/prices.mjs',
}))
  out(from, to)
fs.writeFileSync(
  'dist/costs/published.mjs',
  'export const published = ' + JSON.stringify(JSON.parse(fs.readFileSync('prices.json', 'utf8'))),
)
for (const [from, to] of [
  ['overview', 'costs'],
  ['trends', 'simple'],
])
  fs.writeFileSync(
    `dist/${to}.html`,
    fs.readFileSync(`page/${from}/index.html`, 'utf8').replace('</head>', '<link rel="stylesheet" href="/open/open.css">\n</head>'),
  )

// The browser itself stops these two pages from sending anything: the only address they may ask is the price list.
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src https://raw.githubusercontent.com/munrhalls/TokenCostLens/prices/prices.json; base-uri 'none'; form-action 'none'; frame-src 'self'; frame-ancestors 'self'"
const HEADERS = {
  ...Object.fromEntries(['/costs', '/simple', '/open/worker.mjs'].map(p => [p, CSP])),
  '/': "connect-src 'self'", // the movie, and the count of visits
}
fs.writeFileSync(
  'dist/_headers',
  Object.entries(HEADERS)
    .map(([p, csp]) => `${p}\n  Content-Security-Policy: ${csp}\n`)
    .join(''),
)

const at = process.argv.indexOf('--serve')
if (at > 0) {
  const TYPE = {
    html: 'text/html',
    css: 'text/css',
    js: 'text/javascript',
    mjs: 'text/javascript',
    svg: 'image/svg+xml',
    png: 'image/png',
    jpg: 'image/jpeg',
    woff2: 'font/woff2',
    mp4: 'video/mp4',
    txt: 'text/plain',
    xml: 'text/xml',
  }
  const server = http
    .createServer((req, res) => {
      const where = path.posix.normalize(decodeURIComponent(req.url.split('?')[0])),
        file = ['dist' + where, `dist${where}.html`, `dist${where}/index.html`].find(f =>
          fs.statSync(f, { throwIfNoEntry: false })?.isFile(),
        )
      if (!file) return res.writeHead(404).end('Nothing here.')
      const size = fs.statSync(file).size,
        [, from, to] = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '') ?? [],
        part = from && { start: +from, end: to ? +to : size - 1 }
      res.writeHead(part ? 206 : 200, {
        'Content-Type': (TYPE[file.split('.').pop()] ?? 'application/octet-stream') + '; charset=utf-8',
        'Cache-Control': 'no-store',
        'Accept-Ranges': 'bytes',
        ...(part && { 'Content-Range': `bytes ${part.start}-${part.end}/${size}` }),
        ...(HEADERS[where] && { 'Content-Security-Policy': HEADERS[where] }),
      })
      fs.createReadStream(file, part).pipe(res)
    })
    .listen(+process.argv[at + 1], '127.0.0.1', () => console.log(`http://127.0.0.1:${server.address().port}/`))
}
