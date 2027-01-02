// Counts a visit, an opened folder (only that it happened), a copied command and a page sent to the computer: no cookie, and nothing that tells who it was. See stats/worker.mjs.
const phone = matchMedia('(hover: none) and (pointer: coarse)').matches, noted = {}, page = location.pathname.slice(1) || 'home'
const from = (() => { try { return new URLSearchParams(location.search).get('utm_source') || new URL(document.referrer).hostname } catch { return '' } })()
export const count = event => {
  if (noted[event] || navigator.webdriver) return
  try { if (localStorage.getItem('uncounted')) return } catch {}
  noted[event] = true
  navigator.sendBeacon('/e', [event, phone ? 'phone' : 'computer', from.replace(/\s/g, '-'), page].join(' '))
}
// Coming back from another page here, or reloading, is the same visit.
if (from !== location.hostname && performance.getEntriesByType('navigation')[0]?.type === 'navigate') count('visit')
document.querySelector('.cta button').addEventListener('click', () => count('copy'))
document.addEventListener('copy', () => { if (/npx.*tokencostlens/.test(getSelection())) count('copy') })
