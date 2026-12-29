import { pushHistory } from './store'
import type { Note, Vault } from './types'

declare global { interface Window { google?: any } }

let token = ''
let tokenExp = 0
let gisLoading: Promise<void> | null = null

function loadGIS(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve()
  if (!gisLoading) gisLoading = new Promise((res, rej) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true
    s.onload = () => res(); s.onerror = () => { gisLoading = null; rej(new Error('Could not reach Google')) }
    document.head.appendChild(s)
  })
  return gisLoading
}

try { const t = JSON.parse(localStorage.getItem('onyx.tok') || 'null'); if (t && t.exp > Date.now()) { token = t.token; tokenExp = t.exp } } catch { /* ignore */ }
export const driveConnected = () => !!token && Date.now() < tokenExp

/** Opens the normal "Sign in with Google" popup. Needs only an OAuth Client ID (no billing). */
export const signOut = () => { token = ''; tokenExp = 0; longLogin = null; try { localStorage.removeItem('onyx.tok') } catch { /* ignore */ } }
let relayMcp = ''
export const setDriveRelay = (u?: string) => { relayMcp = u && /^https:\/\/[^/]+\/mcp\/[^/\s]{12,}$/.test(u.trim()) ? u.trim() : '' }
const gauthUrl = (p: string) => relayMcp.replace(/\/mcp\//, '/gauth/') + '/' + p
const setTok = (t: string, secs: number) => { token = t; tokenExp = Date.now() + (secs || 3600) * 1000 - 60000; try { localStorage.setItem('onyx.tok', JSON.stringify({ token, exp: tokenExp })) } catch { /* ignore */ } }
let longLogin: boolean | null = null
async function relayAuthReady(): Promise<boolean> {
  if (!relayMcp) return false
  if (longLogin !== null) return longLogin
  try { longLogin = !!(await (await fetch(gauthUrl('status'))).json()).enabled } catch { return false }
  return longLogin
}
/** Quietly gets a fresh Google token from the relay (which holds the long-lived refresh token). No popup. */
export async function reviveToken(clientId: string): Promise<boolean> {
  if (driveConnected()) return true
  if (!clientId || !(await relayAuthReady())) return false
  try {
    const r = await fetch(gauthUrl('refresh'), { method: 'POST', body: JSON.stringify({ client_id: clientId }) })
    if (!r.ok) return false
    const j = await r.json(); setTok(j.access_token, j.expires_in); return true
  } catch { return false }
}
export async function signIn(clientId: string, interactive = true, external = false, email = false): Promise<void> {
  await loadGIS()
  const scope = 'https://www.googleapis.com/auth/drive.file' + (external ? ' https://www.googleapis.com/auth/drive.readonly' : '') + (email ? ' https://www.googleapis.com/auth/gmail.send' : '')
  if (await relayAuthReady()) {
    await new Promise<void>((res, rej) => {
      const c = window.google.accounts.oauth2.initCodeClient({
        client_id: clientId, scope, ux_mode: 'popup',
        callback: async (r: { code?: string; error?: string }) => {
          if (r.error || !r.code) return rej(new Error(r.error || 'Sign-in cancelled'))
          try {
            const x = await fetch(gauthUrl('code'), { method: 'POST', body: JSON.stringify({ code: r.code, client_id: clientId }) })
            const j = await x.json(); if (!x.ok) throw new Error(j.error || 'Relay ' + x.status)
            setTok(j.access_token, j.expires_in); res()
          } catch (e) { rej(e as Error) }
        },
        error_callback: (e: { type?: string }) => rej(new Error(e.type || 'Sign-in cancelled')),
      })
      c.requestCode()
    }); return
  }
  await new Promise<void>((res, rej) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope,
      prompt: interactive ? 'select_account' : '',
      callback: (r: { access_token?: string; expires_in?: number; error?: string }) => {
        if (r.error || !r.access_token) return rej(new Error(r.error || 'Sign-in cancelled'))
        setTok(r.access_token, r.expires_in || 3600); res()
      },
      error_callback: (e: { type?: string }) => rej(new Error(e.type || 'Sign-in cancelled')),
    })
    client.requestAccessToken()
  })
}

