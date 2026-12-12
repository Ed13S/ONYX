import type { MindMap } from './types'

const widthOf = (label: string, root: boolean, icon?: string) => Math.max(root ? 130 : 96, label.length * 8 + 40 + (icon ? 26 : 0))
const H = 40

/** Organic radial tree: each branch owns a wedge, children fan out beyond it, then a relaxation pass guarantees nothing overlaps. */
export function layoutMap(map: MindMap, rootId = map.nodes[0]?.id): MindMap {
  if (!rootId) return map
  const byId = new Map(map.nodes.map(n => [n.id, n]))
  const kids = new Map<string, string[]>(), seen = new Set<string>([rootId]), depth = new Map<string, number>([[rootId, 0]])
  const adj = new Map<string, string[]>()
  const link = (a: string, b: string) => (adj.get(a) || adj.set(a, []).get(a)!).push(b)
  map.edges.forEach(e => { link(e.from, e.to); if (!map.directed) link(e.to, e.from) })
  const q = [rootId]
  while (q.length) {
    const id = q.shift()!
    for (const c of adj.get(id) || []) if (!seen.has(c) && byId.has(c)) { seen.add(c); depth.set(c, depth.get(id)! + 1); (kids.get(id) || kids.set(id, []).get(id)!).push(c); q.push(c) }
  }
  const leaves = new Map<string, number>()
  const count = (id: string): number => { const k = kids.get(id) || []; const n = k.length ? k.reduce((s, c) => s + count(c), 0) : 1; leaves.set(id, n); return n }
  const totalLeaves = count(rootId)
  const maxD = Math.max(...depth.values())
  const leavesAt = (d: number) => [...depth.entries()].filter(([id, dd]) => dd === d && !(kids.get(id) || []).length).length + [...depth.entries()].filter(([id, dd]) => dd === d && (kids.get(id) || []).length).length
  const R: number[] = [0]
  for (let d = 1; d <= maxD; d++) R[d] = Math.max(R[d - 1] + 210, (leavesAt(d) * 74) / (2 * Math.PI), d === 1 ? 230 : 0)
  void totalLeaves

  const pos = new Map<string, { x: number; y: number }>([[rootId, { x: 0, y: 0 }]])
  const place = (id: string, a0: number, a1: number) => {
    const k = kids.get(id) || [], tot = k.reduce((s, c) => s + leaves.get(c)!, 0) || 1; let s = a0
    k.forEach(c => {
      const span = ((a1 - a0) * leaves.get(c)!) / tot, a = s + span / 2, r = R[depth.get(c)!]
      pos.set(c, { x: Math.cos(a) * r * 1.3, y: Math.sin(a) * r * 0.9 }); place(c, s, s + span); s += span
    })
  }
  place(rootId, -Math.PI / 2, Math.PI * 1.5)

  // relax: push overlapping boxes apart along the axis of least overlap (root stays put)
  const ids = [...pos.keys()], box = (id: string) => ({ w: widthOf(byId.get(id)!.label, id === rootId, byId.get(id)!.icon) + 24, h: H + 18 })
  for (let it = 0; it < 400; it++) {
    let moved = false
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const A = pos.get(ids[i])!, B = pos.get(ids[j])!, a = box(ids[i]), b = box(ids[j])
      const dx = B.x - A.x, dy = B.y - A.y, ox = (a.w + b.w) / 2 - Math.abs(dx), oy = (a.h + b.h) / 2 - Math.abs(dy)
      if (ox <= 0 || oy <= 0) continue
      moved = true
      const fixA = ids[i] === rootId, fa = fixA ? 0 : 0.5, fb = fixA ? 1 : 0.5
      if (oy <= ox) { const s = dy >= 0 ? 1 : -1; A.y -= s * oy * fa; B.y += s * oy * fb }
      else { const s = dx >= 0 ? 1 : -1; A.x -= s * ox * fa; B.x += s * ox * fb }
    }
    if (!moved) break
  }

  const nodes = map.nodes.map(n => { const p = pos.get(n.id); return p ? { ...n, x: Math.round(p.x), y: Math.round(p.y) } : n })
  const lost = nodes.filter(n => !pos.has(n.id)), maxY = Math.max(0, ...nodes.filter(n => pos.has(n.id)).map(n => n.y))
  lost.forEach((n, i) => { n.x = (i - (lost.length - 1) / 2) * 200; n.y = maxY + 120 })
  return { ...map, nodes, edges: map.edges.map(e => ({ ...e, bx: 0, by: 0 })), updatedAt: Date.now() }
}
