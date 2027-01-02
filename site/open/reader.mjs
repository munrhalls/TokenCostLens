// Reads the opened folders and holds what was read, for as long as the tab is open. The pages over it ask through window.logs.
import { traces } from '/open/folders.mjs'
import { ask } from '/open/panel.mjs'
import { load, remove, save } from '/open/store.mjs'

const places = new Map(), // where traces were found, by path
  listed = new Map(),
  read = new Map()
let answers = null,
  fresh = false

const unreadable = (f, why) => ({
  tool: f.tool,
  file: f.file,
  title: '',
  cwd: '',
  start: null,
  end: null,
  calls: [],
  prompts: [],
  own: null,
  damaged: [{ line: 1, reason: 'This file can’t be read: ' + why, unread: true, time: f.time }],
})

async function readFolders(progress) {
  const begin = performance.now(),
    all = (await Promise.all([...places.values()].map(traces))).flat().sort((a, b) => b.time - a.time),
    records = [],
    wanted = []
  for (const f of all) {
    listed.set(f.file, f)
    const known = read.get(f.file)
    if (known?.size === f.size && known.time === f.time) records.push(known.record)
    else wanted.push(f)
  }
  const total = wanted.reduce((n, f) => n + f.size, 0)
  let told = 0,
    finished = 0
  const tell = () => {
    if (performance.now() - told < 100) return
    told = performance.now()
    // What has been read so far is drawn only when the rest takes longer than another second.
    const spent = told - begin,
      left = (spent * (total - finished)) / finished
    progress({ records, files: all.length, late: spent > 3000 && left > 1000 })
  }
  const one = (worker, f, blob) =>
    new Promise(done => {
      worker.waiting.set(f.file, done)
      worker.postMessage({ blob, file: f.file, tool: f.tool, name: f.name })
    })
  const work = async worker => {
    for (let f; (f = wanted.shift());) {
      let answer
      // A conversation in use grows while it is read, and the browser then refuses the older copy: the second try takes a new one.
      for (let i = 0; i < 2 && !answer?.record; i++)
        answer = await (i ? f.open() : Promise.resolve(f.blob)).then(
          blob => one(worker, f, blob),
          e => ({ failed: e.message }),
        )
      const record = answer.record ?? unreadable(f, answer.failed)
      if (answer.record) read.set(f.file, { size: f.size, time: f.time, record })
      records.push(record)
      finished += f.size
      tell()
    }
  }
  // Each worker holds two traces, so that the next one is already coming in while it reads.
  const team = async () => {
    const worker = new Worker('/open/worker.mjs', { type: 'module' }),
      waiting = (worker.waiting = new Map()),
      answer = (file, data) => {
        const done = waiting.get(file)
        waiting.delete(file)
        done?.(data)
      }
    worker.onmessage = e => answer(e.data.file, e.data)
    worker.onerror = e => [...waiting.keys()].forEach(file => answer(file, { failed: e.message }))
    await Promise.all([work(worker), work(worker)])
    worker.terminate()
  }
  await Promise.all(Array.from({ length: Math.min(navigator.hardwareConcurrency || 4, 12, wanted.length) }, team))
  const folders = { claude: [], codex: [] }
  for (const { tool, path } of places.values()) folders[tool].push(path)
  return { records, folders }
}

async function readAll(progress) {
  if (answers && !fresh) return answers
  const before = answers ?? (await load())
  if (!places.size) return (answers = before)
  fresh = false
  const now = await readFolders(progress),
    at = { claude: Date.now(), codex: Date.now() }
  // A tool whose folder was not opened this time keeps what was read before.
  for (const tool of ['claude', 'codex'])
    if (before?.folders[tool].length && !now.folders[tool].length) {
      now.folders[tool] = before.folders[tool]
      now.records.push(...before.records.filter(r => r.tool === tool))
      at[tool] = before.at[tool]
    }
  answers = { ...now, at, plan: before?.plan ?? '' }
  const { saved, ...plain } = answers
  answers.saved = save(plain).then(
    () => true,
    () => false,
  )
  return answers
}

async function lineOf(file, line) {
  if (!listed.has(file))
    return { ok: false, text: 'This line is in your log, which is not open now. Press Update and open the folder to see it.' }
  try {
    const raw = (await (await listed.get(file).open()).text()).split('\n')[line - 1]
    if (raw !== undefined) return { ok: true, text: raw.replace(/\r$/, '') }
  } catch {
    /* gone since it was read */
  }
  return { ok: false, text: 'This line is no longer in the trace.' }
}

const keep = found => {
  for (const f of found) places.set(f.path, f)
  fresh = true
}
window.logs = {
  keep,
  readAll,
  lineOf,
  // Gives true when a folder was opened. `tool`: only this one.
  async add(tool) {
    const found = await ask(tool)
    if (found) keep(found)
    return !!found
  },
  pro() {
    answers.plan = 'claude_pro'
    const { saved, ...plain } = answers
    save(plain).catch(() => {})
  },
  async forget() {
    await remove()
    location.replace('/#run')
    if (location.pathname === '/') location.reload()
  },
}
export const logs = window.logs
