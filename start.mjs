#!/usr/bin/env node
// The command. It uses only old syntax before the version check, so that an old Node can still say what is wrong.
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

function stop(why) {
  console.error(why)
  process.exit(1)
}

if (parseInt(process.versions.node) < 22) stop('TokenCostLens needs Node 22 or later. This is Node ' + process.versions.node + '.')

const HELP = `TokenCostLens shows where your Claude Code and Codex CLI token dollars went.
tcl is short for tokencostlens: both names do the same.

  tcl              open your costs in the browser. Ctrl+C stops it
  tcl open         open your costs in the browser, set to today
                   Both use http://127.0.0.1:4777, or a free port if it is
                   taken. In a terminal, one key then prints today, week,
                   month, last or compare, or turns the live line on or off

  tcl last         cost of the last answered prompt
  tcl chat         cost of the current conversation. Outside Claude Code and
                   Codex: the newest one, shown by name
  tcl today        costs since midnight
  tcl week         costs since Monday
  tcl month        costs since the 1st
  tcl all          all costs in your logs

  tcl compare      more or less than before? Today, this week and this month
                   next to the ones before: cost, and cost per prompt
  tcl compare week what that cost is made of: models, thinking effort, cache
                   and output, and when. Also: compare today, compare month

  tcl line on      show context, limits, today's cost and cost spikes live in
                   Claude Code and Codex. tcl line off takes it out

  --quota          quota units with their range, not dollars. For last, chat,
                   today, week, month and all
                     tcl today --quota
  --json           print the costs of all time as one JSON object
  --no-open        don't open the browser
  --port <n>       set the port
  --version        print the version
  --help           print this help

It reads the logs in ~/.claude/projects, ~/.codex/sessions and
~/.codex/archived_sessions, and the conversation names in
~/.codex/session_index.jsonl, or under CLAUDE_CONFIG_DIR and CODEX_HOME.
From ~/.claude.json it takes only the name of your plan and your usage limits:
how much is used and when they reset. From ~/.claude/settings.json: after how
many days Claude Code deletes its logs.
It sends nothing. All it downloads is the public price list. It writes no files,
except with tcl line on: its setting, and a copy of the app
and amounts in ~/.tokencostlens.
--json has project names, no prompts, titles or full paths; an agent that
runs it sends what it reads to its provider. The same goes for tcl today, week,
month and all. tcl last shows the start of the prompt, tcl chat the title,
tcl compare only amounts.`

const args = process.argv.slice(2)
let port,
  open = true,
  json = false,
  help = false,
  quota = false,
  command = ''
const PARTS = { today: 'day', week: 'week', month: 'month' },
  LINE = ['on', 'off', 'measure', 'codex'] // the last two are for the line itself
let part = ''
const PRINTS = ['last', 'chat', 'today', 'week', 'month', 'all']
const COMMANDS = ['open', 'compare', 'line', ...PRINTS],
  OPTIONS = ['--quota', '--json', '--no-open', '--port', '--version', '--help']
const wrong = why => {
  console.error(why + '\nSee tcl --help.')
  process.exit(2)
}
// How many letters to change, add or leave out to get from one word to the other.
const apart = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++)
    row = row.reduce(
      (next, up, j) => [...next, j ? Math.min(up + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) : i],
      [],
    )
  return row[b.length]
}
const meant = (arg, words) => {
  const [best] = words.map(w => [apart(arg, w), w]).sort((a, b) => a[0] - b[0])
  return best[0] <= 2 ? ' Did you mean ' + best[1] + '?' : ''
}
while (args.length) {
  const next = args.shift(),
    arg = next === 'simple' ? 'compare' : next // its name until 1.8
  if (arg === '--no-open') open = false
  else if (arg === '--json') json = true
  else if (arg === '--help' || arg === '-h' || (arg === 'help' && !command)) help = true
  else if (arg === '--version' || arg === '-v') {
    console.log(JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')).version)
    process.exit()
  } else if (arg === '--quota') quota = true
  else if (!command && COMMANDS.includes(arg)) command = arg
  else if (command === 'compare' && !part && Object.hasOwn(PARTS, arg)) part = arg
  else if (command === 'line' && !part && LINE.includes(arg)) part = arg
  else if (arg === '--port' && /^\d+$/.test(args[0]) && args[0] < 65536) port = Number(args.shift())
  else if (arg === '--port') wrong('--port needs a number from 0 to 65535.')
  else if (arg[0] === '-') wrong('Unknown option: ' + arg + '.' + meant(arg, OPTIONS))
  else if (command && COMMANDS.includes(arg)) wrong('One command at a time: ' + (part || command) + ' or ' + arg + '.')
  else
    wrong(
      'Unknown command: ' +
        arg +
        '.' +
        meant(arg, command === 'compare' ? Object.keys(PARTS) : command === 'line' ? LINE.slice(0, 2) : COMMANDS),
    )
}

const prints = PRINTS.includes(command)
if (!help && ((quota && !prints) || (json && command))) {
  console.error(
    quota && !prints ? '--quota goes with ' + PRINTS.join(', ') + '. Example: tcl today --quota' : '--json goes without a command.',
  )
  process.exit(2)
}

// Started with `&`, reading a key would suspend the app. `ps` marks what is in front with a +. Windows has no such thing.
const inFront = () => {
  if (process.platform === 'win32') return true
  const { stdout } = spawnSync('ps', ['-o', 'stat=', '-p', String(process.pid)], { encoding: 'utf8' })
  return !stdout?.trim() || stdout.includes('+')
}
const failed = e =>
  stop(
    e.code === 'EADDRINUSE'
      ? 'Port ' + port + ' is in use. Leave out --port to get a free one.'
      : 'TokenCostLens could not start: ' + e.message,
  )
if (help) console.log(HELP)
else if (json) import('./terminal/json.mjs').then(m => m.printJson()).catch(failed)
else if (command === 'compare') import('./terminal/compare.mjs').then(m => m.print(PARTS[part])).catch(failed)
else if (command === 'line')
  (part === 'codex'
    ? import('./terminal/line-codex.mjs').then(m => m.serveCodex())
    : part === 'on' || part === 'off'
      ? import('./terminal/line-setup.mjs').then(m => m[part]())
      : import('./terminal/line.mjs').then(m => (part ? m.measure() : m.line()))
  ).catch(failed)
else if (prints) import('./terminal/print.mjs').then(m => m.print(command, quota)).catch(failed)
else
  import('./server.mjs')
    // The same address every time, so that a bookmark keeps working. Taken: any free port.
    .then(m => (port === undefined ? m.serve(4777).catch(() => m.serve(0)) : m.serve(port)))
    .then(at => {
      const url = 'http://127.0.0.1:' + at + '/',
        costs = url + 'costs' + (command === 'open' ? '?time=today' : '')
      console.log('TokenCostLens: ' + costs)
      // Keys are read only when a person is there. Pipes and scripts get these two lines.
      if (process.stdin.isTTY && process.stdout.isTTY && inFront()) import('./terminal/menu.mjs').then(m => m.menu()).catch(failed)
      else console.log('Ctrl+C stops it.')
      if (!open) return
      const opener = { darwin: ['open', costs], win32: ['cmd', '/c', 'start', '', costs] }[process.platform] || ['xdg-open', costs]
      // Without a browser to open, the address above is still there to click.
      spawn(opener[0], opener.slice(1), { stdio: 'ignore', detached: true })
        .on('error', () => {})
        .unref()
    })
    .catch(failed)
