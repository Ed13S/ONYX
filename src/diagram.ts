import DOMPurify from 'dompurify'
import type { MindMap } from './types'
import { uid } from './store'
import { parseJSON, type AIResult, type Msg } from './ai'

type Ask = (system: string, msgs: Msg[]) => Promise<AIResult>

export const sanitizeSvg = (s: string) => DOMPurify.sanitize(s, { USE_PROFILES: { svg: true, svgFilters: true } })
export const extractSvg = (text: string): string | null => { const m = text.match(/<svg[\s\S]*?<\/svg>/i); return m ? sanitizeSvg(m[0]) : null }

export async function genSvg(ask: Ask, topic: string, context: string): Promise<string> {
  const r = await ask('You draw clear educational diagrams as a single SVG. Reply with ONLY the SVG. Rules: viewBox="0 0 800 500"; first element <rect width="100%" height="100%" fill="#ffffff"/>; dark text (#1d1d20), font-family sans-serif, font-size 16+; simple shapes, arrows with <marker>, labelled parts; no scripts, no external images; keep everything inside the viewBox.',
    [{ role: 'user', content: `Draw a diagram of: ${topic}${context ? `\n\nContext from the student's notes:\n${context.slice(0, 6000)}` : ''}` }])
  const svg = extractSvg(r.text); if (!svg) throw new Error('The AI did not return a drawing. Try again or rephrase.')
  return svg
}

export function mapFromBranches(title: string, branches: { label: string; children?: string[] }[], noteId?: string): MindMap {
  const nodes: MindMap['nodes'] = [{ id: 'root', label: title, x: 0, y: 0, ...(noteId ? { noteId } : {}) }], edges: MindMap['edges'] = []
  branches.slice(0, 8).forEach((b, i, arr) => {
    const a = (i / arr.length) * Math.PI * 2 - Math.PI / 2, id = uid('n')
    nodes.push({ id, label: b.label, x: Math.round(Math.cos(a) * 240), y: Math.round(Math.sin(a) * 190) })
    edges.push({ id: uid('e'), from: 'root', to: id, bx: 0, by: 0 })
    const kids = (b.children || []).slice(0, 5)
    kids.forEach((c, k) => {
      const aa = a + (k - (kids.length - 1) / 2) * 0.42, cid = uid('n')
      nodes.push({ id: cid, label: c, x: Math.round(Math.cos(a) * 240 + Math.cos(aa) * 180), y: Math.round(Math.sin(a) * 190 + Math.sin(aa) * 150) })
      edges.push({ id: uid('e'), from: id, to: cid, bx: 0, by: 0 })
    })
  })
  return { id: uid('m'), title, nodes, edges, updatedAt: Date.now(), ...(noteId ? { noteId } : {}) }
}

export async function genMindmap(ask: Ask, topic: string, context: string, noteId?: string): Promise<MindMap> {
  const r = await ask('You build mind maps for students. Reply with ONLY JSON: {"branches":[{"label":"…","children":["…"]}]}. 4 to 7 branches, each with 2 to 5 children, labels 1-4 words.',
    [{ role: 'user', content: `Mind map about: ${topic}${context ? `\n\nSource material:\n${context.slice(0, 10000)}` : ''}` }])
  const j = parseJSON<{ branches: { label: string; children?: string[] }[] }>(r.text)
  if (!j?.branches?.length) throw new Error('Could not read the AI’s mind map. Try again.')
  return mapFromBranches(topic, j.branches, noteId)
}

export async function genFlow(ask: Ask, topic: string, context: string): Promise<MindMap> {
  const r = await ask('You draw flowcharts / process diagrams. Reply with ONLY JSON: {"nodes":[{"id":"a","label":"Start"}],"edges":[{"from":"a","to":"b","label":"optional"}]}. 5 to 12 nodes, labels under 5 words, edge labels only for decisions.',
    [{ role: 'user', content: `Flowchart for: ${topic}${context ? `\n\nSource material:\n${context.slice(0, 8000)}` : ''}` }])
  const j = parseJSON<{ nodes: { id: string; label: string }[]; edges: { from: string; to: string; label?: string }[] }>(r.text)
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
