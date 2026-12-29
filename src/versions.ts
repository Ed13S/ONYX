import type { Block, Note } from './types'
export interface Version { t: number; title: string; blocks: Block[] }
const K = 'onyx.versions.v1', MAX = 25, GAP = 5 * 60_000
const load = (): Record<string, Version[]> => { try { return JSON.parse(localStorage.getItem(K) || '{}') } catch { return {} } }
const save = (all: Record<string, Version[]>) => {
  for (let i = 0; i < 4; i++) {
    try { localStorage.setItem(K, JSON.stringify(all)); return } catch { for (const k in all) all[k] = all[k].slice(Math.ceil(all[k].length / 2)) }
  }
}
export const versionsOf = (id: string): Version[] => load()[id] || []
export function snapshot(n: Note, force = false) {
  const all = load(), list = all[n.id] || [], last = list[list.length - 1], blocks = JSON.stringify(n.blocks)
  if (last && JSON.stringify(last.blocks) === blocks && last.title === n.title) return
  if (last && !force && Date.now() - last.t < GAP) return
  list.push({ t: Date.now(), title: n.title, blocks: n.blocks }); all[n.id] = list.slice(-MAX); save(all)
}
export function forget(id: string) { const all = load(); delete all[id]; save(all) }
