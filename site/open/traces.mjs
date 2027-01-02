// The website's version of page/traces.mjs: the same answers, from the folder the user opened in this tab or from what was saved of it.
import { moment } from '/open/store.mjs'
import { el } from '/page/overview/elements/dom.mjs'

export { newestTool } from '/page/newest.mjs'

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

const bar = el('div', 'savedbar')
const press = (words, act) => {
  const b = el('button', '', words)
  b.type = 'button'
  b.onclick = act
  return b
}
async function say({ at, folders, saved }) {
  const tool = ['claude', 'codex'].filter(t => folders[t].length).sort((a, b) => at[a] - at[b])[0],
    kept = (await saved) !== false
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
  const answers = await logs.readAll(progress)
  if (!answers) {
    top.location.replace('/#run')
    return new Promise(() => {})
  }
  say(answers)
  return answers
}
export const lineOf = logs.lineOf
