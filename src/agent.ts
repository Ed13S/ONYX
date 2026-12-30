import type { Card, Note, Vault } from './types'
import type { AIResult, Msg } from './ai'
import { anchorIndex, block, noteText, textToBlocks, uid } from './store'

export interface Action { do: string; [k: string]: unknown }
export interface RunEntry { id: string; other?: Note }          // other = the note as it is NOT right now (before, or after once undone)
export interface Run { id: string; t: number; request: string; items: string[]; entries: RunEntry[]; undone?: boolean }
export interface AgentInfo { items: string[]; runId?: string; pending?: Action[] }

export const AGENT_PROMPT = `You can also ACT inside the student's ONYX vault. When they ask you to do something to their notes (create, add to, fix, tidy, rename, move, tag, organise, make flashcards…), do it by ending your reply with ONE fenced block named onyx-actions holding a JSON array. Write the fence as three backticks then onyx-actions. Keep your normal reply short; never claim you did something you did not put in the block.
Actions ("note" is "current", a note id from the list below, or an exact note title):
{"do":"create_note","title":"","markdown":"","parent":"title or id (optional)","tags":[]}
{"do":"append_to_note","note":"","markdown":""}
{"do":"insert_after","note":"","after":"exact heading or opening words of the paragraph","markdown":""}
{"do":"replace_text","note":"","find":"exact existing text","replace":"","all":true}
{"do":"rename_note","note":"","title":""}
{"do":"move_note","note":"","parent":"title or id, or empty for top level"}
{"do":"tag_note","note":"","add":[],"remove":[]}
{"do":"create_folder","title":"","parent":""}
{"do":"add_flashcards","note":"","cards":[{"front":"","back":""}]}
{"do":"delete_note","note":""}   (only if they clearly asked; they are asked to confirm)
To look before acting, reply with ONLY a block containing {"do":"read_note","note":""} or {"do":"search","query":""}; you will get the results and can continue.
Rules: change only what was asked; prefer adding or inserting over replacing; keep the student's own wording unless asked to improve it; never delete unless asked; write Markdown with LaTeX for maths; at most 12 actions per reply; if the request is unclear, ask one question instead. Everything you do can be undone by the student with one click.`

export const vaultIndex = (v: Vault, activeId: string) =>
  `\n\nThe student's notes (id, title, location). The open note is ${activeId}.\n` + [...v.notes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 120).map(n => {
    const p = n.parentId ? v.notes.find(x => x.id === n.parentId)?.title : ''; return `- ${n.id} | ${n.folder ? '[folder] ' : ''}${n.title || 'Untitled'}${p ? ' (in ' + p + ')' : ''}${n.tags.length ? ' #' + n.tags.join(' #') : ''}`
  }).join('\n')

export function parseActions(text: string): Action[] {
  const m = text.match(/```onyx-actions\s*\n([\s\S]*?)```/i); if (!m) return []
  try { const j = JSON.parse(m[1].trim()); return (Array.isArray(j) ? j : [j]).filter(a => a && typeof a.do === 'string').slice(0, 12) } catch { return [] }
}
export const stripActions = (t: string) => t.replace(/```onyx-actions[\s\S]*?(```|$)/gi, '').trim()
export const isRead = (a: Action) => a.do === 'read_note' || a.do === 'search'
export const needsConfirm = (a: Action) => a.do === 'delete_note'
const s = (x: unknown) => typeof x === 'string' ? x : ''

function find(v: Vault, ref: unknown, activeId: string): Note | undefined {
  const r = s(ref).trim(); if (!r || /^(current|this|open)( note)?$/i.test(r)) return v.notes.find(n => n.id === activeId)
  const l = r.toLowerCase()
  return v.notes.find(n => n.id === r) || v.notes.find(n => n.title.trim().toLowerCase() === l) || v.notes.find(n => n.title.toLowerCase().includes(l))
}
const tidy = (b: Note['blocks']) => b.filter((x, i) => i < b.length - 1 || x.text || x.type !== 'p')
const isUnder = (v: Vault, id: string, anc: string): boolean => { for (let c = v.notes.find(n => n.id === id), k = 0; c && k < 50; c = v.notes.find(n => n.id === c!.parentId), k++) if (c.id === anc) return true; return false }

export function describe(a: Action): string {
  const t = (x: unknown) => `“${s(x) || 'current note'}”`
  switch (a.do) {
    case 'create_note': return `Create note ${t(a.title)}`
    case 'append_to_note': return `Add text to ${t(a.note)}`
    case 'insert_after': return `Add text under “${s(a.after)}” in ${t(a.note)}`
    case 'replace_text': return `Change “${s(a.find).slice(0, 40)}” to “${s(a.replace).slice(0, 40)}” in ${t(a.note)}`
    case 'rename_note': return `Rename ${t(a.note)} to “${s(a.title)}”`
    case 'move_note': return `Move ${t(a.note)} into ${s(a.parent) ? t(a.parent) : 'the top level'}`
    case 'tag_note': return `Change tags on ${t(a.note)}`
    case 'create_folder': return `Create folder ${t(a.title)}`
    case 'add_flashcards': return `Add ${Array.isArray(a.cards) ? a.cards.length : 0} flashcards to ${t(a.note)}`
    case 'delete_note': return `Delete ${t(a.note)}`
    case 'read_note': return `Read ${t(a.note)}`
    case 'search': return `Search for “${s(a.query)}”`
    default: return a.do
  }
}

