// Runs before the page is drawn, so nothing changes under the reader's eyes.
// In the app the page takes the look and the menu of the Costs page.
const inApp = location.pathname.startsWith('/page/')
if (inApp) document.documentElement.classList.add('app')
// Placed in the page, not shown as an image, so that it uses the page's font.
const drawing = fetch('local.svg').then(r => r.text())
addEventListener('DOMContentLoaded', () => {
  if (inApp) {
    const [how] = document.querySelectorAll('#menu a'),
      costs = document.createElement('a')
    costs.textContent = 'Costs'
    const simple = document.createElement('a')
    simple.textContent = 'Compare'
    simple.href = '/simple' + location.hash
    how.before(costs, simple)
    // The tool chosen on the page before stays chosen. Without one, the Costs page takes the newest.
    how.href = 'how.html' + location.hash
    costs.href = document.getElementById('home').href = '/costs' + location.hash
  }
  drawing.then(t => document.getElementById('drawing').append(new DOMParser().parseFromString(t, 'image/svg+xml').documentElement))
})
