// The kinds of cost: their names, and the rule that splits one call's dollars between them.
export const KINDS = {
  read: 'Cache read',
  write: 'Cache write',
  exp5m: '5min cache re-write',
  exp1h: '1h cache re-write',
  input: 'Input',
  resent: 'Input re-sent',
  output: 'Output',
  search: 'Web searches',
}
// Web searches have no row of their own: they stand with the input. Only Claude Code's traces count them.
export const kindName = (kind, tool) => (kind === 'input' && tool === 'claude' ? 'Input, search' : KINDS[kind])
export const partsOf = kind => (kind === 'input' ? ['input', 'search'] : [kind])

// One call's dollars by kind. A write is a re-write as far as it stores again what the call before had in the cache,
// when the time between the two is longer than that cache lives. Codex traces name no lifetime: 30 minutes is OpenAI's default
// (https://developers.openai.com/api/docs/guides/prompt-caching). There, input is re-sent as far as the call before had sent it
// and this one didn't read it from the cache. After a compaction or with another model it is not the same text or cache.
export function kinds(c, tool) {
  const [read, w5, w1, input, output, search] = c.dollars,
    written = c.tokens.cacheWrite5m + c.tokens.cacheWrite1h,
    b = c.before
  const d = { read, write: w5 + w1, exp5m: 0, exp1h: 0, input, resent: 0, output, search }
  if (tool === 'claude' && b && written && c.time && b.time && (c.time - b.time) / 1000 > b.life) {
    const again = (d.write * Math.max(0, Math.min(written, b.cached - c.tokens.cacheRead))) / written
    d[b.life === 3600 ? 'exp1h' : 'exp5m'] = again
    d.write -= again
  }
  if (
    tool === 'codex' &&
    b &&
    b.model === c.model &&
    c.tokens.input &&
    c.time &&
    b.time &&
    c.time - b.time > 1800000 &&
    !c.events?.some(e => /compacted/.test(e.text))
  ) {
    d.resent = (input * Math.max(0, Math.min(c.tokens.input, b.cached + b.input - c.tokens.cacheRead))) / c.tokens.input
    d.input -= d.resent
  }
  return d
}
