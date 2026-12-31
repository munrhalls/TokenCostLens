#!/usr/bin/env node
// The command. It uses only old syntax before the version check, so that an old Node can still say what is wrong.
import { spawn } from 'node:child_process'

function stop(why) {
  console.error(why)
  process.exit(1)
}

if (parseInt(process.versions.node) < 22) stop('TokenCostLens needs Node 22 or later. This is Node ' + process.versions.node + '.')

const HELP = `TokenCostLens shows where your Claude Code and Codex CLI token dollars went.
Without options it opens a page in your browser. Ctrl+C stops it.

Usage: tokencostlens [options]

  --json        print the costs as one JSON object and exit
                  tokencostlens --json
  --no-open     don't open the browser
                  tokencostlens --no-open
  --port <n>    set the port
                  tokencostlens --port 8080
  --help        print this help
                  tokencostlens --help

It reads the traces in ~/.claude/projects, ~/.codex/sessions and
~/.codex/archived_sessions, and the conversation names in
~/.codex/session_index.jsonl, or under CLAUDE_CONFIG_DIR and CODEX_HOME.
From ~/.claude.json it takes only the name of your plan, for quota units.
It sends nothing. All it downloads is the public price list.
--json has project names, no prompts, titles or full paths; an agent that
runs it sends what it reads to its provider.`

const args = process.argv.slice(2)
let port = 0, open = true, json = false, help = false
while (args.length) {
  const arg = args.shift()
  if (arg === '--no-open') open = false
  else if (arg === '--json') json = true
  else if (arg === '--help') help = true
  else if (arg === '--port' && /^\d+$/.test(args[0]) && args[0] < 65536) port = Number(args.shift())
  else {
    console.error((arg === '--port' ? '--port needs a number from 0 to 65535.' : 'Unknown option: ' + arg + '.') + '\n\n' + HELP)
    process.exit(2)
  }
}

const failed = e => stop(e.code === 'EADDRINUSE' ? 'Port ' + port + ' is in use. Leave out --port to get a free one.' : 'TokenCostLens could not start: ' + e.message)
if (help) console.log(HELP)
else if (json) import('./json.mjs').then(m => m.printJson()).catch(failed)
else import('./server.mjs').then(m => m.serve(port)).then(at => {
  const url = 'http://127.0.0.1:' + at + '/', costs = url + 'costs'
  console.log('TokenCostLens: ' + costs)
  console.log('Ctrl+C stops it.')
  if (!open) return
  const command = { darwin: ['open', costs], win32: ['cmd', '/c', 'start', '', costs] }[process.platform] || ['xdg-open', costs]
  // Without a browser to open, the address above is still there to click.
  spawn(command[0], command.slice(1), { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
}).catch(failed)
