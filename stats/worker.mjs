// Behind https://tokencostlens.com. The pages are static files and never reach this.
// POST /e notes one event from a page of the site: no cookie, no IP address. GET /stats shows the counts, behind a password.
// The app itself sends nothing.
const EVENTS = ['visit', 'open', 'copy', 'send'],
  DEVICES = ['computer', 'phone']
const BOTS = /bot|crawl|spider|slurp|preview|headless|lighthouse|python|curl|wget|axios|node/i
const AI =
  /(^|\.)(chatgpt\.com|openai\.com|claude\.ai|perplexity\.ai|gemini\.google\.com|copilot\.microsoft\.com|grok\.com)$|^(chatgpt|openai|claude|perplexity|gemini|copilot|grok)$/
const DAY = 86400000,
  BEGAN = '2027-01-01'

const note = async (request, env) => {
  const done = new Response(null, { status: 204 })
  if (request.headers.get('origin') !== new URL(request.url).origin || BOTS.test(request.headers.get('user-agent') ?? 'bot')) return done
  const [event, device, from = '', on = ''] = (await request.text()).slice(0, 200).split(' ')
  if (!EVENTS.includes(event) || !DEVICES.includes(device)) return done
  const name = from
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 60)
  const source = name && name !== 'tokencostlens.com' ? name : 'direct or unknown'
  const page = /^[a-z0-9-]{1,60}$/.test(on) ? on : 'home'
  env.EVENTS.writeDataPoint({ indexes: [event], blobs: [event, device, source, page] })
  return done
}

// No password set: nobody gets in.
const allowed = async (request, env) => {
  if (!env.STATS_PASSWORD) return false
  let given = ''
  try {
    given = atob((request.headers.get('authorization') ?? '').replace(/^Basic /, ''))
  } catch {}
  const hash = text => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return crypto.subtle.timingSafeEqual(await hash(given.slice(given.indexOf(':') + 1)), await hash(env.STATS_PASSWORD))
}

const json = async url => {
  const r = await fetch(url, { cf: { cacheTtl: 900, cacheEverything: true } })
  if (!r.ok) throw Error(url + ' ' + r.status)
  return r.json()
}
// null: could not be read. Shown as such, never as 0.
const orNull = promise =>
  promise.catch(e => {
    console.error(e)
    return null
  })

const esc = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt() + ';')
const num = n => (n == null ? '–' : n.toLocaleString('en'))

