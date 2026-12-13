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
