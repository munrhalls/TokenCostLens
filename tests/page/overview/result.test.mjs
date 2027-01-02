// Opens what a call read, as a user does: its first lines in place, and all of it behind the link.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { resultText } from '../../../read/lines.mjs'
import { openChrome, startApp } from '../../tools/app.mjs'

const user = (content, more) => ({ type: 'user', timestamp: '2026-01-01T00:00:00Z', message: { role: 'user', content }, ...more })
const call = (id, usage, content = []) => ({ type: 'assistant', timestamp: '2026-01-01T00:00:01Z', requestId: id, message: { id, model: 'claude-opus-5-6', content, usage: { input_tokens: 0, output_tokens: 0, ...usage } } })
const read = (id, file) => ({ type: 'tool_use', id, name: 'Read', input: { file_path: '/work/garden/' + file } })
const beans = Array.from({ length: 9 }, (_, i) => `bean ${i} ` + 'x'.repeat(4000)).join('\n')
const both = user([{ type: 'tool_result', tool_use_id: '1', content: 'apples' }, { type: 'tool_result', tool_use_id: '2', content: [{ type: 'text', text: beans }] }])

test('The text of a result is its own, not that of the one beside it, and a skill has its own text.', () => {
  assert.equal(resultText(JSON.stringify(both), '2'), beans)
  const skill = 'Base directory for this skill: /skills/prune'
  assert.equal(resultText(JSON.stringify(user([{ type: 'text', text: skill }])), undefined), skill)
})

test('“See what it read” shows the first lines, and its link opens all of it.', async t => {
  const url = await startApp(t, home => {
    const folder = path.join(home, 'claude/projects/garden')
    fs.mkdirSync(folder, { recursive: true })
    const lines = [user('Plan the garden', { promptSource: 'typed' }), call('a', { cache_creation_input_tokens: 1000, output_tokens: 100 }, [read('1', 'apples.md'), read('2', 'beans.md')]), both, call('b', { cache_read_input_tokens: 1000, cache_creation_input_tokens: 20100 })]
    fs.writeFileSync(path.join(folder, 'one.jsonl'), lines.map(l => JSON.stringify(l)).join('\n'))
  })
  const page = await openChrome(t)
  if (!page) return
  await page.goto(url + 'costs#claude/calls/1')
  const why = page.locator('.why').first()
  await why.getByText('See what it read').click()
  await why.getByText('The first 6 of 9 lines.').waitFor()
  assert.match(await why.innerText(), /Claude read beans\.md\.[^]*bean 0[^]*bean 5/)
  const [opened] = await Promise.all([page.waitForEvent('popup'), why.getByRole('link', { name: '/work/garden/beans.md' }).click()])
  await opened.waitForLoadState()
  assert.equal(await opened.evaluate(() => document.body.innerText.trim()), beans)
})
