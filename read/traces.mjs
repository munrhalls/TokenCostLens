// Finds the trace files of both tools and reads them with 4 worker threads, newest first.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isMainThread, parentPort, Worker } from 'node:worker_threads'
import { readClaude } from './read-claude.mjs'
import { readCodex } from './read-codex.mjs'

if (!isMainThread)
  parentPort?.on('message', ({ file, tool, name }) => {
    let record
    try {
      record = (tool === 'claude' ? readClaude : readCodex)(fs.readFileSync(file, 'utf8'), file)
      if (name) record.title = name
    } catch (e) {
      record = unreadable(file, tool, e)
    }
    parentPort.postMessage(JSON.stringify(record))
  })

const unreadable = (file, tool, e) => ({
  tool,
  file,
  title: '',
  cwd: '',
  start: null,
  end: null,
  calls: [],
  prompts: [],
  own: null,
  damaged: [{ line: 1, reason: 'This file can’t be read: ' + (e.code ?? e.message) }],
})

export function folders() {
  const claude = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'),
    codex = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
  return { claude: [path.join(claude, 'projects')], codex: [path.join(codex, 'sessions'), path.join(codex, 'archived_sessions')] }
}

// The kind of Claude plan, such as claude_pro. Nothing else in this file is kept or sent to the page.
const claudeSettings = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(process.env.CLAUDE_CONFIG_DIR || os.homedir(), '.claude.json'), 'utf8')) ?? {}
  } catch {
    return {}
  }
}
export function claudePlan() {
  const type = claudeSettings().oauthAccount?.organizationType
  return typeof type === 'string' ? type : ''
}
// The meter of the two limits, as Claude Code saved it when it last showed the usage: { five, week }, each { time, reset, used }.
// Only numbers and times leave here. What another account saved is left out.
export function claudeUsage() {
  const { cachedUsageUtilization: saved, oauthAccount } = claudeSettings(),
    time = saved?.fetchedAtMs,
    out = {}
  if (!Number.isFinite(time) || (saved.accountUuid && oauthAccount?.accountUuid && saved.accountUuid !== oauthAccount.accountUuid))
    return out
  for (const [name, key, length] of [
    ['five', 'five_hour', 5 * 3600000],
    ['week', 'seven_day', 7 * 24 * 3600000],
  ]) {
    const m = saved.utilization?.[key],
      reset = Date.parse(m?.resets_at)
    // A reset that this window can't have would only mislead.
    if (Number.isFinite(m?.utilization) && reset >= time && reset - time <= length + 60000) out[name] = { time, reset, used: m.utilization }
  }
  return out
}

// Codex keeps its conversation names in one file next to the traces. The last line for an id is its current name.
function codexNames() {
  const names = new Map()
  let text = ''
  try {
    text = fs.readFileSync(path.join(path.dirname(folders().codex[0]), 'session_index.jsonl'), 'utf8')
  } catch {
    /* no such file: the first prompt is the name */
  }
  for (const line of text.split('\n'))
    try {
      const { id, thread_name: name } = JSON.parse(line)
      if (id && typeof name === 'string') names.set(id, name.trim())
    } catch {
      /* an empty or damaged line */
    }
  return names
}

function listTraces() {
  const found = [],
    names = codexNames()
  for (const [tool, list] of Object.entries(folders()))
    for (const folder of list) {
      let entries = []
      try {
        entries = fs.readdirSync(folder, { recursive: true, withFileTypes: true })
      } catch {
        /* no such folder: no traces there */
      }
      for (const e of entries)
        if (e.isFile() && e.name.endsWith('.jsonl'))
          try {
            const file = path.join(e.parentPath, e.name),
              { size, mtimeMs } = fs.statSync(file)
            found.push({ file, tool, size, time: mtimeMs, name: tool === 'codex' ? names.get(e.name.slice(-42, -6)) : undefined })
          } catch {
            /* deleted a moment ago */
          }
    }
  return found.sort((a, b) => b.time - a.time)
}

// The files the page may ask lines of.
export const listed = new Set()
const read = new Map()

// Gives `send` one line of JSON per record: first the number of files, then each trace. Calls `end` when all are read.
// `pick` chooses the files, all of them when left out. Returns how to stop early.
export function readTraces(send, end, pick = files => files) {
  const list = pick(listTraces()),
    wanted = []
  let left = list.length,
    open = true
  const workers = new Set()
  const finish = () => {
    workers.forEach(w => w.terminate())
    if (open) end()
  }
  const stop = () => {
    open = false
    workers.forEach(w => w.terminate())
  }
  send(JSON.stringify({ files: left }))
  for (const f of list) {
    listed.add(f.file)
    const known = read.get(f.file)
    if (known?.size === f.size && known.time === f.time && known.name === f.name) {
      send(known.record)
      left--
    } else wanted.push(f)
  }
  if (!left) {
    finish()
    return stop
  }

  const start = () => {
    const worker = new Worker(new URL(import.meta.url))
    let f
    const next = () => {
      if (open && (f = wanted.shift())) worker.postMessage({ file: f.file, tool: f.tool, name: f.name })
    }
    const done = record => {
      read.set(f.file, { size: f.size, time: f.time, name: f.name, record })
      if (open) send(record)
      if (!--left) finish()
    }
    workers.add(worker)
    worker.on('message', record => {
      done(record)
      next()
    })
    // A file that breaks its worker (too big for memory) is listed like any other damaged one.
    worker.on('error', e => {
      workers.delete(worker)
      if (f) done(JSON.stringify(unreadable(f.file, f.tool, e)))
      if (open && wanted.length) start()
    })
    next()
  }
  for (let i = Math.min(4, wanted.length); i > 0; i--) start()
  return stop
}

// Every record at once. `progress` gets the number of files before the first one.
export const collect = (progress, pick) =>
  new Promise(done => {
    const records = []
    readTraces(
      line => {
        const r = JSON.parse(line)
        if (r.files === undefined) records.push(r)
        else progress(r.files)
      },
      () => done(records),
      pick,
    )
  })

export const nameOf = f => path.basename(f.file, '.jsonl')
// A subagent has a file of its own, in a folder with the name of its conversation.
export const talkOf = f => {
  const parts = f.file.split(/[\\/]/),
    i = parts.lastIndexOf('subagents')
  return i > 0 ? parts[i - 1] : nameOf(f)
}
// For `pick`. A call made since `from` is only in files changed since then, and so is every copy of it. Their conversations are read whole.
// A minute more, because the clock of the files may be a little behind.
export const changedSince = from => files => {
  const talks = new Set(files.filter(f => f.time >= from - 60000).map(talkOf))
  return files.filter(f => talks.has(talkOf(f)))
}
