import { symbolize } from './symbols'
import type { Block, BlockType, MindMap, Note, Provider, ProviderKind, Settings, Vault } from './types'

import { layoutMap } from './layout'
export const simTitle = (html: string) => html.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim() || 'Simulation'
export const uid = (p = 'id') => p + '-' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3)
export const block = (type: BlockType, text = '', extra: Partial<Block> = {}): Block => ({ id: uid('b'), type, text, ...extra })

export const PROVIDER_PRESETS: Record<ProviderKind, { name: string; baseUrl: string; model: string; keyUrl: string; hint: string }> = {
  openrouter: { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openrouter/free', keyUrl: 'https://openrouter.ai/keys', hint: 'Free models available' },
  gemini: { name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-3.5-flash-lite', keyUrl: 'https://aistudio.google.com/apikey', hint: 'Free tier available' },
  openai: { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', keyUrl: 'https://platform.openai.com/api-keys', hint: 'ChatGPT models' },
  anthropic: { name: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5-5', keyUrl: 'https://console.anthropic.com/settings/keys', hint: 'Claude models' },
  custom: { name: 'Custom (OpenAI-compatible)', baseUrl: 'http://localhost:11434/v1', model: '', keyUrl: '', hint: 'Ollama, LM Studio, Groq…' },
}

export const newProvider = (kind: ProviderKind): Provider => {
  const p = PROVIDER_PRESETS[kind]
  return { id: uid('p'), kind, name: p.name, apiKey: '', baseUrl: p.baseUrl, model: p.model, enabled: true }
}

const zero = () => ({ input: 0, output: 0, requests: 0, cost: 0 })
export const defaultSettings = (): Settings => ({
  providers: [newProvider('openrouter'), newProvider('gemini')],
  chain: [], autoSelect: true, freeOnly: false,
  syncMode: 'local', syncInterval: 15, conflict: 'latest',
  googleClientId: '', driveFolder: 'ONYX',
  usagePeriod: zero(), usageLifetime: zero(), usageWarn: 0, theme: 'dark', autoCorrect: true, autoApply: true, externalAI: false, inboxSeen: [],
})

const K = { vault: 'onyx.vault.v2', settings: 'onyx.settings.v2', history: 'onyx.history.v2', setup: 'onyx.setup.v2' }

export function welcomeVault(): Vault {
  const now = Date.now()
  const welcome: Note = {
    id: 'welcome', title: 'Start here', parentId: null, tags: ['guide'], createdAt: now, updatedAt: now, cards: [],
    blocks: [
      block('h1', 'Welcome to ONYX'),
      block('p', 'Everything here is a block. Click anywhere and type. Press / on an empty line to add equations, dropdowns, links, files or a mind map.'),
      block('callout', 'Right-click any block for options. Press ⌘K (Ctrl+K on Windows) to search or run any action.'),
      block('h2', 'Try an equation'),
      block('equation', '', { latex: 'x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}' }),
      block('p', 'Click the equation, then pick fractions, powers, roots and symbols from the bar above it. No code needed.'),
      block('h2', 'Try a dropdown'),
      block('toggle', 'What is Ohm’s law? (click to reveal)', { body: 'V = I × R. Voltage equals current multiplied by resistance.', open: false }),
      block('h2', 'Link notes together'),
      block('link', 'Diodes', { ref: 'diodes' }),
      block('p', 'Open the Mind map tab above to see this note as a map. Drag the nodes, drag the dot on a line to bend it, and click “Open page” on any node to create its note.'),
    ],
  }
  const diodes: Note = {
    id: 'diodes', title: 'Diodes', parentId: 'welcome', tags: [], createdAt: now, updatedAt: now, cards: [],
    blocks: [block('h1', 'Diodes'), block('p', 'A diode lets current flow mainly in one direction.')],
  }
  return { notes: [welcome, diodes], maps: [], savedAt: now }
}

export function loadVault(): Vault {
  try { const v = JSON.parse(localStorage.getItem(K.vault) || 'null'); if (v?.notes?.length) return v } catch { /* ignore */ }
  return welcomeVault()
}
export function saveVault(v: Vault) {
  try { localStorage.setItem(K.vault, JSON.stringify(v)) } catch { /* quota */ }
}
export function loadSettings(): Settings {
  try { const s = JSON.parse(localStorage.getItem(K.settings) || 'null'); if (s) return JSON.parse(JSON.stringify({ ...defaultSettings(), ...s }).replace(/gemini-2\.5-flash(?:-lite)?/g, 'gemini-3.5-flash-lite')) } catch { /* ignore */ }
  return defaultSettings()
}
export function saveSettings(s: Settings) { localStorage.setItem(K.settings, JSON.stringify(s)) }
export const setupDone = () => localStorage.getItem(K.setup) === '1'
export const markSetupDone = () => localStorage.setItem(K.setup, '1')

// Silent version history of superseded note versions
export function pushHistory(n: Note) {
  try {
    const h = JSON.parse(localStorage.getItem(K.history) || '{}')
    const list: Note[] = h[n.id] || []
    list.unshift(n)
    h[n.id] = list.slice(0, 15)
    localStorage.setItem(K.history, JSON.stringify(h))
  } catch { /* ignore */ }
}
export function getHistory(id: string): Note[] {
  try { return JSON.parse(localStorage.getItem(K.history) || '{}')[id] || [] } catch { return [] }
}

export function blocksToText(blocks: Block[]): string {
  return blocks.map(b => {
    switch (b.type) {
      case 'h1': return '# ' + b.text
      case 'h2': return '## ' + b.text
      case 'h3': return '### ' + b.text
      case 'bullet': return '- ' + b.text
      case 'todo': return `- [${b.done ? 'x' : ' '}] ${b.text}`
      case 'callout': return '> ' + b.text
      case 'equation': return `$$${b.latex || ''}$$`
      case 'toggle': return `<details><summary>${b.text}</summary>\n${b.body || ''}\n</details>`
      case 'link': return `[[${b.text}]]`
      case 'sim': return `[Interactive simulation: ${simTitle(b.text)}]`
      case 'file': return b.file ? `[${b.file.name}](attachments/${b.file.name})` : ''
      case 'map': case 'ink': return ''
      case 'wire': return '[WireFrame circuit]'
      default: return b.text
    }
  }).filter(Boolean).join('\n\n')
}
export const noteToMarkdown = (n: Note) => `---\nid: ${n.id}\ntitle: ${n.title}\ntags: [${n.tags.join(', ')}]\nupdated: ${new Date(n.updatedAt).toISOString()}\n---\n\n` + blocksToText(n.blocks) + '\n'


/** Normalises AI/Markdown output into ONYX blocks: headings, lists, equations, callouts, tables as text. */
/** Wraps a bare SVG so it can live in a simulation block (a static drawing). */
const svgDoc = (svg: string) => `<!doctype html><html><head><title>Diagram</title><style>body{margin:0;background:#161617;display:grid;place-items:center;min-height:100vh}svg{max-width:100%;height:auto}</style></head><body>${svg}<!-- static diagram ${'.'.repeat(120)} --></body></html>`
export type SimItem = string | { html: string; after?: string }
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export function anchorIndex(out: Block[], after?: string): number {
  const h = norm(after || ''); if (h.length < 3) return -1
  const heads = out.map((b, i) => ({ b, i })).filter(x => /^h[123]$/.test(x.b.type))
  const hit = heads.find(x => norm(x.b.text) === h) || heads.find(x => { const t = norm(x.b.text); return t && (t.includes(h) || h.includes(t)) })
    || out.map((b, i) => ({ b, i })).find(x => { const t = norm(x.b.text); return t.length > 3 && (t.includes(h) || h.includes(t.slice(0, 40))) })
  if (!hit) return -1
  let pos = hit.i; if (/^h[123]$/.test(hit.b.type) && out[pos + 1] && !/^h[123]$/.test(out[pos + 1].type) && out[pos + 1].type !== 'sim') pos++
  return pos
}
/** Puts blocks where they belong: right after the heading or paragraph each one names (or at the end). */
export function placeBlocks(blocks: Block[], items: { block: Block; after?: string }[]): Block[] {
  let out = blocks.filter((b, i) => i < blocks.length - 1 || b.text || b.type !== 'p'), tail: Block[] = []
  for (const it of items) {
    const h = norm(it.after || ''); let pos = -1
    if (h.length >= 3) {
      const heads = out.map((b, i) => ({ b, i })).filter(x => /^h[123]$/.test(x.b.type))
      const hit = heads.find(x => norm(x.b.text) === h) || heads.find(x => { const t = norm(x.b.text); return t && (t.includes(h) || h.includes(t)) })
        || out.map((b, i) => ({ b, i })).find(x => { const t = norm(x.b.text); return t.length > 3 && (t.includes(h) || h.includes(t.slice(0, 40))) })
      if (hit) { pos = hit.i; if (/^h[123]$/.test(hit.b.type) && out[pos + 1] && !/^h[123]$/.test(out[pos + 1].type) && out[pos + 1].type !== 'sim') pos++ }
    }
    if (pos < 0) { tail.push(it.block); continue }
    while (out[pos + 1]?.type === 'sim') pos++
    out = [...out.slice(0, pos + 1), it.block, ...out.slice(pos + 1)]
  }
  return [...out, ...tail, block('p', '')]
}
export function textToBlocks(src0: string): Block[] {
  // simulations the AI wrote in place: ```onyx-sim <html> ``` and ```onyx-svg <svg> ```; pulled out first so symbol-fixing can't touch their code
  const sims: Block[] = []
  src0 = src0.replace(/```onyx-(sim|svg)[^\n]*\n([\s\S]*?)```/gi, (_, k: string, body: string) => { sims.push(block('sim', k.toLowerCase() === 'svg' ? svgDoc(body.trim()) : body.trim())); return `\n@@SIM${sims.length - 1}@@\n` })
  const src = symbolize(src0)
  let t = src.replace(/\r/g, '')
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, m) => '\n$$' + m.trim() + '$$\n')
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, m) => '$' + m.trim() + '$')
    .replace(/\$\$([\s\S]*?)\$\$/g, (_, m) => '\n$$' + m.replace(/\n/g, ' ').trim() + '$$\n')
  const clean = (x: string) => x.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)').trim()
  const out: Block[] = []
  let inCode = false, code: string[] = []
  for (const raw of t.split('\n')) {
    const l = raw.trimEnd()
    if (/^```/.test(l.trim())) { if (inCode) { out.push(block('callout', code.join('\n'))); code = [] } inCode = !inCode; continue }
    if (inCode) { code.push(l); continue }
    const sm = l.trim().match(/^@@SIM(\d+)@@$/); if (sm) { out.push(sims[+sm[1]]); continue }
    const s2 = l.trim(); if (!s2 || /^[-*_]{3,}$/.test(s2) || /^\|?[\s:|-]+\|[\s:|-]*$/.test(s2)) continue
    let m: RegExpMatchArray | null
    if ((m = s2.match(/^\$\$(.+)\$\$$/))) out.push(block('equation', '', { latex: m[1].trim() }))
    else if ((m = s2.match(/^#\s+(.*)/))) out.push(block('h1', clean(m[1])))
    else if ((m = s2.match(/^##\s+(.*)/))) out.push(block('h2', clean(m[1])))
    else if ((m = s2.match(/^#{3,6}\s+(.*)/))) out.push(block('h3', clean(m[1])))
    else if ((m = s2.match(/^[-*+•]\s+\[([ xX])\]\s+(.*)/))) out.push(block('todo', clean(m[2]), { done: m[1] !== ' ' }))
    else if ((m = s2.match(/^(?:[-*+•]|\d+[.)])\s+(.*)/))) out.push(block('bullet', clean(m[1])))
    else if ((m = s2.match(/^>\s?(.*)/))) out.push(block('callout', clean(m[1])))
    else if (/^<\/?details|^<summary>/.test(s2)) continue
    else if (s2.startsWith('|')) out.push(block('p', s2.replace(/^\||\|$/g, '').split('|').map(c => clean(c)).join('  ·  ')))
    else out.push(block('p', clean(s2)))
  }
  // a note that opens with a lone h1 is fine; fall back to one empty paragraph
  return out.length ? out : [block('p')]
}
export const firstHeading = (src: string) => (src.match(/^#{1,3}\s+(.+)$/m)?.[1] || '').replace(/[*`]/g, '').trim()

