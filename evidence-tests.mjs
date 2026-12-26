import { readFile } from 'node:fs/promises'
import { load } from './how-parts.mjs'
import { BAR_STYLE, page, tabs } from './how-it-works.mjs'
import { COLORS } from './costs.mjs'

// The advanced part of both evidence pages: how the app itself is checked, by check-raw.mjs,
// check-totals.mjs and check-screens.mjs. Measured on 26 Dec 2026 on the author's logs. Counts only.
const MEASURED = { codex:{ calls:3608, files:177 }, claude:{ calls:17339, files:2238 }, screens:29 }
const num = n => n.toLocaleString('en-US')

const PROVIDERS = {
  codex:{
    name:'Codex',
    trap:'Codex writes remembered text inside the input. Each reader has to take it out, with its own code. A helper AI has a log of its own: both readers must find the prompt that started it.',
    found:'',
    damage:[
      ['An AI call is missing from the middle','It says that Codex’s own counter no longer fits.'],
      ['A token moved from new input to cache read','It notices, although the total is still right.'],
      ['The same call is written twice','It counts the call once and says so.'],
      ['The last call is gone','It says that a call it saw before is missing.'],
      ['A line stops in the middle','It names the damaged line.'],
      ['A kind of token the app does not know','It says so and does not hide it.']]
  },
  claude:{
    name:'Claude Code',
    trap:'Claude Code repeats one note on several lines and can copy old answers into a new file. Each reader has to count every answer once, with its own code.',
    found:'The first case for this check was a real mistake: two damaged lines in one log had put 32 AI calls under the wrong prompt. That is fixed. No token had been lost or added.',
    damage:[
      ['A note is repeated with other numbers','It keeps the first, adds nothing and says so.'],
      ['One token differs between the two copies of the counts','It names the kind of token that no longer fits.'],
      ['An old answer is copied into a new file','It counts the answer once.'],
      ['An answer is gone','It says that an answer it saw before is missing.'],
      ['A line stops in the middle','It names the damaged line.'],
      ['A kind of token the app does not know','It says so and does not hide it.']]
  }
}

// Step 6 of both pages: can dollars tell how much of a limit was used? The figures are those of the Research page.
export function limitStep(provider) {
  const { rows } = load('research.json'), row = key => rows.find(r => r.key===key), mean = r => r.samples.reduce((a,b) => a+b,0)/r.samples.length
  const bars = [['Mostly output','text-low','output'],['Almost all cache write','cache-write','write'],['Almost all cache read','cache-read','carried']], most = Math.max(...rows.map(mean))
  return `<section class="step" id="limit"><div class="no">6</div><div class="box"><h2>Can dollars tell how much of your limit was used?</h2>
<p>No. I measured what 1% of my own 5-hour limit cost at list price, for different kinds of work. If a limit counted dollars, each kind would cost the same.</p>
<div class="bars">${bars.map(([name,key,kind]) => `<span>${name}</span><div class="bar"><i style="flex:none;box-sizing:border-box;width:${(100*mean(row(key))/most).toFixed(1)}%;background:${COLORS[kind]};color:${kind==='carried' ? '#000' : '#fff'}">$${mean(row(key)).toFixed(2)}</i></div>`).join('')}</div>
<div class="two"><div class="bad"><h3>If dollars were the limit</h3><p>The three bars would be equally long.</p></div><div class="good"><h3>What you find</h3><p>The longest is about twice the shortest. So two conversations with the same dollars can use up very different parts of a limit.</p></div></div>
<p class="limit">Claude Code, Sonnet 5.6, one evening: 24 December 2026.${provider==='claude' ? '' : ' Codex was not measured.'} <a data-ctl="internal" href="/research">I tried to calculate your limit. Here is what happened.</a></p></div></section>
<p class="so">One step is left, and it matters just as much.</p>`
}
export const OWN = `<section class="own"><h2>Now check your own conversation</h2><p>Open a prompt and choose “Open the whole conversation”. The box below its costs shows how many numbers were compared with the log and what was wrong. “Check these numbers” there puts each call next to the original note.</p><a class="cta" data-ctl="internal" href="/">Open my costs</a></section>`

const box = (letter,title,body,last = '') => `<section class="step adv ${last}"><div class="no">${letter}</div><div class="box"><h2>${title}</h2>${body}</div></section>`
const gives = (without,now) => `<div class="two"><div class="bad"><h3>Without this</h3><p>${without}</p></div><div class="good"><h3>What it gives you</h3><p>${now}</p></div></div>`
const three = list => `<div class="three">${list.map(([title,text]) => `<div><h3>${title}</h3><p>${text}</p></div>`).join('')}</div>`

