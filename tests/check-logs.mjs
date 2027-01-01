// npm run check-logs: compares the app with what Claude Code itself added up, on the logs of this computer.
// The other tests use invented logs, so they can't notice that Claude Code writes its logs in a new way. This does.
// It prints counts only, no names or text, and sends nothing. Not part of npm test: GitHub's machines have no logs.
import fs from 'node:fs'
import { price } from '../costs/costs.mjs'
import { readTraces } from '../read/traces.mjs'

const records = []
readTraces(line => { const r = JSON.parse(line); if (r.tool === 'claude') records.push(r) }, () => {
  const seen = new Set(), sessions = new Map(), n = { compared: 0, equal: 0, prices: 0, otherPrice: 0, unread: 0, tooMuch: 0 }
  for (const r of records.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity))) {
    const s = sessions.get(r.session) ?? sessions.set(r.session, { calls: [], copied: false }).get(r.session)
    for (const c of r.calls) { if (c.key && seen.has(c.key)) s.copied = true; seen.add(c.key); s.calls.push(c) }
    if (r.own) Object.assign(s, { file: r.file, line: r.own.line, end: r.end })
  }
  for (const s of sessions.values()) {
    if (!s.file || s.copied) continue // the total of a continued conversation can include the earlier one
    const own = JSON.parse(fs.readFileSync(s.file, 'utf8').split('\n')[s.line - 1]).modelUsage
    if (!own) continue
    n.compared++
    let equal = true, tooMuch = s.calls.some(c => !own[c.model])
    for (const [model, u] of Object.entries(own)) {
      const total = { cacheRead: u.cacheReadInputTokens, cacheWrite5m: u.cacheCreationEphemeral5mInputTokens, cacheWrite1h: u.cacheCreationEphemeral1hInputTokens, input: u.inputTokens, output: u.outputTokens }
      const calls = s.calls.filter(c => c.model === model), kinds = Object.keys(total), read = k => calls.reduce((t, c) => t + c.tokens[k], 0)
      if (kinds.some(k => read(k) !== total[k])) equal = false
      if (kinds.some(k => read(k) > total[k])) tooMuch = true
      // Haiku also makes calls in the background that are in no log. Any other model must have calls here.
      if (!calls.length && !model.includes('haiku')) n.unread++
      // One long Haiku 5.5 prompt has another price, which a sum of many calls can't show.
      if (model.includes('haiku-5-5') && kinds.reduce((t, k) => t + total[k], 0) > 100000) continue
      n.prices++
      const { cost } = price({ model, tokens: total, searches: u.webSearchRequests, time: s.end })
      if (cost == null || Math.abs(cost - u.costUSD) > 1e-6) n.otherPrice++
    }
    if (equal) n.equal++
    if (tooMuch) n.tooMuch++
  }
  console.log(`${n.compared} Claude Code conversations with a total of their own`)
  console.log(`${n.equal} have exactly the same tokens in the app; in nearly all others Claude Code counted more than its log holds`)
  console.log(`${n.prices - n.otherPrice} of ${n.prices} amounts per model are the same with the app's prices`)
  console.log(`${n.unread} models with a cost but no call in the app, ${n.tooMuch} conversations with more tokens in the app than in the total`)
  // A few can go wrong for a reason in the log itself, such as a total that was written too early. A new way of writing breaks many.
  const wrong = [n.otherPrice, n.unread, n.tooMuch].some(v => v > n.compared / 100) || n.equal < n.compared / 4
  if (n.compared < 20) console.log('Too few to say anything.')
  else console.log(wrong ? 'NOT RIGHT: Claude Code may write its logs in a new way, or have new prices.' : 'The app reads these logs right.')
  process.exitCode = wrong && n.compared >= 20 ? 1 : 0
})