/** Runs one action on a vault. Returns the new vault, or an error/readout. Never throws. */
export function exec(v: Vault, a: Action, activeId: string): { vault: Vault; ok: boolean; msg: string; read?: boolean } {
  const fail = (msg: string) => ({ vault: v, ok: false, msg })
  const now = Date.now(), upd = (id: string, f: (n: Note) => Partial<Note>) => ({ ...v, notes: v.notes.map(n => n.id === id ? { ...n, ...f(n), updatedAt: now } : n) })
  try {
    if (a.do === 'read_note') { const n = find(v, a.note, activeId); return n ? { vault: v, ok: true, read: true, msg: `# ${n.title}\n${noteText(n).slice(0, 6000)}` } : fail(`No note called “${s(a.note)}”.`) }
    if (a.do === 'search') { const q = s(a.query).toLowerCase(); const hits = v.notes.filter(n => (n.title + ' ' + noteText(n)).toLowerCase().includes(q)).slice(0, 8); return { vault: v, ok: true, read: true, msg: hits.length ? hits.map(n => `- ${n.id} | ${n.title}`).join('\n') : 'No matches.' } }
    if (a.do === 'create_note' || a.do === 'create_folder') {
      const title = s(a.title).trim() || 'Untitled', par = s(a.parent) ? find(v, a.parent, activeId) : undefined
      const n: Note = { id: uid('n'), title, parentId: par?.id ?? null, blocks: a.do === 'create_folder' ? [block('p')] : [...textToBlocks(s(a.markdown)), ...(s(a.markdown).trim() ? [] : [block('p')])], tags: Array.isArray(a.tags) ? (a.tags as unknown[]).map(String).slice(0, 8) : [], createdAt: now, updatedAt: now, cards: [], ...(a.do === 'create_folder' ? { folder: true } : { aiDraft: true }) }
      return { vault: { ...v, notes: [...v.notes, n] }, ok: true, msg: `${a.do === 'create_folder' ? 'Created folder' : 'Created note'} “${title}”` }
    }
    const n = find(v, a.note, activeId); if (!n) return fail(`Couldn’t find the note “${s(a.note) || 'current'}”.`)
    switch (a.do) {
      case 'append_to_note': { const nb = textToBlocks(s(a.markdown)); if (!s(a.markdown).trim()) return fail('Nothing to add.'); return { vault: upd(n.id, x => ({ blocks: [...tidy(x.blocks), ...nb] })), ok: true, msg: `Added text to “${n.title}”` } }
      case 'insert_after': {
        const nb = textToBlocks(s(a.markdown)).filter((x, i, arr) => i < arr.length - 1 || x.text || x.type !== 'p'); if (!nb.length) return fail('Nothing to add.')
        const bl = tidy(n.blocks), pos = anchorIndex(bl, s(a.after)), at = pos < 0 ? bl.length : pos + 1
        return { vault: upd(n.id, () => ({ blocks: [...bl.slice(0, at), ...nb, ...bl.slice(at), ...(pos < 0 ? [block('p')] : [])] })), ok: true, msg: pos < 0 ? `Added text to the end of “${n.title}” (couldn’t find “${s(a.after)}”)` : `Added text under “${s(a.after)}” in “${n.title}”` }
      }
      case 'replace_text': {
        const f = s(a.find); if (!f) return fail('Nothing to find.'); let count = 0, done = false
        const rep = (t: string) => { if (!t || (done && !a.all)) return t; const parts = t.split(f); if (parts.length < 2) return t; const k = a.all ? parts.length - 1 : 1; count += k; if (!a.all) done = true; return a.all ? parts.join(s(a.replace)) : parts[0] + s(a.replace) + parts.slice(1).join(f) }
        const blocks = n.blocks.map(b => ({ ...b, text: rep(b.text), ...(b.body ? { body: rep(b.body) } : {}) }))
        return count ? { vault: upd(n.id, () => ({ blocks })), ok: true, msg: `Changed ${count} place${count > 1 ? 's' : ''} in “${n.title}”` } : fail(`Couldn’t find “${f.slice(0, 40)}” in “${n.title}”.`)
      }
      case 'rename_note': { const t = s(a.title).trim(); return t ? { vault: upd(n.id, () => ({ title: t })), ok: true, msg: `Renamed “${n.title}” to “${t}”` } : fail('No new title.') }
      case 'move_note': {
        const par = s(a.parent).trim() ? find(v, a.parent, activeId) : undefined; if (s(a.parent).trim() && !par) return fail(`Couldn’t find “${s(a.parent)}”.`)
        if (par && (par.id === n.id || isUnder(v, par.id, n.id))) return fail('A note can’t go inside itself.')
        return { vault: upd(n.id, () => ({ parentId: par?.id ?? null })), ok: true, msg: `Moved “${n.title}” ${par ? 'into “' + par.title + '”' : 'to the top level'}` }
      }
      case 'tag_note': { const add = (Array.isArray(a.add) ? a.add : []).map(String), rem = new Set((Array.isArray(a.remove) ? a.remove : []).map(String)); return { vault: upd(n.id, x => ({ tags: [...new Set([...x.tags.filter(t => !rem.has(t)), ...add])].slice(0, 20) })), ok: true, msg: `Updated tags on “${n.title}”` } }
      case 'add_flashcards': {
        const cs: Card[] = (Array.isArray(a.cards) ? a.cards : []).filter((c: { front?: unknown; back?: unknown }) => s(c?.front) && s(c?.back)).slice(0, 40).map((c: { front?: unknown; back?: unknown }) => ({ id: uid('c'), front: s(c.front), back: s(c.back), box: 0, due: 0 }))
        return cs.length ? { vault: upd(n.id, x => ({ cards: [...x.cards, ...cs] })), ok: true, msg: `Added ${cs.length} flashcards to “${n.title}”` } : fail('No flashcards given.')
      }
      case 'delete_note': return { vault: { ...v, notes: v.notes.filter(x => x.id !== n.id).map(x => x.parentId === n.id ? { ...x, parentId: n.parentId } : x) }, ok: true, msg: `Deleted “${n.title}” (its sub-notes moved up one level)` }
    }
    return fail(`Unknown action “${a.do}”.`)
  } catch (e) { return fail((e as Error).message) }
}

