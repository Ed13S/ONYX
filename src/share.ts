import type { MindMap, Note } from './types'
import { getFile, putFile } from './attachments'
import { uid } from './store'

/** An .onyx file is plain JSON: notes, mind maps and their attached files, ready to send to a student. */
export interface OnyxFile { onyx: 1; title: string; exported: number; notes: Note[]; maps: MindMap[]; files: Record<string, { name: string; mime: string; data: string }> }

const toB64 = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(b) })
const fromB64 = (data: string, mime: string) => { const bin = atob(data), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: mime }) }

/** `rootIds` = a note and everything nested under it; undefined = the whole vault. */
export async function buildOnyx(all: { notes: Note[]; maps: MindMap[] }, title: string, rootIds?: string[]): Promise<{ file: OnyxFile; bytes: number }> {
  let notes = all.notes
  if (rootIds) {
    const keep = new Set(rootIds); let grew = true
    while (grew) { grew = false; for (const n of all.notes) if (n.parentId && keep.has(n.parentId) && !keep.has(n.id)) { keep.add(n.id); grew = true } }
    notes = all.notes.filter(n => keep.has(n.id))
  }
  const ids = new Set(notes.map(n => n.id)), mapIds = new Set(notes.map(n => n.mapId).filter(Boolean) as string[])
  const maps = all.maps.filter(m => mapIds.has(m.id) || (m.noteId && ids.has(m.noteId)))
  const files: OnyxFile['files'] = {}; let bytes = 0
  for (const n of notes) for (const b of n.blocks) if (b.file && !files[b.file.id]) {
    const blob = await getFile(b.file.id); if (!blob) continue
    files[b.file.id] = { name: b.file.name, mime: b.file.mime, data: await toB64(blob) }; bytes += blob.size
  }
  return { file: { onyx: 1, title, exported: Date.now(), notes, maps, files }, bytes }
}

export function downloadOnyx(f: OnyxFile) {
  const name = (f.title || 'notes').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 60) || 'notes'
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(f)], { type: 'application/octet-stream' })); a.download = `${name}.onyx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

export function parseOnyx(text: string): OnyxFile | null {
  try { const j = JSON.parse(text); return j && j.onyx === 1 && Array.isArray(j.notes) ? { ...j, maps: j.maps || [], files: j.files || {} } : null } catch { return null }
}

/** Gives everything fresh ids (so importing never overwrites your own notes) and restores attached files. */
export async function materialize(f: OnyxFile): Promise<{ notes: Note[]; maps: MindMap[] }> {
  const nid = new Map<string, string>(), mid = new Map<string, string>(), fid = new Map<string, string>()
  f.notes.forEach(n => nid.set(n.id, uid('n'))); f.maps.forEach(m => mid.set(m.id, uid('m')))
  for (const [old, v] of Object.entries(f.files)) { const id = uid('f'); fid.set(old, id); await putFile(id, fromB64(v.data, v.mime)) }
  const now = Date.now()
  const notes = f.notes.map(n => ({
    ...n, id: nid.get(n.id)!, parentId: n.parentId ? nid.get(n.parentId) ?? null : null, mapId: n.mapId ? mid.get(n.mapId) : undefined, updatedAt: now,
    tags: [...new Set([...(n.tags || []), 'imported'])],
    blocks: n.blocks.map(b => ({ ...b, id: uid('b'), ref: b.ref ? nid.get(b.ref) ?? b.ref : undefined, file: b.file ? { ...b.file, id: fid.get(b.file.id) || b.file.id } : undefined })),
  }))
  const maps = f.maps.map(m => ({ ...m, id: mid.get(m.id)!, noteId: m.noteId ? nid.get(m.noteId) : undefined, updatedAt: now, nodes: m.nodes.map(x => ({ ...x, noteId: x.noteId ? nid.get(x.noteId) : undefined })) }))
  return { notes, maps }
}
