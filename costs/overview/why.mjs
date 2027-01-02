// Why a call cost what it did, in one sentence: its biggest cause, as far as the trace shows it. No page access.
import { pause, PARTS } from './spikes-data.mjs'
import { n, TOOLS } from '../words.mjs'

const TEMP = /[\\/](tool-results|tasks)[\\/][^\\/]+$/
const nameOf = use =>
  use.skill
    ? `the skill “${use.short}”`
    : !use.file
      ? `the output of “${use.short}”`
      : use.made
        ? `the saved output of “${use.made}”`
        : TEMP.test(use.whole)
          ? 'the saved output of an earlier command'
          : use.short

// Gives { text, cost }, and `result` when the cause is something it read: then `cost` is an estimate.
export function whyOf(at, tool) {
  const { who } = TOOLS[tool],
    { raw } = at,
    { tokens: t, before } = raw,
    part = Object.fromEntries(PARTS.map((k, i) => [k, at.kinds[i]])),
    again = part.exp1h + part.exp5m + part.resent,
    fresh = part.write + part.input,
    count = t.cacheWrite5m + t.cacheWrite1h + t.input,
    most = Math.max(again, fresh, part.output, part.read)
  const copy = `${who}’s stored copy of the conversation`,
    stored = tool === 'codex' ? 'sent again at the full price' : 'saved again'
  if (!most) return { text: 'It cost nothing: the trace counts no tokens for it', cost: 0 }
  if (most === again)
    return {
      text: `${pause((raw.time - before.time) / 1000)} without a call: ${copy} had expired, so it was ${stored}`,
      cost: again,
    }
  if (most === part.output) {
    const files = at.did.match(/^Wrote (.+)/)?.[1]
    return { text: `${who} wrote ${files ? files + ': ' : ''}${n(t.output)} tokens, its thinking included`, cost: part.output }
  }
  if (most === part.read) return { text: `The conversation is long: ${n(t.cacheRead)} tokens of it were read again`, cost: part.read }
  const r = raw.biggestResult
  if (r?.use && r.low >= r.tokens / 2 && (r.cost * r.added) / r.tokens >= fresh / 2) {
    // One of them is most of it, or else all of them together are the reason.
    if (r.images.count > 1 && r.images.tokens >= r.added / 2)
      return {
        text: `${who} looked at ${n(r.images.count)} images at once`,
        cost: (r.cost * r.images.tokens) / r.tokens,
        result: r,
        biggest: nameOf(r.use),
      }
    if (r.cost >= fresh / 2) return { text: `${who} read ${nameOf(r.use)}`, cost: r.cost, result: r }
    return { text: `${who} read ${n(r.count)} results at once`, cost: (r.cost * r.added) / r.tokens, result: r, biggest: nameOf(r.use) }
  }
  if (raw.events?.some(e => /compacted/.test(e.text)))
    return { text: 'The conversation was compacted just before, so its shorter version was sent as new text', cost: fresh }
  if (!before)
    return {
      text: `The first call of ${raw.by === 'agent' ? 'a subagent' : 'the conversation'}: its instructions, tools and prompt were all new`,
      cost: fresh,
    }
  // What it wrote in the call before is saved only now.
  if (before.output >= count / 2)
    return {
      text: `${who}’s own long answer just before, ${n(before.output)} tokens, was ${tool === 'codex' ? 'sent back as input' : 'saved for the calls after it'}`,
      cost: (fresh * Math.min(count, before.output)) / count,
    }
  const lost = before.cached - t.cacheRead
  if (lost >= count / 2) {
    if (before.model !== raw.model)
      return {
        text: `The model changed from ${before.model} to ${raw.model}. Each model keeps its own stored copy, so the conversation was ${stored}`,
        cost: fresh,
      }
    return { text: `Much of ${copy} was gone, so it was ${stored}. The trace doesn’t say why`, cost: fresh }
  }
  if (raw.resultCount)
    return {
      text: `${who} read ${raw.resultCount === 1 ? 'one result' : `${n(raw.resultCount)} results at once`}, and ${n(count)} tokens of new text were added`,
      cost: fresh,
    }
  return { text: `${n(count)} tokens of new text were added. The trace doesn’t show what most of it was`, cost: fresh }
}