export function advanced(provider) {
  const p = PROVIDERS[provider], own = MEASURED[provider]
  return `<details class="fold"><summary><h2 class="big"><span>Advanced</span>How the app itself is checked</h2></summary>
<p class="lead">The steps above follow one conversation. But is the app also right for yours, and does it stay right when I change it? For that there are three checks: small programs that try to catch the app making a mistake. The biggest doubt comes first, because every later number depends on it.</p>
<ol class="map" aria-label="What is checked, in order"><li><b>A</b>Read the log</li><li><b>B</b>Add up</li><li><b>C</b>Show it</li><li><b>D</b>Notice damage</li></ol>

${box('A',`Does the app read every ${p.name} log right?`,`<p>If the app misreads the log, everything after it is wrong too. So a separate program reads the same files again. It shares no code with the app and has its own copy of the price list. Every AI call must be there once, under the same prompt.</p>
<div class="fork"><div class="src">The log files</div><div class="mid"><div>The app reads them</div><div>The raw check reads them</div></div><div class="end">Same calls, prompts, dollars and running time?</div></div>
<p>${p.trap}</p>
<p>It compares every AI call, the cost of every hour, and the full details of 40 prompts: the 20 costliest and 20 random ones.</p>
${gives('The app would be checking itself. One mistake in its reader would look right everywhere.',`On my computer, on 26 December 2026: ${num(own.files)} ${p.name} log files, ${num(own.calls)} AI calls, <b>0 differences</b>. No call missing, none counted twice, none under another prompt.${p.found ? '</p><p>'+p.found : ''}`)}`)}
<p class="so">So the log is read right. Next: is it added up right?</p>

${box('B','Do the parts add up to the total?',`<p>Every screen adds up the same single list of AI calls. The second check takes that list apart in several ways and puts it together again.</p>
<ol class="climb">${[['Hour','add up to the day'],['Day','add up to the period'],['Kind of token','add up to the dollars'],['AI and command time','add up to the running time']].map(([name,text]) => `<li>${name}<small>${text}</small></li>`).join('')}</ol>
<p>Work that goes on past midnight is cut there, and the two parts must equal the whole.</p>
${gives('Every call could be right and the total for your week still wrong.','Nothing is lost or added on the way up, whichever period you choose.')}`)}
<p class="so">So the totals are right. Next: do the screens show them?</p>

${box('C','Do the screens show those numbers?',`<p>The third check opens all ${MEASURED.screens} screens in a real browser, filled with real logs. The main numbers on them must equal the totals from the logs. It also opens log entries and command output, and looks for text that is cut off in windows 960, 1280 and 1920 pixels wide.</p>
${gives('The totals could be right and the screen could still print something else.','The main numbers you read are the numbers from the logs. Smaller numbers, such as those in long lists, are not each compared.')}`)}
<p class="so">So good logs reach your screen unchanged. Last: what if a log is not good?</p>

${box('D','Does the app notice when a log is damaged?',`<p>A wrong number that looks normal is the worst kind. So the app looks for damage itself when you open About or a whole conversation.</p>
<table class="harm"><tr><th>What is wrong in the log</th><th>What the app does</th></tr>${p.damage.map(([harm,does]) => `<tr><td>${harm}</td><td>${does}</td></tr>`).join('')}</table>
${gives('The app could quietly show a wrong number from a broken log.','You find the result on each conversation page, under “Check these numbers”, and on About.')}`)}
<p class="so">One step is left, as before: the limits.</p>

${box('E','What can the checks not tell you?','<p>Checks make mistakes unlikely. They do not make them impossible.</p>'+three([
  ['A call that was never logged','The checks compare the app with the log. They cannot see what the log leaves out.'],
  ['A shared misunderstanding',`The check and the app understand the log in the same way, and their two price lists come from the same source. If that were wrong, both would be wrong. That is why steps 2 and 3 above compare with ${p.name}’s own numbers.`],
  ['Tomorrow’s log format',`${p.name} can change how it writes logs. The app points out token kinds it does not know, but I would have to update it.`]]),'last')}

<section class="own run"><h2>Run the checks yourself</h2>
<p>Get <a data-ctl="external" href="https://github.com/munrhalls/TokenCostLens" target="_blank" rel="noreferrer">the source code</a>, open a terminal in its folder and type this. It does steps A and B on all your own logs, so it can take a minute. Nothing leaves your computer.</p>
<pre>npm test</pre><p class="limit">Look for “PASS” twice.</p></section></details>`
}

// Both evidence pages: the same frame, the style of the design file, the text of each tool.
const EVIDENCE = `body{margin:0;background:#fafafa}.ev{overflow:visible;max-height:none}.ev .own .cta{display:inline-block;padding:10px 24px;border-radius:99px;background:#000;color:#fff;text-decoration:none}.ev .own .cta:hover{background:#333}.ev a:focus-visible{outline:3px solid #000;outline-offset:2px}
#tabs{display:flex;box-sizing:border-box;max-width:1280px;margin:16px auto 0;padding:0 30px;font-family:Jost,system-ui,sans-serif}#tabs span.on{background:#000}`
export const evidencePage = (provider,body) => page({ title:'how do you know?'+(provider==='Codex' ? '' : ' · '+provider), current:'How it works', head:'<link rel="stylesheet" href="/evidence.css">', style:BAR_STYLE+EVIDENCE,
  body:`${tabs(provider,['/evidence','/evidence/claude'],`<a data-ctl="internal" href="/how-it-works${provider==='Codex' ? '' : '/claude'}">‹ How it works</a>`)}<main class="ev">${body.replace('<summary><h2 class="big">','<summary data-ctl="details"><h2 class="big">')}</main>` })
export async function evidenceCodex() {
  const design = await readFile(new URL('design/evidence/01-evidence.html',import.meta.url),'utf8')
  const body = design.match(/<main[^>]*>([\s\S]*)<\/main>/)[1].replace(/<p class="so">[^<]*<\/p>\s*(?=<section class="step last">)/,so => so+limitStep('codex')+'\n')
  return evidencePage('Codex',body+OWN+advanced('codex'))
}
