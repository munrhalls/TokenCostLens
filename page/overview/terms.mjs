// What the words on the Costs page mean: the levels and the kinds of cost.
import { APP } from './check.mjs'
import { many, n } from './dom.mjs'

// What the words of a section mean, behind one button beside its title. It opens in place, so it never covers anything.
export const LEVEL = {
  projects: tool => ['Project', `A folder you worked in with ${APP[tool]}. Its cost is all the conversations started there.`],
  conversations: tool => ['Conversation', `One session with ${APP[tool]}, from its first prompt to its last.`],
  prompts: () => ['Prompt', 'One message that starts work: yours, another agent’s or an automatic one.'],
  calls: () => ['Call', 'One request to the model. One prompt can take many, for example one after each file it reads.'],
}
const GROWS = {
  write: 'Big when much is new at once: long files or results, or the first call after the conversation was compacted.',
  read: 'Grows with the length of the conversation.',
  exp1h: 'The longer the conversation, the more it costs.', exp5m: 'The longer the conversation, the more it costs.',
  input: 'Big when much of the conversation is not in the cache.', resent: 'The longer the conversation, the more it costs.', output: 'Big when it writes or thinks a lot.',
}
export const terms = tool => (tool === 'codex' ? ['read', 'resent', 'input', 'output', 'write'] : ['write', 'read', 'exp1h', 'exp5m', 'input', 'output'])
  .map(k => [k === 'input' && tool === 'claude' ? 'Input, search' : SORT[k][0], `${SORT[k][1]}${k === 'input' && tool === 'claude' ? ', and web searches' : ''}. ${GROWS[k]}`])
// Counted, not guessed: which part was the biggest in each call spike.
export const causes = calls => 'The biggest part of its cost anatomy.' + (calls.spikes.length ? ` In your ${many(calls.spikes.length, 'call spike')}: ` + [...calls.sorts].sort((a, b) => b[1] - a[1]).map(([k, count]) => `${SORT[k][0].toLowerCase()} in ${n(count)}`).join(', ') + '.' : '')

// What each kind of spike is, in plain words. Cache words follow the price pages; the re-write is the part the cache already held.
export const SORT = {
  exp1h: ['1h cache re-write', 'Already in the cache, written again after more than an hour without a call'],
  exp5m: ['5min cache re-write', 'Already in the cache, written again after more than 5 minutes without a call'],
  output: ['Output', 'What the model produced, its thinking included'],
  write: ['Cache write', 'New text saved to the cache, so later calls can read it'],
  read: ['Cache read', 'The conversation so far, read again from the cache'],
  input: ['Input', 'Text sent without the cache, at the full input price'],
  resent: ['Input re-sent', 'Sent before, and sent again at the full input price after more than 30 minutes without a call'],
  you: ['Your prompts', 'Typed by you'], agent: ['Agents', 'Written by another agent or session'], tool: ['Automatic messages', 'For example a background command that finished'], none: ['No readable prompt', 'The trace doesn’t hold its text'],
}
