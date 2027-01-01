// Starts the real app on invented traces and opens it in Chrome. Shared by the tests that look at a page.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

// `fill` writes the traces into a temporary folder: claude/projects/… and codex/sessions/…. `env`: more settings for the app. Returns the app's address, ending in /.
export async function startApp(t, fill, env) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'invented-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 }))
  fill(home)
  const app = spawn(process.execPath, ['start.mjs', '--no-open'], { cwd: fileURLToPath(new URL('../..', import.meta.url)), env: { ...process.env, CLAUDE_CONFIG_DIR: path.join(home, 'claude'), CODEX_HOME: path.join(home, 'codex'), ...env } })
  t.after(() => app.kill())
  let out = ''
  return new Promise((resolve, reject) => {
    app.stdout.on('data', d => { const m = (out += d).match(/^TokenCostLens: (http:\/\/127\.0\.0\.1:\d+\/)costs$/m); if (m) resolve(m[1]) })
    app.on('exit', () => reject(Error('the app stopped')))
  })
}

// Without Chrome the test is left out and this returns nothing, except on GitHub's machines (CI): there it fails.
export async function openChrome(t, options) {
  let browser
  try { browser = await chromium.launch({ channel: 'chrome' }) } catch (e) {
    if (process.env.CI) throw e
    return t.skip('Chrome does not start on this computer.')
  }
  t.after(() => browser.close())
  // Without the animations a click has done its work when it returns, so a test never reads the page halfway.
  return browser.newPage({ reducedMotion: 'reduce', ...options })
}
