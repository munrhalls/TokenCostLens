// The numbers of every screen. Pure functions of what readPrompts() returns; they also run in the browser.
const length = spans => spans.reduce((a,s) => a+s.to-s.from,0)
const clip = (spans,from,to) => spans.flatMap(s => s.to > from && s.from < to ? [{ from: Math.max(s.from,from), to: Math.min(s.to,to) }] : [])
const kept = i => i.calls.length || i.runs.length || i.estimate.length

export function cut(items,{ from = -Infinity, to = Infinity, provider, kind } = {}) {
  return items.filter(i => (!provider || i.provider === provider) && (!kind || i.kind === kind))
    .map(i => ({ ...i, calls: i.calls.filter(c => c.time >= from && c.time < to), runs: clip(i.runs,from,to), estimate: clip(i.estimate,from,to) }))
    .filter(kept)
}

export function total(items) {
  const result = { dollars: 0, parts: [0,0,0,0], calls: 0, prompts: 0, recorded: 0, combined: 0, unpriced: 0 }
  for (const item of items) {
    if (item.kind === 'prompt') result.prompts++
    for (const call of item.calls) {
      result.calls++
      if (!call.parts) { result.unpriced++; continue }
      result.dollars += call.dollars
      call.parts.forEach((n,i) => { result.parts[i] += n })
    }
    const recorded = length(item.runs)
    result.recorded += recorded
    result.combined += recorded+length(item.estimate)
  }
  return result
}

// One total for each [edges[n], edges[n+1]). A prompt counts in every bucket where it did something.
export function buckets(items,edges) {
  const slots = edges.slice(1).map(() => new Map())
  // The last edge at or before a time.
  const find = time => { let a = 0, b = edges.length; while (a < b) { const m = (a+b)>>1; if (edges[m] <= time) a = m+1; else b = m } return a-1 }
  const slot = (n,item) => {
    if (!slots[n].has(item)) slots[n].set(item,{ ...item, calls: [], runs: [], estimate: [] })
    return slots[n].get(item)
  }
  for (const item of items) {
    for (const call of item.calls) { const n = find(call.time); if (n >= 0 && n < slots.length) slot(n,item).calls.push(call) }
    for (const field of ['runs','estimate']) for (const span of item[field]) {
      for (let n = Math.max(0,find(span.from)); n < slots.length && edges[n] < span.to; n++) slot(n,item)[field].push(...clip([span],edges[n],edges[n+1]))
    }
  }
  return slots.map(s => total([...s.values()]))
}

// Local time, from the start of the unit that holds `from` to the first edge at or after `to`.
export function edges(from,to,unit) {
  const d = new Date(from)
  if (unit === '10min') d.setMinutes(d.getMinutes()-d.getMinutes()%10,0,0)
  else if (unit === 'hour') d.setMinutes(0,0,0)
  else d.setHours(0,0,0,0)
  if (unit === 'week') d.setDate(d.getDate()-(d.getDay()+6)%7)
  if (unit === 'month') d.setDate(1)
  const next = time => {
    // Clocks change by whole hours, so fixed steps stay on the hour.
    if (unit === '10min' || unit === 'hour') return time+(unit === 'hour' ? 36e5 : 6e5)
    const t = new Date(time)
    return +new Date(t.getFullYear(),t.getMonth()+(unit === 'month' ? 1 : 0),t.getDate()+(unit === 'day' ? 1 : unit === 'week' ? 7 : 0))
  }
  const result = [+d]
  while (result.at(-1) < to) result.push(next(result.at(-1)))
  return result
}

// Highest first, ties newest first. By dollars, items without any price come last.
export function rank(items,by = 'dollars') {
  const rows = items.map(item => {
    const t = total([item])
    return { item, value: t[by], last: by === 'dollars' && t.calls > 0 && t.calls === t.unpriced }
  })
  return rows.sort((a,b) => a.last-b.last || b.value-a.value || b.item.start-a.item.start).map(r => r.item)
}

// Inside the recorded runs of one prompt: time with a command running, and the rest, which is the AI.
export function split(item) {
  const tools = item.calls.flatMap(c => c.tools)
  let command = 0
  for (const run of item.runs) {
    const inside = clip(tools.filter(t => t.end !== undefined).map(t => ({ from: t.start, to: t.end })),run.from,run.to).sort((a,b) => a.from-b.from)
    let done = run.from
    for (const s of inside) {
      command += Math.max(0,s.to-Math.max(s.from,done))
      done = Math.max(done,s.to)
    }
  }
  const steps = item.calls.flatMap(call => [{ type: 'ai', time: call.time, call }, ...call.tools.map(tool => ({ type: 'command', time: tool.start, tool }))])
  return { ai: length(item.runs)-command, command, steps: steps.sort((a,b) => a.time-b.time) }
}
