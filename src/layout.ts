import type { MindMap } from './types'

const widthOf = (label: string, root: boolean, icon?: string) => Math.max(root ? 130 : 96, label.length * 8 + 40 + (icon ? 26 : 0))
const PITCH = 58   // vertical distance between rows (nodes are 40 tall)
const GAP = 64     // horizontal gap between columns

/** Two-sided tree layout: root in the middle, branches fan left and right, every node on its own row so nothing overlaps. */
export function layoutMap(map: MindMap, rootId = map.nodes[0]?.id): MindMap {
  if (!rootId) return map
  const byId = new Map(map.nodes.map(n => [n.id, n]))
  const kids = new Map<string, string[]>(), seen = new Set<string>([rootId]), depth = new Map<string, number>([[rootId, 0]])
  const adj = new Map<string, string[]>()
  map.edges.forEach(e => { (adj.get(e.from) || adj.set(e.from, []).get(e.from)!).push(e.to); if (!map.directed) (adj.get(e.to) || adj.set(e.to, []).get(e.to)!).push(e.from) })
  const q = [rootId]
  while (q.length) {
    const id = q.shift()!
    for (const c of adj.get(id) || []) if (!seen.has(c) && byId.has(c)) { seen.add(c); depth.set(c, depth.get(id)! + 1); (kids.get(id) || kids.set(id, []).get(id)!).push(c); q.push(c) }
  }
  const leaves = new Map<string, number>()
  const count = (id: string): number => { const k = kids.get(id) || []; const n = k.length ? k.reduce((s, c) => s + count(c), 0) : 1; leaves.set(id, n); return n }
  count(rootId)

  // column widths per depth
  const colW: number[] = []
  const w = (id: string) => widthOf(byId.get(id)!.label, id === rootId, byId.get(id)!.icon)
  depth.forEach((d, id) => { colW[d] = Math.max(colW[d] || 0, w(id)) })
  const colStart: number[] = [0]
  for (let d = 1; d < colW.length; d++) colStart[d] = d === 1 ? colW[0] / 2 + GAP : colStart[d - 1] + colW[d - 1] + GAP

  // split root's children into a right block and a left block with similar row counts
  const top = kids.get(rootId) || [], total = top.reduce((s, c) => s + leaves.get(c)!, 0)
  const right: string[] = [], left: string[] = []; let acc = 0
  top.forEach(c => { (acc < total / 2 ? right : left).push(c); acc += leaves.get(c)! })

  const pos = new Map<string, { x: number; y: number }>([[rootId, { x: 0, y: 0 }]])
  const place = (ids: string[], side: 1 | -1) => {
    let row = 0
    const go = (id: string): number => {
      const k = kids.get(id) || []
      let y: number
      if (!k.length) { y = row * PITCH; row++ } else { const ys = k.map(go); y = (ys[0] + ys[ys.length - 1]) / 2 }
      const d = depth.get(id)!, x = side * (colStart[d] + w(id) / 2 + (colW[d] - w(id)) * 0 )
      pos.set(id, { x, y }); return y
    }
    ids.forEach(go)
    const ys = ids.map(i => pos.get(i)!.y), mid = row ? ((row - 1) * PITCH) / 2 : 0
    void ys
    const shift = (id: string) => { const p = pos.get(id)!; p.y -= mid; (kids.get(id) || []).forEach(shift) }
    ids.forEach(shift)
  }
  place(right, 1); place(left, -1)

  const nodes = map.nodes.map(n => { const p = pos.get(n.id); return p ? { ...n, x: Math.round(p.x), y: Math.round(p.y) } : n })
  // anything unreachable from the root goes in a tidy row underneath
  const lost = nodes.filter(n => !pos.has(n.id)), maxY = Math.max(0, ...nodes.filter(n => pos.has(n.id)).map(n => n.y))
  lost.forEach((n, i) => { n.x = (i - (lost.length - 1) / 2) * 200; n.y = maxY + 120 })
  return { ...map, nodes, edges: map.edges.map(e => ({ ...e, bx: 0, by: 0 })), updatedAt: Date.now() }
}