const stats = async (request, env) => {
  const asked = Number(new URL(request.url).searchParams.get('days')),
    days = [1, 7, 30].includes(asked) ? asked : 7
  const today = new Date().toISOString().slice(0, 10)
  const list = Array.from({ length: days }, (_, i) => new Date(Date.parse(today) - i * DAY).toISOString().slice(0, 10))
  const first = list.at(-1)
  const [rows, npm, releases] = await Promise.all([
    orNull(
      env.SQL.query({
        query:
          "SELECT toStartOfDay(timestamp) AS day, blob1 AS event, blob2 AS device, blob3 AS source, blob4 AS page, COUNT(*) AS n FROM events.analyticsEngine.tokencostlens_site WHERE timestamp >= $first AND blob3 != 'own-test' GROUP BY day, event, device, source, page LIMIT 10000",
        params: { first: first + 'T00:00:00Z' },
      }).then(r => r.data.map(x => ({ ...x, n: Number(x.n), day: String(x.day).slice(0, 10) }))),
    ),
    orNull(
      json(`https://api.npmjs.org/downloads/range/${first}:${today}/tokencostlens`).then(r =>
        Object.fromEntries(r.downloads.map(d => [d.day, d.downloads])),
      ),
    ),
    orNull(json('https://registry.npmjs.org/tokencostlens').then(r => Object.entries(r.time).filter(([v]) => /^\d+\.\d+\.\d+$/.test(v)))),
  ])
  const sum = test => rows && rows.filter(test).reduce((a, r) => a + r.n, 0)
  const on = (event, device) => r => r.event === event && (!device || r.device === device)
  const visits = sum(on('visit')),
    computer = sum(on('visit', 'computer')),
    copies = sum(on('copy', 'computer')),
    opens = sum(on('open', 'computer')),
    sends = sum(on('send'))
  const rate = computer ? Math.min(100, Math.round(((copies + opens) / computer) * 100)) + '%' : '–'
  const npmDays = npm && list.filter(d => npm[d] > 0 || (d in npm && d < list[1]))
  const downloads = npmDays?.length ? npmDays.reduce((a, d) => a + npm[d], 0) : null

  // Visits and copies by a name that each row gives.
  const table = (title, nameOf) => {
    const groups = {}
    for (const r of rows ?? []) (groups[nameOf(r)] ??= Object.fromEntries(EVENTS.map(e => [e, 0])))[r.event] += r.n
    const top = Object.entries(groups)
      .sort((a, b) => b[1].visit - a[1].visit)
      .slice(0, 15)
    const most = Math.max(1, ...top.map(([, s]) => s.visit))
    return top.length
      ? `<table><tr><th>${title}<th class="bar"><th>Visits<th>Opened, copied or sent</tr>${top.map(([name, s]) => `<tr><td>${esc(name)}<td class="bar"><i style="width:${(s.visit / most) * 100}%"></i><td>${num(s.visit)}<td>${num(EVENTS.filter(e => e !== 'visit').reduce((a, e) => a + s[e], 0))}</tr>`).join('')}</table>`
      : '<p class="note">No visits counted yet.</p>'
  }
  const card = (name, value, about) => `<div><b>${value}</b><span>${name}</span><small>${about}</small></div>`

  return `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>TokenCostLens stats</title><link rel="icon" href="icon.svg">
<style>
@font-face { font-family: Jost; src: url(jost.woff2); font-weight: 400 }
@font-face { font-family: Jost; src: url(jost-bold.woff2); font-weight: 700 }
body { font: 18px/1.4 Jost, system-ui, sans-serif; background: #141414; color: #fff; max-width: 860px; margin: 40px auto; padding: 0 24px }
header { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 12px }
h1 { font-size: 26px; margin: 0 } h2 { font-size: 20px; margin: 40px 0 8px }
nav a { color: #c8c8c8; padding: 6px 14px; text-decoration: none; border-radius: 99px } nav a[aria-current] { background: #fff; color: #141414 }
.cards { display: grid; grid-template-columns: 1.5fr 1fr 1fr 1fr; gap: 24px; margin-top: 32px }
.cards b { display: block; font-size: 40px; line-height: 1.1 } .cards div:first-child b { font-size: 64px; line-height: .95 } .cards span { display: block }
.cards { align-items: end } small, .note { color: #b4b4b4; font-size: 15px }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums } th { font-weight: 400; color: #b4b4b4; font-size: 15px }
th, td { text-align: right; padding: 7px 0 7px 16px; border-bottom: 1px solid #333 } th:first-child, td:first-child { text-align: left; padding-left: 0 }
.bar { width: 35% } .bar i { display: block; height: 10px; background: #8ab4f8; border-radius: 2px }
.bad { background: #5a1f1f; padding: 10px 14px; border-radius: 6px }
</style>
<header><h1>TokenCostLens stats</h1><nav>${[
    [1, 'Today'],
    [7, '7 days'],
    [30, '30 days'],
  ]
    .map(([d, t]) => `<a href="?days=${d}"${d === days ? ' aria-current="page"' : ''}>${t}</a>`)
    .join('')}</nav></header>
${rows ? '' : '<p class="bad">The visit counts could not be read. Reload in a minute.</p>'}
<div class="cards">${card('Try rate', rate, `opened a folder or copied the command, of ${num(computer)} computer visits`)}${card('Visits', num(visits), 'computers and phones')}${card('Opened', num(opens), 'a folder, in the browser')}${card('Copies', num(copies), `and ${num(sends)} sent from a phone`)}${card('npm downloads', num(downloads), 'includes bots and mirrors')}</div>
<h2>Where from</h2>
${table('Source', r => (AI.test(r.source) ? 'AI assistants' : r.source))}
<h2>Which page</h2>
<p class="note">The page they arrived on, and where they copied the command.</p>
${table('Page', r => r.page || 'home')}
<h2>By day</h2>
<table><tr><th>Day<th>Visits<th>Copies<th>npm downloads<th>Released</tr>${list
    .map(
      d =>
        `<tr><td>${d}<td>${num(d < BEGAN ? null : sum(r => r.event === 'visit' && r.day === d))}<td>${num(d < BEGAN ? null : sum(r => r.event === 'copy' && r.day === d))}<td>${num(npmDays?.includes(d) ? npm[d] : null)}<td>${esc(
          (releases ?? [])
            .filter(([, t]) => t.startsWith(d))
            .map(([v]) => v)
            .join(', '),
        )}</tr>`,
    )
    .join('')}</table>
<p class="note">Counting began on ${BEGAN}. Days are UTC. A visit shows up after a few minutes. npm reports a day or two late. Visits from this browser are not counted.</p>
<script>localStorage.setItem('uncounted', '1')</script></html>`
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (pathname === '/e' && request.method === 'POST') return note(request, env)
    if (pathname !== '/stats') return new Response('Not found', { status: 404 })
    const headers = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' }
    if (!(await allowed(request, env)))
      return new Response('Password needed', {
        status: 401,
        headers: { ...headers, 'www-authenticate': 'Basic realm="TokenCostLens stats"' },
      })
    return new Response(await stats(request, env), { headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } })
  },
}
