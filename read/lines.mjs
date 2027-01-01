// What the readers of both tools share: the lines of a trace, and the text, times and counts in them. No file access here.

const CUT = ' … (cut here, the raw line holds the full text)'
export const cut = (s, n = 4000) => (s.length <= n ? s : s.slice(0, n) + CUT)
export const isCut = s => s.endsWith(CUT)
export const blocks = c => (Array.isArray(c) ? c.filter(b => b && typeof b === 'object') : [])
export function textOf(content) {
  if (typeof content === 'string') return content
  const all = blocks(content),
    text = all
      .filter(b => b.type === 'text' || b.type === 'input_text')
      .map(b => String(b.text ?? ''))
      .join(' ')
      .trim()
  return text || (all.some(b => /image/.test(b.type)) ? '[An image without text]' : '')
}
// What was typed, without the tags Claude Code puts around it.
export function typed(s) {
  const command = s.match(/<command-name>(.*?)<\/command-name>/s)
  if (command) s = (command[1] + ' ' + (s.match(/<command-args>(.*?)<\/command-args>/s)?.[1] ?? '')).trim()
  return s.replace(/<\/?pasted_content[^>]*>/g, '').trim()
}
// Where the text of a prompt stands in an entry of each tool.
export const claudePrompt = message => typed(textOf(message.content))
export const codexPrompt = payload => textOf(payload.item?.content ?? payload.content).trim()
// The whole prompt on one line of a trace of either tool, for the prompts that `cut` made shorter.
export function wholePrompt(raw) {
  const { message, payload } = JSON.parse(raw)
  return message ? claudePrompt(message) : codexPrompt(payload)
}
export const sizeOf = c => (typeof c === 'string' ? c.length : blocks(c).reduce((n, b) => n + String(b.text ?? '').length, 0))
export const oneLine = s => s.replace(/\s+/g, ' ').slice(0, 110)
export const timeOf = d => Date.parse(d.timestamp) || null
export function count(v) {
  if (!Number.isSafeInteger(v) || v < 0) throw Error('The token counts on this line can’t be read')
  return v
}
// The three biggest tool results and every other event recorded between two calls.
export function between(list) {
  return {
    events: list.filter(b => b.size == null),
    results: list
      .filter(b => b.size != null)
      .sort((a, b) => b.size - a.size)
      .slice(0, 3),
  }
}

// Gives every line to `read`. A line that can't be read is listed with its reason and changes nothing else.
export function eachLine(text, damaged, read) {
  for (let from = 0, line = 1; from < text.length; line++) {
    let end = text.indexOf('\n', from)
    if (end < 0) end = text.length
    const raw = text.slice(from, end)
    from = end + 1
    if (!raw.trim()) continue
    let d
    try {
      d = JSON.parse(raw)
    } catch {
      damaged.push({ line, reason: 'This line is cut off or broken' })
      continue
    }
    if (!d || typeof d !== 'object' || Array.isArray(d)) {
      damaged.push({ line, reason: 'This line is not a trace entry' })
      continue
    }
    try {
      read(d, line)
    } catch (e) {
      damaged.push({ line, reason: e instanceof TypeError ? 'This line has an unknown form' : e.message })
    }
  }
}
