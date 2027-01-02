// Runs before the page is drawn, so nothing changes under the reader's eyes.
// In the app the page takes the look and the menu of the Costs page. On the website it needs no script except for the switch.
const inApp = location.pathname.startsWith('/page/'),
  root = document.documentElement
const tool = () => (['#codex', '#codex-quota'].includes(location.hash) ? 'codex' : 'claude')
if (inApp) root.classList.add('app')
root.dataset.tool = tool()

function mark() {
  root.dataset.tool = tool()
  for (const a of document.querySelectorAll('.switch a'))
    a.dataset.tool === tool() ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')
  if (inApp) for (const a of document.querySelectorAll('#home, #costs, .go')) a.href = '/costs#' + tool()
  if (inApp) document.getElementById('simple').href = '/simple#' + tool()
  if (inApp) document.getElementById('about').href = 'about.html#' + tool()
}
addEventListener('DOMContentLoaded', () => {
  if (inApp) {
    const [how, about] = document.querySelectorAll('#menu a'),
      costs = document.createElement('a')
    costs.id = 'costs'
    costs.textContent = 'Costs'
    const simple = document.createElement('a')
    simple.id = 'simple'
    simple.textContent = 'Compare'
    how.before(costs, simple)
    about.id = 'about'
    for (const a of document.querySelectorAll('.go')) a.textContent = 'Open your costs'
  }
  mark()
})
addEventListener('hashchange', mark)
