// A local "AI inbox" folder (File System Access API: Chrome, Edge, Arc, the desktop app).
// The ONYX MCP server writes .md files here; ONYX imports them as drafts. If this folder sits inside
// Google Drive for desktop, the same files also sync to the Drive inbox, so it works from iPad and Safari too.
import type { InboxItem } from './drive'

type Dir = FileSystemDirectoryHandle & { queryPermission?: (o: { mode: string }) => Promise<string>; requestPermission?: (o: { mode: string }) => Promise<string>; values: () => AsyncIterable<FileSystemHandle> }
const DB = 'onyx-inbox', KEY = 'folder'
const idb = () => new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
async function get(): Promise<Dir | null> { try { const d = await idb(); return await new Promise(res => { const q = d.transaction('kv').objectStore('kv').get(KEY); q.onsuccess = () => res((q.result as Dir) || null); q.onerror = () => res(null) }) } catch { return null } }
async function put(h: Dir | null) { const d = await idb(); await new Promise<void>(res => { const t = d.transaction('kv', 'readwrite'); h ? t.objectStore('kv').put(h, KEY) : t.objectStore('kv').delete(KEY); t.oncomplete = () => res() }) }

export const inboxSupported = () => typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function'
export async function pickInbox(): Promise<string> {
  const h = await (window as unknown as { showDirectoryPicker: (o: object) => Promise<Dir> }).showDirectoryPicker({ mode: 'read', id: 'onyx-inbox' })
  await put(h); return h.name
}
export async function unlinkInbox() { await put(null) }
export async function inboxStatus(): Promise<{ name: string; ok: boolean } | null> {
  const h = await get(); if (!h) return null
  return { name: h.name, ok: (await h.queryPermission?.({ mode: 'read' })) === 'granted' }
}
export async function allowInbox(): Promise<boolean> { const h = await get(); return !!h && (await h.requestPermission?.({ mode: 'read' })) === 'granted' }

/** New .md/.txt files since last time. `seen` ids look like "local:<name>:<modified>". */
export async function readInbox(seen: string[], ask = false): Promise<InboxItem[]> {
  const h = await get(); if (!h) return []
  let perm = await h.queryPermission?.({ mode: 'read' })
  if (perm !== 'granted' && ask) perm = await h.requestPermission?.({ mode: 'read' })
  if (perm !== 'granted') return []
  const out: InboxItem[] = []
  for await (const e of h.values()) {
    if (e.kind !== 'file' || !/\.(md|markdown|txt)$/i.test(e.name) || e.name === 'AGENTS.md') continue
    const f = await (e as FileSystemFileHandle).getFile(), id = `local:${e.name}:${f.lastModified}`
    if (seen.includes(id) || f.size > 400000) continue
    const text = await f.text(); if (text.trim()) out.push({ id, name: e.name, text })
    if (out.length >= 25) break
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}
