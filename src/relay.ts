import type { InboxItem } from './drive'

/** The MCP address looks like https://x.workers.dev/mcp/SECRET; the matching inbox is /inbox/SECRET. */
const inboxUrl = (mcp: string) => mcp.trim().replace(/\/mcp\//, '/inbox/')
export const validRelay = (u: string) => /^https:\/\/[^/]+\/mcp\/[^/\s]{12,}$/.test(u.trim())

/** Collects notes that cloud AIs (Claude.ai, ChatGPT) sent through the ONYX relay, then clears them from the relay. */
export async function pullRelay(mcpUrl: string, seen: string[]): Promise<InboxItem[]> {
  if (!validRelay(mcpUrl)) return []
  const base = inboxUrl(mcpUrl)
  const r = await fetch(base); if (!r.ok) throw new Error('Relay ' + r.status)
  const items: InboxItem[] = ((await r.json()).items || []).map((i: { id: string; name: string; text: string }) => ({ id: 'relay:' + i.id, name: i.name, text: i.text }))
  const old = items.filter(i => seen.includes(i.id))
  if (old.length) fetch(base, { method: 'POST', body: JSON.stringify({ ids: old.map(i => i.id.slice(6)) }) }).catch(() => {})
  return items.filter(i => !seen.includes(i.id))
}
export const ackRelay = (mcpUrl: string, items: InboxItem[]) => fetch(inboxUrl(mcpUrl), { method: 'POST', body: JSON.stringify({ ids: items.filter(i => i.id.startsWith('relay:')).map(i => i.id.slice(6)) }) }).catch(() => {})
export async function testRelay(mcpUrl: string): Promise<string> {
  if (!validRelay(mcpUrl)) return 'That does not look like an ONYX relay address (it should end in /mcp/ and your secret).'
  try { const r = await fetch(inboxUrl(mcpUrl)); return r.ok ? 'Connected. ONYX will collect notes sent by your AI.' : r.status === 404 ? 'The secret in the address does not match the Worker’s ONYX_SECRET.' : 'The relay answered with an error (' + r.status + ').' } catch { return 'Could not reach that address.' }
}

// ---- shared pages and ONYX's own AI service live on the same Worker
export const DEFAULT_RELAY = 'https://onyx.eddies1319.workers.dev'
/** Accepts the full address, or just the secret (the address of your own Worker is built in). */
export const normRelay = (v: string) => { v = v.trim(); return /^[A-Za-z0-9_-]{12,}$/.test(v) ? `${DEFAULT_RELAY}/mcp/${v}` : v }
export const relayBase = (mcp: string) => mcp.trim().replace(/\/mcp\/.*$/, '')
const relaySecret = (mcp: string) => mcp.trim().split('/mcp/')[1] || ''
export const aiUrl = (mcp: string) => `${relayBase(mcp)}/ai/${relaySecret(mcp)}`
export const shareUrl = (mcp: string, id: string) => `${relayBase(mcp)}/s/${id}`
export const CLOUD_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
export async function publishShare(mcp: string, p: { id?: string; title: string; markdown: string }): Promise<string> {
  const markdown = p.markdown.replace(/<details><summary>([\s\S]*?)<\/summary>\n?([\s\S]*?)\n?<\/details>/g, '**$1**\n\n$2')
  const r = await fetch(`${relayBase(mcp)}/share/${relaySecret(mcp)}`, { method: 'POST', body: JSON.stringify({ ...p, markdown }) })
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Relay ' + r.status)
  return j.id as string
}
export const unshare = (mcp: string, id: string) => fetch(`${relayBase(mcp)}/share/${relaySecret(mcp)}`, { method: 'POST', body: JSON.stringify({ remove: true, id }) })
