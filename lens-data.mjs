// The server side of the screens: every prompt in one compact answer, and one recorded log line on request.
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { readLimits } from './limits.mjs'
import { readPrompts } from './prompts.mjs'

export const lensShell = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TokenCostLens</title>
<meta name="description" content="See what your Claude Code and Codex CLI work cost: by prompt and AI call. Runs only on your computer.">
<link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/lens.css"><link rel="stylesheet" href="/lens-repeated.css"><script type="module" src="/lens.mjs"></script></head><body>
<main><p role="status">Reading your logs…</p><noscript>This page needs JavaScript. Turn it on and reload.</noscript></main></body></html>`

// Repeated strings are sent once. lens.mjs unpacks this.
function pack(items) {
  // Two commands can share a first line. Each different full text keeps a number of its own.
  const strings = [], at = new Map(), files = new Set(), args = new Map()
  const a = text => args.get(text) ?? (args.set(text,args.size),args.size-1)
  const s = value => {
    if (value === undefined) return -1
    if (!at.has(value)) at.set(value,strings.push(value)-1)
    return at.get(value)
  }
  const spans = list => list.map(x => [x.from,x.to])
  const packed = items.map(i => [i.key,s(i.provider),s(i.session),s(i.project),i.kind === 'prompt' ? 1 : 0,s(i.kind === 'prompt' ? i.prompt : short(i.prompt)),i.start,s(i.model),
    i.calls.map(c => (files.add(c.file), [c.time,s(c.model),s(c.effort),c.parts ?? 0,s(c.file),c.line,
      c.tools.map(t => [t.id,s(t.name),s(short(t.argument)),t.start,t.end ?? 0,t.line,a(t.argument)])])),
    spans(i.runs),spans(i.estimate)])
  return { files, data: { strings, items: packed } }
}
// The whole text of a long command is in its log line.
const short = text => { const all = String(text ?? '').trim(), line = all.split('\n')[0].slice(0,200); return line === all ? line : line+' …' }

let last, pending
export function usage(fresh) {
  if (last && !fresh && Date.now()-last.data.now < 60000) return last
  return pending ??= Promise.all([readPrompts(),readLimits()]).then(([items,limits]) => {
    const { files, data } = pack(items)
    return last = { files, data: { now: Date.now(), limits, ...data } }
  }).finally(() => { pending = undefined })
}

const LIMIT = 200000
// Only files the scan has read. `output` asks for the line that holds the result of that command.
export async function logEntry(query) {
  const file = query.get('file'), line = Number(query.get('line')), output = query.get('output')
  if (!(await usage()).files.has(file) || !Number.isInteger(line) || line < 1) return
  let number = 0
  const input = createReadStream(file)
  try {
    for await (const text of createInterface({ input, crlfDelay: Infinity })) {
      if (++number < line) continue
      if (output && !(text.includes(output) && /"tool_result"|_call_output"/.test(text))) continue
      return { file, line: number, text: text.slice(0,LIMIT), cut: text.length > LIMIT }
    }
  } finally { input.destroy() }
}
