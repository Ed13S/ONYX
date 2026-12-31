import type { Block, Note } from './types'
import { block } from './store'
import { relayBase } from './relay'

export interface CollabInfo { base: string; doc: string; token: string; rev: number; titleRev?: number }
const SYNCED = new Set(['p', 'h1', 'h2', 'h3', 'bullet', 'todo', 'callout', 'equation', 'toggle', 'sim', 'wire'])
export const syncable = (b: Block) => SYNCED.has(b.type) && JSON.stringify(b).length < 100000
const CLIENT = Math.random().toString(36).slice(2, 12)
const b64 = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64 = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))

interface Memo { blocks: Map<string, string>; order: string; title: string; pending: Map<string, Block> }
const memos = new Map<string, Memo>()
const memoOf = (id: string): Memo => { let m = memos.get(id); if (!m) memos.set(id, m = { blocks: new Map(), order: '[]', title: '', pending: new Map() }); return m }

const post = async (base: string, path: string, body: unknown) => {
  const r = await fetch(`${base}/collab/${path}`, { method: 'POST', body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error === 'denied' ? 'This shared note was stopped or the link changed.' : r.status === 404 && path.startsWith('new/') && j.error === 'not found' ? 'Your relay key is wrong, or the relay is out of date. In Cloudflare, redeploy the relay from GitHub, then try again.' : r.status === 404 || r.status === 405 ? 'Your relay is out of date. In Cloudflare, redeploy the relay from GitHub, then try again.' : j.error || 'Relay ' + r.status)
  return j
}
/** Links must open the public website, never the desktop app's private address. */
export const siteUrl = () => location.protocol === 'https:' ? location.origin + location.pathname : 'https://ed13s.github.io/ONYX/'
export const inviteLink = (c: CollabInfo) => `${siteUrl()}#join=${b64(JSON.stringify({ b: c.base, d: c.doc, t: c.token }))}`
export function parseInvite(hash: string): CollabInfo | null {
  const m = hash.match(/^#join=([A-Za-z0-9_-]+)$/); if (!m) return null
  try { const j = JSON.parse(unb64(m[1])); return /^https:\/\//.test(j.b) && j.d && j.t ? { base: j.b, doc: j.d, token: j.t, rev: 0 } : null } catch { return null }
}
/** Turns a note into a live shared note (the first person to do this owns the invite link). */
export async function startCollab(relayMcp: string, note: Note): Promise<CollabInfo> {
  const base = relayBase(relayMcp), secret = relayMcp.trim().split('/mcp/')[1]
  const blocks = note.blocks.filter(syncable), j = await post(base, 'new/' + secret, { title: note.title, blocks })
  const info: CollabInfo = { base, doc: j.doc, token: j.token, rev: blocks.length + 1, titleRev: blocks.length + 1 }
  const m = memoOf(note.id); m.blocks = new Map(blocks.map(b => [b.id, JSON.stringify(b)])); m.order = JSON.stringify(blocks.map(b => b.id)); m.title = note.title; m.pending.clear()
  return info
}
export const stopCollab = (info: CollabInfo) => post(info.base, info.doc, { token: info.token, remove: true }).catch(() => null)
/** For a note someone just joined: start from nothing so everything comes from the server. */
export function seedJoined(note: Note) { const m = memoOf(note.id); m.blocks = new Map(note.blocks.map(b => [b.id, JSON.stringify(b)])); m.order = JSON.stringify(note.blocks.map(b => b.id)); m.title = note.title }

/** One round trip: send what I changed, receive what others changed. Returns what to apply to the note. */
export async function syncOnce(note: Note, info: CollabInfo, busy: (id: string) => boolean): Promise<{ blocks: Block[]; title?: string; info: CollabInfo; peers: number } | null> {
  const m = memoOf(note.id), local = note.blocks.filter(syncable), byId = new Map(local.map(b => [b.id, b]))
  const upserts = local.filter(b => JSON.stringify(b) !== m.blocks.get(b.id)), deletes = [...m.blocks.keys()].filter(id => !byId.has(id))
  const ids = JSON.stringify(local.map(b => b.id)), sendOrder = ids !== m.order
  const res = await post(info.base, info.doc, { token: info.token, client: CLIENT, since: info.rev, upserts, deletes, order: sendOrder ? local.map(b => b.id) : undefined, title: note.title !== m.title ? note.title : undefined })
  for (const b of upserts) m.blocks.set(b.id, JSON.stringify(b)); for (const id of deletes) m.blocks.delete(id)
  const now = new Map(byId)
  // others' edits: take them unless I changed the same block since I last synced
  const incoming: Block[] = [...m.pending.values(), ...(res.changed as (Block & { r?: number })[]).map(({ r: _r, ...b }) => b as Block)]
  m.pending.clear()
  for (const rb of incoming) {
    const lb = now.get(rb.id), lj = lb ? JSON.stringify(lb) : undefined, mj = m.blocks.get(rb.id), rj = JSON.stringify(rb)
    if (lj === rj) { m.blocks.set(rb.id, rj); continue }
    if (lb && lj !== mj) continue                      // mine is newer, it goes up next round
    if (busy(rb.id)) { m.pending.set(rb.id, rb); continue }   // they're typing in it right now: wait
    now.set(rb.id, rb); m.blocks.set(rb.id, rj)
  }
  for (const id of res.deleted as string[]) { const lb = now.get(id); if (lb && JSON.stringify(lb) === m.blocks.get(id)) { now.delete(id); m.blocks.delete(id) } }
  const order = (res.order as string[]).filter(id => now.has(id) || m.pending.has(id))
  const merged: Block[] = order.map(id => now.get(id) || byId.get(id)).filter(Boolean) as Block[]
  const seen = new Set(order); for (const b of local) if (!seen.has(b.id) && now.has(b.id) && m.blocks.has(b.id) === false) merged.push(b)
  const extra = note.blocks.filter(b => !syncable(b)); const blocks = [...merged, ...extra]
  m.order = JSON.stringify(merged.filter(syncable).map(b => b.id))
  let title: string | undefined
  if (res.titleRev > (info.titleRev || 0) && (note.title === m.title || sendOrder === undefined)) { if (res.title !== note.title && note.title === m.title) title = res.title; m.title = res.title }
  else m.title = note.title
  return { blocks: blocks.length ? blocks : [block('p')], title, info: { ...info, rev: res.rev, titleRev: res.titleRev }, peers: res.peers }
}
