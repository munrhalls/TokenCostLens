#!/usr/bin/env node
// The command. It uses only old syntax before the version check, so that an old Node can still say what is wrong.
import { spawn } from 'node:child_process'

function stop(why) {
  console.error(why)
  process.exit(1)
}

if (parseInt(process.versions.node) < 22) stop('TokenCostLens needs Node 22 or later. This is Node ' + process.versions.node + '.')

const args = process.argv.slice(2)
let port = 0, open = true
while (args.length) {
  const arg = args.shift()
  if (arg === '--no-open') open = false
  else if (arg === '--port' && /^\d+$/.test(args[0]) && args[0] < 65536) port = Number(args.shift())
  else stop('Unknown option: ' + arg + '. The options are --no-open and --port <number>.')
}

import('./server.mjs').then(m => m.serve(port)).then(at => {
  const url = 'http://127.0.0.1:' + at + '/'
  console.log('TokenCostLens: ' + url)
  console.log('Ctrl+C stops it.')
  if (!open) return
  const command = { darwin: ['open', url], win32: ['cmd', '/c', 'start', '', url] }[process.platform] || ['xdg-open', url]
  // Without a browser to open, the address above is still there to click.
  spawn(command[0], command.slice(1), { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
}).catch(e => stop(e.code === 'EADDRINUSE' ? 'Port ' + port + ' is in use. Leave out --port to get a free one.' : 'TokenCostLens could not start: ' + e.message))