export function noteText(n: Note) { return blocksToText(n.blocks) }

type MapNodeLite = MindMap['nodes'][number]
export function seedMap(note: Note, notes: Note[]): MindMap {
  // a note with sub-notes becomes a full tree: every nested note is a node linked to its page
  const sub = (id: string) => notes.filter(n => n.parentId === id)
  if (sub(note.id).length) {
    const nodes: MapNodeLite[] = [{ id: 'root', label: note.title || 'Untitled', x: 0, y: 0, noteId: note.id }], edges: MindMap['edges'] = [], seen = new Set([note.id])
    const walk = (n: Note, nid: string) => { for (const c of sub(n.id)) { if (seen.has(c.id) || nodes.length >= 80) continue; seen.add(c.id); const id = uid('n'); nodes.push({ id, label: c.title || 'Untitled', x: 0, y: 0, noteId: c.id }); edges.push({ id: uid('e'), from: nid, to: id, bx: 0, by: 0 }); walk(c, id) } }
    walk(note, 'root')
    return layoutMap({ id: uid('m'), title: note.title || 'Untitled map', nodes, edges, updatedAt: Date.now(), noteId: note.id })
  }
  const heads = note.blocks.filter(b => b.type === 'h2' && b.text.trim()).map(b => b.text)
  const links = note.blocks.filter(b => b.type === 'link' && b.ref).map(b => notes.find(n => n.id === b.ref)).filter(Boolean) as Note[]
  const kids = notes.filter(n => n.parentId === note.id && !links.find(l => l.id === n.id))
  const nodes = [{ id: 'root', label: note.title, x: 0, y: 0, noteId: note.id }]
  const edges: MindMap['edges'] = []
  const items = [...heads.map(h => ({ label: h } as { label: string; noteId?: string })), ...[...links, ...kids].map(n => ({ label: n.title, noteId: n.id }))]
  items.slice(0, 10).forEach((it, i, arr) => {
    const a = (i / Math.max(arr.length, 1)) * Math.PI * 2 - Math.PI / 2
    const id = uid('n')
    nodes.push({ id, label: it.label, x: Math.cos(a) * 230, y: Math.sin(a) * 170, ...(it.noteId ? { noteId: it.noteId } : {}) } as never)
    edges.push({ id: uid('e'), from: 'root', to: id, bx: 0, by: 0 })
  })
  return layoutMap({ id: uid('m'), title: note.title || 'Untitled map', nodes, edges, updatedAt: Date.now(), noteId: note.id })
}

