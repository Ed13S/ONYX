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

/** One request → a mind map plus a written, linked page for every node. */
export async function genTopic(ask: Ask, request: string, context: string): Promise<{ notes: Note[]; map: MindMap }> {
  const j = await askJSON<{ title?: string; overview?: string; icon?: string; branches?: { label: string; icon?: string; page?: string; children?: { label: string; icon?: string; page?: string }[] }[] }>(ask, 'You are a teacher building a complete study topic. Reply with ONLY JSON: {"title":"…","overview":"markdown, 2-4 sentences","icon":"name","branches":[{"label":"1-4 words","icon":"name","page":"markdown study page, 80-160 words, with ## subheadings, bullet points and key formulas as $latex$","children":[{"label":"1-4 words","icon":"name","page":"markdown, 40-80 words"}]}]}. 4 to 5 branches, 2 to 3 children each. Accurate, exam-ready, Australian VCE style where relevant. ' + iconHint(),
    [{ role: 'user', content: `${request}${context ? `\n\nSource material:\n${context.slice(0, 8000)}` : ''}` }], x => !!x?.branches?.length)
  if (!j?.branches?.length) throw new Error('Could not read the AI’s answer. Try again.')
  const now = Date.now(), title = (j.title || request).slice(0, 80)
  const mk = (t: string, md: string, parentId: string | null, links: Note[]): Note => ({
    id: uid('n'), title: t, parentId, tags: ['ai-built'], createdAt: now, updatedAt: now, cards: [],
    blocks: [...textToBlocks((md || '').replace(/^#\s.*\n/, '')), ...(links.length ? [block('h3', 'Sub-topics'), ...links.map(l => block('link', l.title, { ref: l.id }))] : [])],
  })
  const root = mk(title, j.overview || '', null, []), notes: Note[] = [root], branches: Branch[] = []
  const rootLinks: Note[] = []
  for (const b of j.branches.slice(0, 7)) {
    const bn = mk(b.label, b.page || '', root.id, []), kids = (b.children || []).slice(0, 5).map(c => mk(c.label, c.page || '', bn.id, []))
    bn.blocks.push(...(kids.length ? [block('h3', 'Sub-topics'), ...kids.map(k => block('link', k.title, { ref: k.id }))] : []))
    notes.push(bn, ...kids); rootLinks.push(bn)
    branches.push({ label: b.label, icon: b.icon, noteId: bn.id, children: (b.children || []).slice(0, 5).map((c, i) => ({ label: c.label, icon: c.icon, noteId: kids[i].id })) })
  }
  root.blocks.push(block('h3', 'Pages'), ...rootLinks.map(l => block('link', l.title, { ref: l.id })))
  const map = mapFromBranches(title, branches, root.id, libIcon(j.icon)); root.mapId = map.id
  return { notes, map }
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
