// The keys under the address, in a terminal: one key prints what a command prints, while the app keeps serving the page.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const MENU = `t today   w week   m month   l last prompt
c compare  i live line on/off   q quit`
const COMMANDS = { t: 'today', w: 'week', m: 'month', l: 'last', c: 'compare' }
const START = fileURLToPath(new URL('../start.mjs', import.meta.url))

// The command in a process of its own: the same output, and its errors can't stop the app.
function start(args) {
  const child = spawn(process.execPath, [START, ...args], { stdio: ['ignore', 'inherit', 'inherit'] })
  const done = new Promise((resolve, reject) => child.on('error', reject).on('close', resolve))
  return { done, kill: () => child.kill() }
}

// What `y` would do to the live line: the command, and the words that ask.
async function askLine() {
  const { state } = await import('./line-setup.mjs')
  const { on, files } = state()
  if (!files.length) return { words: 'No Claude Code or Codex on this computer yet.' }
  const turn = on ? 'off' : 'on'
  return {
    args: ['line', turn],
    words: `The live line is ${on ? 'on' : 'off'}. y turns it ${turn} and changes ${files.join(' and ')}.\nAny other key cancels.`,
  }
}

export function menu({ input = process.stdin, output = process.stdout, run = start, ask = askLine, quit = () => process.exit() } = {}) {
  let busy = false,
    asked = null, // the command that waits for a y
    printing = null,
    changing = false // the command that runs changes settings
  const say = text => output.write(text + '\n')
  const show = () => say('\n' + MENU)
  const failed = e => say('This did not work: ' + e.message)

  async function print(args) {
    busy = true
    changing = args[0] === 'line'
    say('')
    try {
      printing = run(args)
      await printing.done
    } catch (e) {
      failed(e)
    }
    printing = null
    busy = false
    show()
  }

  async function line() {
    busy = true
    try {
      const { args, words } = await ask()
      say('\n' + words)
      if (args) asked = args
      else show()
    } catch (e) {
      failed(e)
      show()
    }
    busy = false
  }

  function leave() {
    // A change of the settings is left to finish.
    if (!changing) printing?.kill()
    input.setRawMode(false)
    input.pause()
    quit()
  }

  function press(chunk) {
    if (chunk.includes('\x03')) return leave()
    const key = chunk.toLowerCase()
    // At the question, every key but y cancels, q too.
    if (key === 'q' && !asked) return leave()
    if (busy) return
    if (asked) {
      const args = asked
      asked = null
      if (key === 'y') return print(args)
      say('Not changed.')
      return show()
    }
    if (Object.hasOwn(COMMANDS, key)) return print([COMMANDS[key]])
    if (key === 'i') return line()
  }

  input.setRawMode(true)
  input.setEncoding('utf8')
  input.on('data', press)
  say(MENU)
}
