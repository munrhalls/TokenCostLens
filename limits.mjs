// When did each limit last reset? Only what the two tools wrote down themselves: Claude Code through its
// status line (claude-quota.mjs), Codex in its own logs. { '<tool>': { five: time, week: time } }
import { open, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { readClaudeQuota } from './claude-quota.mjs'
import { codexHome } from './local-files.mjs'

const LENGTH = { five: 5*36e5, week: 7*864e5 }, TAIL = 512*1024

// A reset that has passed is the start of the window that runs now. An older reading says nothing about now.
export function startOf(name,reset,now) {
  const from = reset > now ? reset-LENGTH[name] : reset
  return from <= now && now-from < LENGTH[name] ? from : undefined
}

async function tail(file) {
  const handle = await open(file)
  try {
    const { size } = await handle.stat(), length = Math.min(size,TAIL)
    return (await handle.read(Buffer.alloc(length),0,length,size-length)).buffer.toString('utf8')
  } finally { await handle.close() }
}

async function codexResets() {
  const root = join(codexHome(),'sessions'), logs = (await readdir(root,{ recursive: true })).filter(f => f.endsWith('.jsonl')).map(f => join(root,f))
  const files = await Promise.all(logs.map(async file => ({ file, time: (await stat(file).catch(() => {}))?.mtimeMs ?? 0 })))
  const latest = {}
  for (const { file } of files.sort((a,b) => b.time-a.time).slice(0,8)) for (const line of (await tail(file).catch(() => '')).split('\n')) {
    if (!line.includes('"rate_limits"')) continue
    let r
    try { r = JSON.parse(line) } catch { continue }
    const limits = r.payload?.rate_limits, time = Date.parse(r.timestamp)
    if (!limits || (limits.limit_id ?? 'codex') !== 'codex') continue
    for (const w of [limits.primary,limits.secondary]) {
      const name = { 300: 'five', 10080: 'week' }[w?.window_minutes]
      if (name && w.resets_at > 0 && !(latest[name]?.time > time)) latest[name] = { time, reset: w.resets_at*1000 }
    }
  }
  return latest
}

export async function readLimits(now = Date.now()) {
  const claude = {}
  for (const r of await readClaudeQuota().catch(() => [])) {
    if (r.primary) claude.five = r.primary
    if (r.secondary) claude.week = r.secondary
  }
  const result = {}
  for (const [tool,found] of [['Claude Code',claude],['Codex',await codexResets().catch(() => ({}))]]) for (const name of ['five','week']) {
    const from = found[name] && startOf(name,found[name].reset,now)
    if (from) (result[tool] ??= {})[name] = from
  }
  return result
}