/** A note with nested sub-notes becomes a main map; every branch that has its own sub-notes gets its own sub-map, linked from its node. */
export function seedMapTree(note: Note, notes: Note[]): MindMap[] {
  const out: MindMap[] = [], sub = (id: string) => notes.filter(n => n.parentId === id), seen = new Set<string>()
  const build = (n: Note, parentMapId?: string): MindMap => {
    seen.add(n.id)
    const m: MindMap = { id: uid('m'), title: n.title || 'Untitled', nodes: [{ id: 'root', label: n.title || 'Untitled', x: 0, y: 0, noteId: n.id }], edges: [], updatedAt: Date.now(), noteId: n.id, ...(parentMapId ? { parentMapId } : {}) }
    out.push(m)
    for (const c of sub(n.id)) {
      if (seen.has(c.id) || m.nodes.length >= 40) continue
      const id = uid('n'), node: MindMap['nodes'][number] = { id, label: c.title || 'Untitled', x: 0, y: 0, noteId: c.id }
      if (sub(c.id).length) node.mapId = build(c, m.id).id
      m.nodes.push(node); m.edges.push({ id: uid('e'), from: 'root', to: id, bx: 0, by: 0 })
    }
    m.nodes = layoutMap(m).nodes
    return m
  }
  build(note)
  return out
}
