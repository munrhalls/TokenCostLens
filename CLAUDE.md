# TokenCostLens

## Publishing to npm
1. Run `npm run check-logs`: it notices when Claude Code or Codex writes its logs in a new way. In the pull request, raise the version: `npm version patch --no-git-tag-version` (or `minor`).
2. Merge it. `.github/workflows/publish.yml` tests on Linux and Windows, publishes to npm and posts the GitHub release.
3. Check: `npm view tokencostlens version`, and `gh run list -w publish -L 1`.

No npm login, token or phone approval is needed, so never run `npm publish` by hand.
If the run failed on a test that passes elsewhere: `gh run rerun <id> --failed`.
The site is separate: `npx wrangler deploy` after a change to `site/`, `llms.txt`, `docs/screenshot.png` or `page/`, `costs/`, `read/` and `prices.json`: the website runs the app too (`build-site.mjs`). See it here: `node build-site.mjs --serve 4173`.
Visits, copies and npm downloads: https://tokencostlens.com/stats (`stats/worker.mjs`; the password is the Cloudflare secret `STATS_PASSWORD`).
