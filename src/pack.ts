import type { InboxItem } from './drive'

export const PACK_MARK = '@@ONYX PAGE:'

/** Splits an "ONYX pack" (what the copyable skill makes any AI write) into pages with title/parent. */
export function parsePack(text: string): InboxItem[] {
  const t = text.replace(/\r\n/g, '\n').replace(/^```[a-z]*\n/i, '').replace(/\n```\s*$/, '')
  const parts = t.split(/^@@ONYX PAGE:/m)
  const stamp = Date.now()
  if (parts.length < 2) return t.trim() ? [{ id: `pack:${stamp}:0`, name: 'pasted.md', text: t }] : []
  return parts.slice(1).map((chunk, i) => {
    const lines = chunk.split('\n'), title = (lines.shift() || '').trim().replace(/"/g, "'")
    let parent = ''
    if (/^\s*@@PARENT:/i.test(lines[0] || '')) parent = (lines.shift() || '').replace(/^\s*@@PARENT:/i, '').trim().replace(/"/g, "'")
    return { id: `pack:${stamp}:${i}`, name: `${title || 'page'}.md`, text: `---\ntitle: "${title}"${parent ? `\nparent: "${parent}"` : ''}\n---\n\n${lines.join('\n').trim()}\n` }
  }).filter(x => x.text.trim().length > 20)
}

/** Paste this into a Gemini Gem, a ChatGPT custom GPT / project, or a Claude project or skill. */
export const SKILL_TEXT = `You write study notes for ONYX, a note-taking app. Whenever I ask for notes, a topic, a summary or a study guide, reply with ONE code block (so I can press Copy) in exactly this "ONYX pack" format, with no other text inside the block:

@@ONYX PAGE: <title of the first page, the overview>
<markdown body>

@@ONYX PAGE: <title of a sub-page>
@@PARENT: <exact title of the page it belongs under>
<markdown body>

Rules:
- One page per sub-topic. Start with an overview page, then sub-pages whose @@PARENT is the overview (or another page's exact title). Omit @@PARENT for a top-level page.
- Each page: ## Overview, ## Key ideas (bullets, **bold** key terms), ## Key formulas (LaTeX between dollar signs like $V = IR$, define every symbol and unit), ## Worked example (real numbers, numbered steps), ## Common mistakes, ## Quick check (3 questions, each followed by "Answer: …"). 250-450 words per page.
- Plain Markdown only (#, ##, -, 1., **bold**), no tables wider than 4 columns. The ONE exception is simulations and diagrams, below.
- SIMULATIONS: where a simulation would teach better than words, put it IN the page at that exact spot as a fenced block whose language is onyx-sim containing one complete HTML document (vanilla JS with canvas or SVG, dark theme #161617, sliders with live readouts and units, the formula, Play/Pause/Reset, no external resources, all text plain Unicode such as Ω ² ₁ √, NEVER LaTeX). Write three backticks then onyx-sim on the opening line. For a circuit, if the page loads the helper window.OX, call OX.loop(ctx,{x,y,w,h,t,flow,parts:[{side:"top|right|bottom|left",pos:0.5,type:"battery|resistor|bulb|switch|led|capacitor|ammeter|voltmeter",label:"text",state:{brightness:0.8}}]}) instead of hand-drawing wires. A static diagram goes in a block whose language is onyx-svg containing one <svg>. Make several if I ask for several, each under the heading it belongs to.
- Be accurate and specific; Australian VCE level unless I say otherwise.
After the code block, add one short line telling me to copy it and paste it anywhere in ONYX.`