// ---- undo history: each run remembers how every note it touched looked before
const KEY = 'onyx.agent.v1'
export const listRuns = (): Run[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] } }
const saveRuns = (r: Run[]) => { for (let n = r.length; n >= 0; n--) { try { localStorage.setItem(KEY, JSON.stringify(r.slice(0, n))); return } catch { /* too big: drop the oldest */ } } }

/** Applies write actions as ONE undoable run. */
export function applyRun(get: () => Vault, set: (v: Vault) => void, actions: Action[], activeId: string, request: string): { items: string[]; runId?: string } {
  const before = get(); let v = before; const items: string[] = []
  for (const a of actions) { const r = exec(v, a, activeId); items.push(r.ok ? r.msg : 'Skipped: ' + r.msg); if (r.ok) v = r.vault }
  if (v === before) return { items }
  set(v)
  const ids = new Set([...before.notes.map(n => n.id), ...v.notes.map(n => n.id)]), entries: RunEntry[] = []
  for (const id of ids) { const o = before.notes.find(n => n.id === id), c = v.notes.find(n => n.id === id); if (o !== c) entries.push({ id, other: o }) }
  const run: Run = { id: uid('r'), t: Date.now(), request: request.slice(0, 140), items: items.filter(x => !x.startsWith('Skipped')), entries }
  saveRuns([run, ...listRuns()].slice(0, 15)); return { items, runId: run.id }
}
/** Undo, or redo again, a whole run. */
export function toggleRun(get: () => Vault, set: (v: Vault) => void, runId: string): Run | null {
  const runs = listRuns(), run = runs.find(r => r.id === runId); if (!run) return null
  let notes = [...get().notes]
  for (const e of run.entries) {
    const i = notes.findIndex(n => n.id === e.id), cur = i >= 0 ? notes[i] : undefined
    if (e.other) { if (i >= 0) notes[i] = e.other; else notes.push(e.other) } else if (i >= 0) notes.splice(i, 1)
    e.other = cur
  }
  run.undone = !run.undone; set({ ...get(), notes }); saveRuns(runs); return run
}

export async function runAgent(o: {
  askFn: (m: Msg[]) => Promise<AIResult>; history: Msg[]; get: () => Vault; set: (v: Vault) => void; activeId: string; mode: 'ask' | 'auto'; request: string
}): Promise<{ result: AIResult; text: string; info: AgentInfo }> {
  let msgs = o.history, r = await o.askFn(msgs)
  for (let round = 0; round < 4; round++) {
    const acts = parseActions(r.text), reads = acts.filter(isRead)
    if (!reads.length || acts.length > reads.length) break
    const out = reads.map(a => `${describe(a)}:\n${exec(o.get(), a, o.activeId).msg}`).join('\n\n')
    msgs = [...msgs, { role: 'assistant', content: r.text }, { role: 'user', content: `Results:\n${out}\n\nNow continue with the student's request.` }]
    r = await o.askFn(msgs)
  }
  const writes = parseActions(r.text).filter(a => !isRead(a)), text = stripActions(r.text)
  const now = o.mode === 'auto' ? writes.filter(a => !needsConfirm(a)) : [], pending = writes.filter(a => !now.includes(a))
  const done = now.length ? applyRun(o.get, o.set, now, o.activeId, o.request) : { items: [] as string[], runId: undefined }
  return { result: r, text, info: { items: done.items, runId: done.runId, pending: pending.length ? pending : undefined } }
}
