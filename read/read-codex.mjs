// Reads the text of one Codex CLI trace into the same simple record as read-claude.mjs. No file access here.
import { between, codexPrompt, count, cut, eachLine, isMixed, oneLine, sizeOf, timeOf, useOf } from './lines.mjs'

// One meter of Codex, known by its length: the 5-hour and the week meter can change places in the log.
function meter(r, minutes, time) {
  const m = r?.limit_id === 'codex' && [r.primary, r.secondary].find(m => m?.window_minutes === minutes)
  if (!m || !Number.isSafeInteger(m.resets_at) || !(Number.isFinite(m.used_percent) && m.used_percent >= 0 && m.used_percent <= 100))
    return null
  const reset = m.resets_at * 1000
  return time <= reset && reset - time <= (minutes + 1) * 60000
    ? { time, reset, used: m.used_percent, plan: typeof r.plan_type === 'string' ? r.plan_type : '' }
    : null
}

export function readCodex(text, file) {
  let week = null
  const readings = [],
    calls = new Map(),
    prompts = [],
    damaged = [],
    tools = new Map(),
    efforts = new Map()
  const promptTurns = [],
    firstPrompt = new Map()
  let before = [],
    unanswered = [],
    cwd = '',
    start = null,
    end = null,
    from = 'you',
    subagent = false,
    version = '',
    meta = false,
    known = false,
    tier = null,
    unread = 0,
    session = ''

  const uses = new Map()
  eachLine(text, damaged, (d, line) => {
    const p = d.payload && typeof d.payload === 'object' ? d.payload : {},
      time = timeOf(d)
    start ??= time
    end = Math.max(end, time) || null
    if (d.type === 'session_meta' && !meta) {
      meta = true
      if (typeof p.cwd === 'string') cwd = p.cwd
      version = String(p.cli_version ?? '')
      subagent = p.thread_source === 'subagent' || !!p.source?.subagent
      from =
        p.thread_source === 'guardian_review'
          ? 'tool'
          : subagent || p.originator === 'codex_exec' || (p.thread_source ?? 'user') !== 'user'
            ? 'agent'
            : 'you'
    }
    // The settings of a turn. A subagent has turns of its own, so its effort is not that of the turn that started it.
    if (d.type === 'turn_context' && typeof p.effort === 'string') efforts.set(p.turn_id, p.effort)
    // The service tier of the calls after this line. null: the standard one.
    if (p.type === 'thread_settings_applied') {
      const t = p.thread_settings?.service_tier
      tier = t && t !== 'default' ? t : null
    }
    // The answer is complete.
    if (p.type === 'task_complete') {
      const c = [...calls.values()].findLast(c => c.settings === p.turn_id)
      if (c) c.stop = 'end_turn'
    }
    if (d.type === 'compacted') before.push({ line, text: 'The conversation was compacted' })
    if (p.type === 'function_call' || p.type === 'custom_tool_call') {
      const input = p.arguments ?? p.input ?? ''
      uses.set(p.call_id, useOf(p.name ?? 'tool', input))
      tools.set(p.call_id, oneLine((p.name ?? 'tool') + ' ' + (typeof input === 'string' ? input : JSON.stringify(input))))
    }
    if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output')
      before.push({
        line,
        text: 'Tool result: ' + (tools.get(p.call_id) ?? 'tool'),
        size: sizeOf(p.output),
        mixed: isMixed(p.output),
        id: p.call_id,
        use: uses.get(p.call_id),
      })
    if (p.type === 'item_completed' && p.item.type === 'UserMessage') {
      const s = codexPrompt(p)
      if (s) {
        if (from === 'you' && p.turn_id) {
          promptTurns[prompts.length] = p.turn_id
          if (!firstPrompt.has(p.turn_id)) firstPrompt.set(p.turn_id, prompts.length)
        }
        prompts.push({ line, text: cut(s), from })
        // An answer to a question Codex asked is not a prompt.
        if (from === 'you' && !s.startsWith('<send_user_message_question_reply>')) unanswered.push(p.turn_id)
      }
    }
    // What a subagent is asked to do. Codex stores it encrypted: then there is a prompt, but no text.
    if (p.type === 'agent_message' && subagent && p.recipient !== '/root') {
      const hidden = !Array.isArray(p.content) || p.content.some(b => b?.type === 'encrypted_content')
      prompts.push({ line, text: hidden ? null : cut(codexPrompt(p)) || null, from: 'agent' })
    }
    // Account snapshots can repeat across threads. Keep every five-hour Codex meter, and the newest one of the week.
    if (d.type === 'event_msg' && p.type === 'token_count' && time) {
      const five = meter(p.rate_limits, 300, time),
        seven = meter(p.rate_limits, 10080, time)
      if (five) readings.push(five)
      if (seven && !(week?.time > time)) week = seven
    }
    // Every version writes a running count. A count with no usage line before it comes from a version this reader doesn't know.
    if (p.type === 'token_count' && p.info && !known) unread ||= line
    if (d.type === 'token_usage_record') {
      known = true
      session ||= String(p.session_id ?? '')
      const u = p.usage,
        cacheRead = count(u.cached_input_tokens ?? 0),
        cacheWrite5m = count(u.cache_write_input_tokens ?? 0)
      const tokens = {
        cacheRead,
        cacheWrite5m,
        cacheWrite1h: 0,
        input: count(count(u.input_tokens) - cacheRead - cacheWrite5m),
        output: count(u.output_tokens),
      }
      const key = p.response_id ?? null,
        now = {
          key,
          line,
          model: typeof p.model === 'string' ? p.model : '',
          tokens,
          settings: p.turn_id,
          turn: p.root_turn_id ?? p.turn_id,
        },
        old = calls.get(key)
      if (old) Object.assign(old, now)
      else {
        // `typed`: how many prompts of its turn this call is the first to answer. One turn can hold several, sent while Codex works.
        calls.set(key ?? line, {
          ...now,
          tier,
          time,
          prompt: prompts.length - 1,
          typed: unanswered.filter(t => t === p.turn_id).length,
          ...between(before),
        })
        before = []
        unanswered = unanswered.filter(t => t !== p.turn_id)
      }
    }
  })
  // After the last line, because Codex can write a turn's settings after its first call.
  for (const c of calls.values()) {
    c.effort = efforts.get(c.settings) ?? ''
    // Compaction can precede the new prompt. Never charge the previous turn
    // when the trace identifies a different turn and root.
    const prior = promptTurns[c.prompt]
    if (prior && c.settings && prior !== c.settings && prior !== c.turn)
      c.prompt = firstPrompt.get(c.settings) ?? firstPrompt.get(c.turn) ?? -1
  }
  if (unread)
    damaged.push({
      line: unread,
      reason: `Codex ${version || 'of an unknown version'} wrote token counts here in a form this app can’t read`,
    })
  return {
    tool: 'codex',
    ...(readings.length ? { readings } : {}),
    ...(week ? { week } : {}),
    file,
    session,
    title: '',
    cwd,
    start,
    end,
    calls: [...calls.values()],
    prompts,
    own: null,
    damaged,
  }
}
