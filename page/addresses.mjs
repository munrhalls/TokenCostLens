// The files the page is made of, each at its address. The app (server.mjs) and the website (build-site.mjs) both read this,
// so a file left out is missing on both. Neither serves this file.
export const ADDRESSES = {
  // The code of the page, each file under its own path.
  ...Object.fromEntries(
    [
      ['costs', 'costs', 'groups', 'kinds', 'words'],
      ['costs/units', 'amounts', 'quota', 'windows'],
      ['costs/overview', 'data', 'spikes-data', 'why'],
      ['costs/trends', 'trends-data'],
      ['page/trends', 'trends'],
      ['read', 'lines'],
      ['page', 'newest', 'traces'],
      ['page/overview', 'kept', 'overview'],
      ['page/overview/sections/totals', 'charts', 'gaps', 'list'],
      ['page/overview/sections/spikes', 'spike-facts', 'spikes'],
      ['page/overview/sections/time', 'limits', 'time'],
      ['page/overview/sections/quota', 'explainer', 'quota'],
      ['page/overview/call', 'check', 'explain', 'result', 'talk'],
      ['page/overview/elements', 'columns', 'dialog', 'dom', 'smooth', 'terms'],
    ]
      .flatMap(([folder, ...names]) => names.map(name => `${folder}/${name}.mjs`))
      .map(f => ['/' + f, f]),
  ),
  // Pages, styles and pictures: an address stays when its file moves. The styles find the font and pictures by address.
  '/page/page.css': 'page/overview/style/page.css',
  '/page/logo.svg': 'page/look/images/logo.svg',
  '/page/icon.svg': 'page/look/images/icon.svg',
  '/page/local.svg': 'page/look/images/local.svg',
  '/page/jost.woff2': 'page/look/font/jost.woff2',
  // The Costs page, the first thing the app opens. '/' leads to it.
  '/costs': 'page/overview/index.html',
  '/page/overview/overview.css': 'page/overview/style/overview.css',
  '/page/overview/time.css': 'page/overview/sections/time/time.css',
  '/page/overview/clock.svg': 'page/overview/sections/time/clock.svg',
  '/page/overview/grip.svg': 'page/overview/sections/time/grip.svg',
  '/page/overview/clean.css': 'page/overview/style/clean.css',
  '/page/overview/spikes.css': 'page/overview/sections/spikes/spikes.css',
  '/page/jost-bold.woff2': 'page/look/font/jost-bold.woff2',
  // Compare: this day, week and month next to the ones before.
  '/simple': 'page/trends/index.html',
  '/page/trends/trends.css': 'page/trends/trends.css',
  // How it works, also on the website.
  '/page/how.html': 'page/guides/how/how.html',
  '/page/how.css': 'page/guides/how/how.css',
  '/page/how.js': 'page/guides/how/how.js',
  '/page/check-claude.png': 'page/look/images/check-claude.png',
  '/page/check-codex.png': 'page/look/images/check-codex.png',
  // About, also on the website.
  '/page/about.html': 'page/guides/about/about.html',
  '/page/about.css': 'page/guides/about/about.css',
  '/page/about.js': 'page/guides/about/about.js',
}
