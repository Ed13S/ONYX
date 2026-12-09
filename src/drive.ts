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

export const driveConnected = () => !!token && Date.now() < tokenExp

/** Opens the normal "Sign in with Google" popup. Needs only an OAuth Client ID (no billing). */
export async function signIn(clientId: string, interactive = true): Promise<void> {
  await loadGIS()
  await new Promise<void>((res, rej) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.file',
      prompt: interactive ? 'select_account' : '',
      callback: (r: { access_token?: string; expires_in?: number; error?: string }) => {
        if (r.error || !r.access_token) return rej(new Error(r.error || 'Sign-in cancelled'))
        token = r.access_token; tokenExp = Date.now() + (r.expires_in || 3600) * 1000 - 60000; res()
      },
      error_callback: (e: { type?: string }) => rej(new Error(e.type || 'Sign-in cancelled')),
    })
    client.requestAccessToken()
  })
}

const api = async (url: string, init: RequestInit = {}) => {
  const r = await fetch(url, { ...init, headers: { ...(init.headers || {}), authorization: 'Bearer ' + token } })
  if (!r.ok) throw new Error('Drive ' + r.status)
  return r
}

async function findOrCreateFolder(name: string): Promise<string> {
  const q = encodeURIComponent(`name='${name.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)
  const j = await (await api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`)).json()
  if (j.files?.[0]) return j.files[0].id
  const c = await (await api('https://www.googleapis.com/drive/v3/files', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder' }),
  })).json()
  return c.id
}

async function findVaultFile(folder: string): Promise<string | null> {
  const q = encodeURIComponent(`name='onyx-vault.json' and '${folder}' in parents and trashed=false`)
  const j = await (await api(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`)).json()
  return j.files?.[0]?.id || null
}

async function upload(folder: string, fileId: string | null, data: string) {
  const boundary = 'onyx' + Math.random().toString(36).slice(2)
  const meta = fileId ? {} : { name: 'onyx-vault.json', parents: [folder] }
  const body = `--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${data}\r\n--${boundary}--`
  const url = fileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart'
  await api(url, { method: fileId ? 'PATCH' : 'POST', headers: { 'content-type': 'multipart/related; boundary=' + boundary }, body })
}

export interface Conflict { id: string; mine: Note; theirs: Note }
export interface SyncResult { vault: Vault; conflicts: Conflict[]; changed: boolean }

const sameText = (a: Note, b: Note) => JSON.stringify([a.title, a.blocks]) === JSON.stringify([b.title, b.blocks])

/** Merges local + remote. "latest" keeps the newest edit and silently stores the older one in history. */
export function merge(local: Vault, remote: Vault, mode: 'latest' | 'diff', lastSync: number): { vault: Vault; conflicts: Conflict[] } {
  const notes = new Map(local.notes.map(n => [n.id, n]))
  const conflicts: Conflict[] = []
  for (const r of remote.notes) {
    const l = notes.get(r.id)
    if (!l) { notes.set(r.id, r); continue }
    if (sameText(l, r)) continue
    if (mode === 'diff' && l.updatedAt > lastSync && r.updatedAt > lastSync) { conflicts.push({ id: r.id, mine: l, theirs: r }); continue }
    if (r.updatedAt > l.updatedAt) { pushHistory(l); notes.set(r.id, r) } else pushHistory(r)
  }
  const maps = new Map(local.maps.map(m => [m.id, m]))
  for (const m of remote.maps) { const l = maps.get(m.id); if (!l || m.updatedAt > l.updatedAt) maps.set(m.id, m) }
  return { vault: { notes: [...notes.values()], maps: [...maps.values()], savedAt: Date.now() }, conflicts }
}

export async function syncVault(local: Vault, folderName: string, mode: 'latest' | 'diff', lastSync: number, clientId: string): Promise<SyncResult> {
  if (!driveConnected()) await signIn(clientId, false)
  const folder = await findOrCreateFolder(folderName || 'ONYX')
  const fileId = await findVaultFile(folder)
  let merged = local, conflicts: Conflict[] = []
  if (fileId) {
    const remote: Vault = await (await api(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`)).json()
    const m = merge(local, remote, mode, lastSync)
    merged = m.vault; conflicts = m.conflicts
  }
  await upload(folder, fileId, JSON.stringify(merged))
  return { vault: merged, conflicts, changed: JSON.stringify(merged.notes) !== JSON.stringify(local.notes) }
}