let clientIdForRetry = ''
const api = async (url: string, init: RequestInit = {}, retried = false): Promise<Response> => {
  const r = await fetch(url, { ...init, headers: { ...(init.headers || {}), authorization: 'Bearer ' + token } })
  if (r.status === 401 && !retried) { token = ''; tokenExp = 0; if (await reviveToken(clientIdForRetry)) return api(url, init, true) }
  if (!r.ok) throw new Error('Drive ' + r.status)
  return r
}
// remembered between syncs so a sync is usually ONE small request (is the Drive copy still what I last saw?)
const cache: { key: string; folder: string; fileId: string; md5: string; hash: string } = { key: '', folder: '', fileId: '', md5: '', hash: '' }
const hashOf = (v: Vault) => { const s = JSON.stringify({ n: v.notes, m: v.maps, d: v.deleted }); let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return s.length + ':' + h }

async function findOrCreateFolder(name: string, parent?: string): Promise<string> {
  const q = encodeURIComponent(`name='${name.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false` + (parent ? ` and '${parent}' in parents` : ''))
  const j = await (await api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`)).json()
  if (j.files?.[0]) return j.files[0].id
  const c = await (await api('https://www.googleapis.com/drive/v3/files', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', ...(parent ? { parents: [parent] } : {}) }),
  })).json()
  return c.id
}

async function findNamed(folder: string, name: string): Promise<string | null> {
  const q = encodeURIComponent(`name='${name}' and '${folder}' in parents and trashed=false`)
  const j = await (await api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`)).json()
  return j.files?.[0]?.id || null
}

