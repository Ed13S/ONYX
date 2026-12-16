import DOMPurify from 'dompurify'
import type { MindMap, Note } from './types'
import { uid, block, textToBlocks } from './store'
import { ICON_NAMES, libIcon, customIcon } from './icons'
import { layoutMap } from './layout'
import { askJSON, type AIResult, type Msg } from './ai'

type Ask = (system: string, msgs: Msg[]) => Promise<AIResult>

export const sanitizeSvg = (s: string) => DOMPurify.sanitize(s, { USE_PROFILES: { svg: true, svgFilters: true } })
export const extractSvg = (text: string): string | null => { const m = text.match(/<svg[\s\S]*?<\/svg>/i); return m ? sanitizeSvg(m[0]) : null }

export async function genSvg(ask: Ask, topic: string, context: string): Promise<string> {
  const r = await ask('You draw clear educational diagrams as a single SVG. Reply with ONLY the SVG. Rules: viewBox="0 0 800 500"; first element <rect width="100%" height="100%" fill="#ffffff"/>; dark text (#1d1d20), font-family sans-serif, font-size 16+; simple shapes, arrows with <marker>, labelled parts; no scripts, no external images; keep everything inside the viewBox.',
    [{ role: 'user', content: `Draw a diagram of: ${topic}${context ? `\n\nContext from the student's notes:\n${context.slice(0, 6000)}` : ''}` }])
  const svg = extractSvg(r.text); if (!svg) throw new Error('The AI did not return a drawing. Try again or rephrase.')
  return svg
}

type Kid = string | { label: string; icon?: string; noteId?: string }
type Branch = { label: string; icon?: string; noteId?: string; children?: Kid[] }
const kid = (k: Kid) => (typeof k === 'string' ? { label: k } : k)
export function mapFromBranches(title: string, branches: Branch[], noteId?: string, rootIcon?: string): MindMap {
  const nodes: MindMap['nodes'] = [{ id: 'root', label: title, x: 0, y: 0, ...(rootIcon ? { icon: rootIcon } : {}), ...(noteId ? { noteId } : {}) }], edges: MindMap['edges'] = []
  branches.slice(0, 8).forEach((b, i, arr) => {
    const a = (i / arr.length) * Math.PI * 2 - Math.PI / 2, id = uid('n')
    nodes.push({ id, label: b.label, x: Math.round(Math.cos(a) * 260), y: Math.round(Math.sin(a) * 200), ...(libIcon(b.icon) ? { icon: libIcon(b.icon) } : {}), ...(b.noteId ? { noteId: b.noteId } : {}) })
    edges.push({ id: uid('e'), from: 'root', to: id, bx: 0, by: 0 })
    const kids = (b.children || []).slice(0, 5).map(kid)
    kids.forEach((c, k) => {
      const aa = a + (k - (kids.length - 1) / 2) * 0.42, cid = uid('n')
      nodes.push({ id: cid, label: c.label, x: Math.round(Math.cos(a) * 260 + Math.cos(aa) * 190), y: Math.round(Math.sin(a) * 200 + Math.sin(aa) * 160), ...(libIcon(c.icon) ? { icon: libIcon(c.icon) } : {}), ...(c.noteId ? { noteId: c.noteId } : {}) })
      edges.push({ id: uid('e'), from: id, to: cid, bx: 0, by: 0 })
    })
  })
  return layoutMap({ id: uid('m'), title, nodes, edges, updatedAt: Date.now(), ...(noteId ? { noteId } : {}) })
}

const iconHint = () => `Give each branch an "icon" chosen from: ${ICON_NAMES.join(', ')} (pick the closest; e.g. diode for diodes, resistor for resistance).`

export async function genMindmap(ask: Ask, topic: string, context: string, noteId?: string): Promise<MindMap> {
  const j = await askJSON<{ branches: Branch[] }>(ask, 'You build mind maps for students. Reply with ONLY JSON: {"branches":[{"label":"…","icon":"name","children":["…"]}]}. 4 to 7 branches, each with 2 to 5 children, labels 1-4 words. ' + iconHint(),
    [{ role: 'user', content: `Mind map about: ${topic}${context ? `\n\nSource material:\n${context.slice(0, 10000)}` : ''}` }], x => !!x?.branches?.length)
  if (!j?.branches?.length) throw new Error('Could not read the AI’s mind map. Try again.')
  return mapFromBranches(topic, j.branches, noteId)
}

export interface PageJob { noteId: string; label: string; path: string; summary: string; links: import('./types').Block[]; deep?: boolean }

/** Step 1: a quick outline → notes (with a summary each) + mind map. Full pages are written afterwards by writePage. */
export const wantsDepth = (t: string) => /in[- ]?depth|detailed|thorough|comprehensive|extensive|more detail|deep(er)? dive|go deeper|longer/i.test(t)
export async function genTopic(ask: Ask, request: string, context: string): Promise<{ notes: Note[]; map: MindMap; jobs: PageJob[] }> {
  type K = { label: string; icon?: string; summary?: string }
  const j = await askJSON<{ title?: string; overview?: string; icon?: string; branches?: (K & { children?: K[] })[] }>(ask, 'You are a teacher planning a complete study topic. Reply with ONLY JSON: {"title":"…","overview":"2-3 sentence overview","icon":"name","branches":[{"label":"1-4 words","icon":"name","summary":"one sentence on what this page covers","children":[{"label":"1-4 words","icon":"name","summary":"one sentence"}]}]}. 4 to 6 branches, 2 to 4 children each, a sensible teaching order, exam-ready, Australian VCE style where relevant. ' + iconHint(),
    [{ role: 'user', content: `${request}${context ? `\n\nSource material:\n${context.slice(0, 8000)}` : ''}` }], x => !!x?.branches?.length)
  if (!j?.branches?.length) throw new Error('Could not read the AI’s answer. Try again.')
  const now = Date.now(), title = (j.title || request).slice(0, 80), jobs: PageJob[] = [], deep = wantsDepth(request)
  const mk = (t: string, summary: string, parentId: string | null): Note => ({ id: uid('n'), title: t, parentId, tags: ['ai-built'], createdAt: now, updatedAt: now, cards: [], blocks: textToBlocks(summary || '') })
  const root = mk(title, j.overview || '', null), notes: Note[] = [root], branches: Branch[] = [], rootLinks: Note[] = []
  for (const b of j.branches.slice(0, 7)) {
    const bn = mk(b.label, b.summary || '', root.id), ks = (b.children || []).slice(0, 5), kn = ks.map(c => mk(c.label, c.summary || '', bn.id))
    const links = kn.length ? [block('h3', 'Sub-topics'), ...kn.map(k => block('link', k.title, { ref: k.id }))] : []
    bn.blocks.push(...links); notes.push(bn, ...kn); rootLinks.push(bn)
    jobs.push({ noteId: bn.id, label: b.label, path: `${title} > ${b.label}`, summary: b.summary || '', links, deep })
    ks.forEach((c, i) => jobs.push({ noteId: kn[i].id, label: c.label, path: `${title} > ${b.label} > ${c.label}`, summary: c.summary || '', links: [], deep }))
    branches.push({ label: b.label, icon: b.icon, noteId: bn.id, children: ks.map((c, i) => ({ label: c.label, icon: c.icon, noteId: kn[i].id })) })
  }
  const rl = [block('h3', 'Pages'), ...rootLinks.map(l => block('link', l.title, { ref: l.id }))]
  root.blocks.push(...rl); jobs.unshift({ noteId: root.id, label: title, path: title, summary: j.overview || '', links: rl, deep })
  const map = mapFromBranches(title, branches, root.id, libIcon(j.icon)); root.mapId = map.id
  return { notes, map, jobs }
}

/** Step 2: one rich study page. Also used to improve an existing thin note (pass it as `existing`). */
export async function writePage(ask: Ask, o: { path: string; label: string; summary?: string; context?: string; existing?: string; deep?: boolean }): Promise<string> {
  const r = await ask(`You are an expert teacher writing ONE page of study notes. Reply with Markdown only, no preamble, no title line. Use exactly these sections where they apply: "## Overview" (2-3 sentences), "## Key ideas" (bullets, **bold** the key terms, each with a short explanation), "## Key formulas" (each as $latex$ with every symbol defined and units), "## Worked example" (realistic numbers, numbered steps, final answer with units), "## Common mistakes" (2-4 bullets), "## Quick check" (3 questions, each followed by "Answer: …"). ${o.deep ? 'The student asked for IN-DEPTH notes: write 800-1200 words. Add a "## How it works" section that explains the mechanism step by step (derive formulas, explain why), give TWO worked examples of increasing difficulty, add "## Exam tips" and 5 questions in "## Quick check". Never pad; go deeper, not wider.' : 'Aim for 300-450 words.'} Be accurate and specific, never vague or padded; skip a section only if it truly doesn't apply. Write maths as $latex$.${o.existing ? ' The student already wrote the notes below: keep every fact they wrote, fix errors, and expand them into the full structure.' : ''}`,
    [{ role: 'user', content: `Topic path: ${o.path}\nPage: ${o.label}${o.summary ? `\nCovers: ${o.summary}` : ''}${o.existing ? `\n\nStudent's current notes:\n${o.existing.slice(0, 5000)}` : ''}${o.context ? `\n\nSource material:\n${o.context.slice(0, 3000)}` : ''}` }])
  return r.text.replace(/^```(?:markdown|md)?\n?|```$/g, '').trim()
}

/** Ask the AI to draw one small icon for a node. */
export async function genIcon(ask: Ask, what: string): Promise<string> {
  const r = await ask('You draw tiny technical line icons as one SVG. Reply with ONLY the SVG: viewBox="0 0 24 24", no fill (fill="none"), simple paths/lines/circles/rects, in the style of a circuit-schematic symbol or a minimal outline icon, under 12 elements, no text, no colours.',
    [{ role: 'user', content: `Icon for: ${what}` }])
  const svg = extractSvg(r.text), ic = svg && customIcon(svg); if (!ic) throw new Error('The AI did not return a usable icon. Try rephrasing.')
  return ic
}

export async function genFlow(ask: Ask, topic: string, context: string): Promise<MindMap> {
  const j = await askJSON<{ nodes: { id: string; label: string }[]; edges: { from: string; to: string; label?: string }[] }>(ask, 'You draw flowcharts / process diagrams. Reply with ONLY JSON: {"nodes":[{"id":"a","label":"Start"}],"edges":[{"from":"a","to":"b","label":"optional"}]}. 5 to 12 nodes, labels under 5 words, edge labels only for decisions.',
    [{ role: 'user', content: `Flowchart for: ${topic}${context ? `\n\nSource material:\n${context.slice(0, 8000)}` : ''}` }], x => !!x?.nodes?.length)
  if (!j?.nodes?.length) throw new Error('Could not read the AI’s flowchart. Try again.')
  const ids = new Set(j.nodes.map(n => n.id)), edges = (j.edges || []).filter(e => ids.has(e.from) && ids.has(e.to))
  const level: Record<string, number> = Object.fromEntries(j.nodes.map(n => [n.id, 0]))
  for (let i = 0; i < j.nodes.length; i++) for (const e of edges) level[e.to] = Math.min(j.nodes.length, Math.max(level[e.to], level[e.from] + 1))
  const rows: Record<number, string[]> = {}; j.nodes.forEach(n => (rows[level[n.id]] ||= []).push(n.id))
  const pos: Record<string, { x: number; y: number }> = {}
  Object.entries(rows).forEach(([lv, list]) => list.forEach((id, i) => { pos[id] = { x: Math.round((i - (list.length - 1) / 2) * 230), y: +lv * 120 } }))
  const nid = (id: string) => 'n-' + id
  return {
    id: uid('m'), title: topic, directed: true, updatedAt: Date.now(),
    nodes: j.nodes.map(n => ({ id: nid(n.id), label: n.label, ...pos[n.id] })),
    edges: edges.map(e => ({ id: uid('e'), from: nid(e.from), to: nid(e.to), bx: 0, by: 0, ...(e.label ? { label: e.label } : {}) })),
  }
}

// ---------- interactive simulations / animations (single-file HTML, run in a locked-down iframe) ----------
export function extractAllHtml(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(/```html\s*\n([\s\S]*?)```/gi)) { const h = extractHtml('```html\n' + m[1] + '\n```'); if (h) out.push(h) }
  return out
}
export function extractHtml(text: string): string | null {
  const m = text.match(/```(?:html)?\s*\n([\s\S]*?)```/i), src = (m ? m[1] : text).trim()
  const i = src.search(/<!doctype html|<html[\s>]/i); const doc = i >= 0 ? src.slice(i) : ''
  return doc.length > 200 && /<(script|canvas|svg)/i.test(doc) ? doc : null
}
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0}</style>`
/** The document the iframe loads: no network, no storage, no navigation, just the simulation. */
export const simDoc = (html: string, data: Record<string, unknown> = {}) => {
  // window.onyx.get / set let a mini-tool remember its state in its block (saved with the note)
  const bridge = `<script>(function(){var D=${JSON.stringify(data).replace(/</g, '\\u003c')};window.onyx={get:function(k,d){return k in D?D[k]:d},set:function(k,v){D[k]=v;parent.postMessage({onyx:1,k:k,v:v},'*')}}})()</script>`
  const head = CSP + bridge
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => m + head) : html.replace(/<html[^>]*>/i, m => m + '<head>' + head + '</head>')
}

const SIM_RULES = 'Reply with ONLY one complete HTML document. Rules: vanilla JavaScript with <canvas> or inline SVG; NO external resources of any kind (no CDN, fonts, images, fetch); width 100% and responsive down to 360px; touch friendly (pointer events, large sliders); dark theme (background #161617, text #ececef, accent #7c8cff, font system-ui); a <title>; labelled controls (sliders for the key variables, Play/Pause and Reset buttons); live numeric readouts with units; show the governing formula; animate with requestAnimationFrame and stop when paused; scientifically accurate; compact (under 200 lines).'
export async function genSim(ask: Ask, what: string, context: string, tool = false): Promise<string> {
  const r = await ask(tool ? 'You build small, genuinely useful study TOOLS as one web page (a calculator, timer, tracker, planner, converter, checklist, flashcard drill…). Keep what the user types/ticks between visits with window.onyx.get(key, defaultValue) (synchronous) and window.onyx.set(key, jsonValue). ' + SIM_RULES : 'You build small interactive educational simulations and animations that make a concept click for students. ' + SIM_RULES,
    [{ role: 'user', content: `${tool ? 'Build this tool' : 'Build an interactive simulation or animation of'}: ${what}${context ? `\n\nThe student's notes (match their level and terms):\n${context.slice(0, 4000)}` : ''}` }])
  const html = extractHtml(r.text)
  if (!html) throw new Error('The AI did not return a working simulation. Try a simpler description.')
  if (!/<\/html>/i.test(html)) throw new Error('The simulation was cut off (the AI hit its length limit). Try a simpler description or a stronger model.')
  return html
}
export async function tweakSim(ask: Ask, html: string, instruction: string): Promise<string> {
  const r = await ask('You edit an existing HTML simulation. Apply the requested change and return the COMPLETE updated document. ' + SIM_RULES, [{ role: 'user', content: `Change: ${instruction}\n\nCurrent document:\n${html}` }])
  const out = extractHtml(r.text)
  if (!out || !/<\/html>/i.test(out)) throw new Error('The AI’s edit came back incomplete. Try again.')
  return out
}
