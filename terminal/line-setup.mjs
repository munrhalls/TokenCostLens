// tcl line on, tcl line off: puts the live line into the settings of Claude Code and Codex, and takes it out again.
// Only the text of its own setting changes; everything else in the file stays as it is, byte for byte.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { EVERY, HOME, load, measure, save, START } from './line.mjs'
import { TOOL } from './line-codex.mjs'

// The line runs from a copy of its own: npm may delete the folder npx uses, and a global install can need admin rights.
const APP = path.join(HOME, 'app'),
  COPY = path.join(APP, 'start.mjs'),
  PARTS = ['start.mjs', 'package.json', 'prices.json', 'terminal', 'read', 'costs']
const SETUP = path.join(HOME, 'setup.json'),
  KEY = '"statusLine"',
  windows = process.platform === 'win32'
const read = file => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null)
const parse = text => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
// The path as one word. On Windows Claude Code uses Git Bash or PowerShell: both take forward slashes and double quotes.
const word = s => (windows ? `"${s.replaceAll('\\', '/')}"` : `'${s.replaceAll("'", "'\\''")}'`)

const claude = {
  name: 'Claude Code',
  folder: () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'),
  file: 'settings.json',
  // Gives the text to take out and the text to put in, or why not.
  change(text) {
    const all = text === null ? {} : parse(text)
    if (!all || typeof all !== 'object' || Array.isArray(all)) return { why: 'can’t be read as JSON' }
    const old = all.statusLine,
      before = old?.command
    if (old && windows) return { why: 'has a status line already. On Windows this can’t run both' }
    if (old && typeof before !== 'string') return { why: 'has a status line this app doesn’t know' }
    const mine = { ...old, type: 'command', command: `node ${word(COPY)} line`, refreshInterval: EVERY },
      value = JSON.stringify(mine)
    const wanted = { ...all, statusLine: mine },
      right = (from, to) => isDeepStrictEqual(parse(text.replace(from, () => to)), wanted)
    if (text === null) return { from: null, to: `{\n  ${KEY}: ${value}\n}\n` }
    if (!old) {
      const from = text.slice(0, text.indexOf('{') + 1),
        to = `${from}\n  ${KEY}: ${value}${Object.keys(all).length ? ',' : '\n'}`
      return right(from, to) ? { from, to } : { why: 'has a form this app doesn’t know' }
    }
    // The setting ends at the first } that makes the whole file come out right.
    for (let at = text.indexOf(KEY); at >= 0; at = text.indexOf(KEY, at + 1))
      for (let end = text.indexOf('}', at); end >= 0; end = text.indexOf('}', end + 1)) {
        const from = text.slice(at, end + 1),
          to = `${KEY}: ${value}`
        if (right(from, to)) return { from, to, before }
      }
    return { why: 'has a form this app doesn’t know' }
  },
}

const codex = {
  name: 'Codex',
  folder: () => process.env.CODEX_HOME || path.join(os.homedir(), '.codex'),
  file: 'config.toml',
  change(text) {
    text ??= ''
    if (/^\s*status_line_provider\s*=/m.test(text)) return { why: 'has a custom status line already. Codex shows one at a time' }
    if (/^\s*(tui\s*[.=]|mcp_servers\s*=|\[mcp_servers\.tokencostlens\])/m.test(text)) return { why: 'has a form this app doesn’t know' }
    // Codex doesn't pass these on by itself.
    const env = ['CODEX_HOME', 'CLAUDE_CONFIG_DIR', 'TOKENCOSTLENS_HOME']
      .filter(k => process.env[k])
      .map(k => `${k} = ${JSON.stringify(process.env[k])}`)
    const choice = `status_line_provider = { server = "tokencostlens", tool = "${TOOL}" }\n`,
      server = `\n[mcp_servers.tokencostlens]\ncommand = "node"\nargs = [${JSON.stringify(COPY)}, "line", "codex"]\n${env.length ? `env = { ${env.join(', ')} }\n` : ''}`
    const tui = text.match(/^\[tui\][^\n]*\n/m)?.[0]
    return {
      parts: tui
        ? [
            [tui, tui + choice],
            ['', server],
          ]
        : [['', `\n[tui]\n${choice}${server}`]],
    }
  },
}
const TOOLS = { claude, codex }

// For the menu of the app: whether the line is on, and the settings files that `on` or `off` would change.
export function state() {
  const setup = Object.values(load(SETUP) ?? {})
  const found = Object.values(TOOLS).filter(t => fs.existsSync(t.folder()))
  return setup.length ? { on: true, files: setup.map(s => s.file) } : { on: false, files: found.map(t => path.join(t.folder(), t.file)) }
}

export async function on() {
  const found = Object.values(TOOLS).some(t => fs.existsSync(t.folder()))
  if (!found) return console.log('No Claude Code or Codex on this computer yet.')
  // Doing it again brings the copy up to date.
  const from = path.dirname(START)
  if (from !== APP) for (const p of PARTS) fs.cpSync(path.join(from, p), path.join(APP, p), { recursive: true })
  const setup = load(SETUP) ?? {}
  for (const [tool, { name, folder, file: base, change }] of Object.entries(TOOLS)) {
    if (!fs.existsSync(folder())) continue
    if (setup[tool]) {
      console.log(`${name}: already on.`)
      continue
    }
    const file = path.join(folder(), base),
      text = read(file),
      { why, parts, from, to, before } = change(text)
    if (why) {
      console.log(`${name}: not changed. ${file} ${why}.`)
      continue
    }
    // What to undo is kept before anything changes.
    setup[tool] = { file, created: text === null, parts: parts ?? [[from ?? '', to]], before }
    save(SETUP, setup)
    fs.writeFileSync(
      file,
      setup[tool].parts.reduce((t, [a, b]) => (a ? t.replace(a, () => b) : t + b), text ?? ''),
    )
    console.log(
      `${name}: on.${before ? ' The status line you had stays, above it.' : ''}${tool === 'codex' ? ' Start Codex again to see it.' : ''}`,
    )
  }
  // So that the amounts are there from the first look.
  if (Object.keys(setup).length) await measure()
  else fs.rmSync(HOME, { recursive: true, force: true })
  if (Object.keys(setup).length) console.log('To take it out: npx tokencostlens line off')
}

export function off() {
  const setup = load(SETUP) ?? {}
  for (const [tool, { file, created, parts }] of Object.entries(setup)) {
    const { name } = TOOLS[tool],
      text = read(file) ?? ''
    if (!parts.every(([, b]) => text.includes(b))) {
      // Changed by someone since: taking out a guess could break the file.
      if (/tokencostlens|start\.mjs/i.test(text)) {
        console.log(`${name}: ${file} was changed since. Take out the status line of TokenCostLens there, then run this again.`)
        continue
      }
    } else {
      const rest = parts.reduceRight((t, [a, b]) => t.replace(b, () => a), text)
      if (created && !rest.trim()) fs.rmSync(file)
      else fs.writeFileSync(file, rest)
    }
    delete setup[tool]
    console.log(`${name}: off.`)
  }
  if (Object.keys(setup).length) save(SETUP, setup)
  else fs.rmSync(HOME, { recursive: true, force: true })
}
