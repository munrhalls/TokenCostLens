// Runs before the page is drawn, so nothing changes under the reader's eyes.
// In the app the page takes the look and the menu of the Costs page.
const inApp = location.pathname.startsWith('/page/')
if (inApp) document.documentElement.classList.add('app')
// Placed in the page, not shown as an image, so that it uses the page's font.
const drawing = fetch('local.svg').then(r => r.text())
addEventListener('DOMContentLoaded', () => {
  if (inApp) {
    const [how] = document.querySelectorAll('#menu a'), costs = document.createElement('a')
    costs.textContent = 'Costs'
    how.before(costs)
    how.href = '/#/how'
    costs.href = document.getElementById('home').href = '/costs'
  }
  drawing.then(t => document.getElementById('drawing').append(new DOMParser().parseFromString(t, 'image/svg+xml').documentElement))
})
