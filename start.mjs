#!/usr/bin/env node
// The command. It uses only old syntax before the version check, so that an old Node can still say what is wrong.
import { spawn } from 'node:child_process'

function stop(why) {
  console.error(why)
  process.exit(1)
}

if (parseInt(process.versions.node) < 22) stop('TokenCostLens needs Node 22 or later. This is Node ' + process.versions.node + '.')

const HELP = `TokenCostLens shows where your Claude Code and Codex CLI token dollars went.
tcl is short for tokencostlens: both names do the same.

  tcl              open your costs in the browser. Ctrl+C stops it
  tcl open         open your costs in the browser, set to today

  tcl last         cost of the last answered prompt
  tcl chat         cost of the current conversation. Outside Claude Code and
                   Codex: the newest one, shown by name
  tcl today        costs since midnight
  tcl week         costs since Monday
  tcl month        costs since the 1st
  tcl all          all costs in your traces

  tcl simple       more or less than before? Today, this week and this month
                   next to the ones before: cost, and cost per prompt
  tcl simple week  what that cost is made of: models, thinking effort, cache
                   and output, and when. Also: simple today, simple month

  --quota          quota units with their range, not dollars. For last, chat,
                   today, week, month and all
                     tcl today --quota
  --json           print the costs as one JSON object
  --no-open        don't open the browser
  --port <n>       set the port
  --help           print this help

It reads the traces in ~/.claude/projects, ~/.codex/sessions and
~/.codex/archived_sessions, and the conversation names in
~/.codex/session_index.jsonl, or under CLAUDE_CONFIG_DIR and CODEX_HOME.
From ~/.claude.json it takes only the name of your plan, for quota units.
It sends nothing. All it downloads is the public price list.
--json has project names, no prompts, titles or full paths; an agent that
runs it sends what it reads to its provider. The same goes for tcl today, week,
month and all. tcl last shows the start of the prompt, tcl chat the title,
tcl simple only amounts.`

const args = process.argv.slice(2)
let port = 0, open = true, json = false, help = false, quota = false, command = ''
const PARTS = { today: 'day', week: 'week', month: 'month' }
let part = ''
const PRINTS = ['last', 'chat', 'today', 'week', 'month', 'all']
while (args.length) {
  const arg = args.shift()
  if (arg === '--no-open') open = false
  else if (arg === '--json') json = true
  else if (arg === '--help' || arg === '-h') help = true
  else if (arg === '--quota') quota = true
  else if (!command && (arg === 'open' || arg === 'simple' || PRINTS.includes(arg))) command = arg
  else if (command === 'simple' && !part && Object.hasOwn(PARTS, arg)) part = arg
  else if (arg === '--port' && /^\d+$/.test(args[0]) && args[0] < 65536) port = Number(args.shift())
  else {
    console.error((arg === '--port' ? '--port needs a number from 0 to 65535.' : (arg[0] === '-' ? 'Unknown option: ' : 'Unknown command: ') + arg + '.') + '\n\n' + HELP)
    process.exit(2)
  }
}

const prints = PRINTS.includes(command)
if (!help && (quota && !prints || json && command)) {
  console.error(quota && !prints ? '--quota goes with ' + PRINTS.join(', ') + '. Example: tcl today --quota' : '--json goes without a command.')
  process.exit(2)
}

const failed = e => stop(e.code === 'EADDRINUSE' ? 'Port ' + port + ' is in use. Leave out --port to get a free one.' : 'TokenCostLens could not start: ' + e.message)
if (help) console.log(HELP)
else if (json) import('./terminal/json.mjs').then(m => m.printJson()).catch(failed)
else if (command === 'simple') import('./terminal/simple.mjs').then(m => m.print(PARTS[part])).catch(failed)
else if (prints) import('./terminal/print.mjs').then(m => m.print(command, quota)).catch(failed)
else import('./server.mjs').then(m => m.serve(port)).then(at => {
  const url = 'http://127.0.0.1:' + at + '/', costs = url + 'costs' + (command === 'open' ? '?time=today' : '')
  console.log('TokenCostLens: ' + costs)
  console.log('Ctrl+C stops it.')
  if (!open) return
  const opener = { darwin: ['open', costs], win32: ['cmd', '/c', 'start', '', costs] }[process.platform] || ['xdg-open', costs]
  // Without a browser to open, the address above is still there to click.
  spawn(opener[0], opener.slice(1), { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
}).catch(failed)
