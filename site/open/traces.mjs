// The website's version of page/traces.mjs: the same answers, from the folder the user opened in this tab or from what was saved of it.
import { moment } from '/open/store.mjs'
import { el } from '/page/overview/elements/dom.mjs'

export { newestTool } from '/page/newest.mjs'

export const UNREAD = {
  act: ': press Update',
  what: 'They changed while the browser read them. Press Update to read them again',
  meaning:
    'The browser stops reading a log when it changes, as it does while a conversation is running. Nothing in it is in the total until you press Update.',
}

// Over another page of the site the logs are held by that page. Alone, as after a reload, this page holds them.
if (parent === window) {
  await import('/open/reader.mjs')
  await import('/open/pages.mjs')
}
const logs = parent.logs

export const website = {
  again: () => location.reload(),
  async add(tool) {
    if (await logs.add(tool)) website.again()
  },
  pro: logs.pro,
}

let latest = null
const bar = el('div', 'savedbar')
const press = (words, act) => {
  const b = el('button', '', words)
  b.type = 'button'
  b.onclick = act
  return b
}
async function say(answers) {
  const { at, folders, saved } = answers
  const tool = ['claude', 'codex'].filter(t => folders[t].length).sort((a, b) => at[a] - at[b])[0],
    kept = (await saved) !== false
  if (answers !== latest) return
  bar.replaceChildren(
    el(
      'span',
      '',
      `Logs read ${moment(at[tool])}. ` +
        (kept ? 'The results, prompts included, are saved only in this browser.' : 'This browser could not save them.'),
    ),
    press('Update', () => website.add()),
    ...(kept ? [press('Delete saved logs', logs.forget)] : []),
  )
  document.querySelector('#app').before(bar)
}

export async function readAll(progress) {
  // Until the new results are saved too, nothing may say that they are: not this line, nor a late answer about the ones before.
  latest = null
  bar.remove()
  const answers = await logs.readAll(progress)
  if (!answers) {
    top.location.replace('/#run')
    return new Promise(() => {})
  }
  latest = answers
  say(answers)
  return answers
}
export const lineOf = logs.lineOf