async function upload(folder: string, fileId: string | null, data: string, name = 'onyx-vault.json', mime = 'application/json'): Promise<{ id: string; md5: string }> {
  const boundary = 'onyx' + Math.random().toString(36).slice(2)
  const meta = fileId ? {} : { name, parents: [folder] }
  const body = `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n${data}\r\n--${boundary}--`
  const url = fileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart&fields=id,md5Checksum`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,md5Checksum'
  const r = await api(url, { method: fileId ? 'PATCH' : 'POST', headers: { 'content-type': 'multipart/related; boundary=' + boundary }, body })
  const j = await r.json().catch(() => ({})); return { id: j.id || fileId || '', md5: j.md5Checksum || '' }
}

export interface Conflict { id: string; mine: Note; theirs: Note }
export interface InboxItem { id: string; name: string; text: string }
export interface SyncResult { vault: Vault; conflicts: Conflict[]; changed: boolean; inbox: InboxItem[] }

const sameText = (a: Note, b: Note) => JSON.stringify([a.title, a.blocks]) === JSON.stringify([b.title, b.blocks])

/** Merges local + remote. "latest" keeps the newest edit and silently stores the older one in history. */
export function merge(local: Vault, remote: Vault, mode: 'latest' | 'diff', lastSync: number): { vault: Vault; conflicts: Conflict[] } {
  // tombstones: ids deleted on either side stay deleted unless edited after the delete
  const deleted: Record<string, number> = { ...(remote.deleted || {}) }
  for (const [k, t] of Object.entries(local.deleted || {})) deleted[k] = Math.max(deleted[k] || 0, t)
  const dead = (id: string, at: number) => (deleted[id] || 0) >= at
  const notes = new Map(local.notes.map(n => [n.id, n]))
  const conflicts: Conflict[] = []
  for (const r of remote.notes) {
    if (dead(r.id, r.updatedAt)) continue
    const l = notes.get(r.id)
    if (!l) { notes.set(r.id, r); continue }
    if (sameText(l, r)) continue
    if (mode === 'diff' && l.updatedAt > lastSync && r.updatedAt > lastSync) { conflicts.push({ id: r.id, mine: l, theirs: r }); continue }
    if (r.updatedAt > l.updatedAt) { pushHistory(l); notes.set(r.id, r) } else pushHistory(r)
  }
  const maps = new Map(local.maps.map(m => [m.id, m]))
  for (const m of remote.maps) { if (dead(m.id, m.updatedAt)) continue; const l = maps.get(m.id); if (!l || m.updatedAt > l.updatedAt) maps.set(m.id, m) }
  return { vault: { notes: [...notes.values()].filter(n => !dead(n.id, n.updatedAt)), maps: [...maps.values()].filter(m => !dead(m.id, m.updatedAt)), savedAt: Date.now(), deleted }, conflicts }
}

export async function syncVault(local: Vault, folderName: string, mode: 'latest' | 'diff', lastSync: number, clientId: string, external = false, seen: string[] = []): Promise<SyncResult> {
  clientIdForRetry = clientId
  if (!driveConnected() && !(await reviveToken(clientId))) await signIn(clientId, false, external)
  const key = (folderName || 'ONYX') + '|' + clientId
  if (cache.key !== key) Object.assign(cache, { key, folder: '', fileId: '', md5: '', hash: '' })
  const noInbox = !external
  try { return await doSync() } catch (e) { if (cache.fileId && /Drive 404/.test((e as Error).message)) { Object.assign(cache, { folder: '', fileId: '', md5: '', hash: '' }); return doSync() } throw e }
  async function doSync(): Promise<SyncResult> {
  const folder = cache.folder || (cache.folder = await findOrCreateFolder(folderName || 'ONYX'))
  const fileId = cache.fileId || (cache.fileId = (await findNamed(folder, 'onyx-vault.json')) || '')
  let merged = local, conflicts: Conflict[] = []
  const lh = hashOf(local); let same = false
  if (fileId) {
    const md5 = (await (await api(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=md5Checksum`)).json()).md5Checksum || ''
    same = !!md5 && md5 === cache.md5 && lh === cache.hash
    if (same && noInbox) return { vault: local, conflicts: [], changed: false, inbox: [] }
    if (!(md5 && md5 === cache.md5)) {
      const remote: Vault = await (await api(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`)).json()
      const m = merge(local, remote, mode, lastSync)
      merged = m.vault; conflicts = m.conflicts
    }
  }
  if (!same) {
    const up = await upload(folder, fileId || null, JSON.stringify(merged))
    cache.fileId = up.id; cache.md5 = up.md5; cache.hash = hashOf(merged)
  }
  let inbox: InboxItem[] = []
  if (external) { try { inbox = await pullInbox(folder, seen) } catch { /* inbox is best-effort */ } }
  return { vault: merged, conflicts, changed: JSON.stringify(merged.notes) !== JSON.stringify(local.notes), inbox }
  }
}

export const AGENTS_MD = `# ONYX: instructions for AI assistants

This Google Drive folder belongs to a student's ONYX notebook. To add notes, save files into the "ai-drafts" folder inside it.

Format
- A Markdown file (.md), or a Google Doc. One topic per file.
- Optional frontmatter at the very top:
  ---
  title: Transistors as switches
  tags: [electronics, exam]
  ---
- Structure with "# " (title), "## " (sections), "### " (subsections), "- " bullets and "1. " steps.
- Write maths with LaTeX between dollar signs: $V = I R$ inline, and $$ ... $$ on its own line for a displayed equation.
- Do not use HTML. Keep paragraphs short.

What happens next
ONYX imports each new file as a draft note the next time it syncs. The student reviews it before keeping it. Please never edit or delete onyx-vault.json.
`

async function pullInbox(folder: string, seen: string[]): Promise<InboxItem[]> {
  const ai = await findOrCreateFolder('ai-drafts', folder)
  if (!(await findNamed(folder, 'AGENTS.md'))) await upload(folder, null, AGENTS_MD, 'AGENTS.md', 'text/markdown')
  const q = encodeURIComponent(`'${ai}' in parents and trashed=false`)
  const list = (await (await api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,size)&pageSize=40`)).json()).files || []
  const out: InboxItem[] = []
  for (const f of list as { id: string; name: string; mimeType: string; size?: string }[]) {
    if (seen.includes(f.id) || out.length >= 15) continue
    try {
      let text = ''
      if (f.mimeType === 'application/vnd.google-apps.document') {
        let r = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}/export?mimeType=text/markdown`, { headers: { authorization: 'Bearer ' + token } })
        if (!r.ok) r = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}/export?mimeType=text/plain`, { headers: { authorization: 'Bearer ' + token } })
        if (!r.ok) continue; text = await r.text()
      } else if (/^text\//.test(f.mimeType) || /\.(md|markdown|txt)$/i.test(f.name)) {
        if (+(f.size || 0) > 400000) continue
        text = await (await api(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`)).text()
      } else continue
      if (text.trim()) out.push({ id: f.id, name: f.name, text })
    } catch { /* skip file */ }
  }
  return out
}

/** Email the user themselves (needs the gmail.send permission, opt-in). */
export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  if (!driveConnected()) throw new Error('Google isn’t connected right now')
  const b64 = (x: string) => btoa(unescape(encodeURIComponent(x)))
  const raw = b64(`To: ${to}\r\nSubject: =?UTF-8?B?${b64(subject)}?=\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${text}`).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ raw }) })
  if (!r.ok) throw new Error('Gmail ' + r.status + (r.status === 403 ? ' (enable the Gmail API in Google Cloud and allow email in ONYX settings)' : ''))
}
