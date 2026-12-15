import { useEffect, useRef, useState } from 'react'
import { FileText, Link2, LayoutDashboard, Maximize, Minus, Pencil, Plus, Sparkles, Trash2, GitBranchPlus, CornerDownRight, Loader2, MoveRight, Network, ArrowUpToLine } from 'lucide-react'
import type { MapEdge, MapNode, MindMap, Note } from './types'
import { uid } from './store'
import { ContextMenu, NotePicker } from './ui'
import { layoutMap } from './layout'
import { ICON_NAMES, Ico, iconMarkup, isGlyph } from './icons'

const COLORS = ['#7c8cff', '#4fd1a5', '#f5a65b', '#f06c9b', '#b794f4', '#9aa0a6']
const wOf = (n: MapNode, root: boolean) => Math.max(root ? 130 : 96, n.label.length * 8 + 40 + (n.icon ? 26 : 0))
const PERP = 0.18
const H = 40

interface Props {
  map: MindMap; notes: Note[]; ownerId?: string; aiOn: boolean
  onChange: (m: MindMap) => void
  onOpenNote: (id: string) => void
  onOpenMap?: (id: string) => void
  onSubmap?: (nodeLabel: string, noteId?: string) => string
  parentMap?: { id: string; title: string }
  onCreateNote: (title: string, parentNoteId: string) => Promise<Note>
  onExpand: (label: string, context: string) => Promise<string[]>
  onRegenerate?: () => Promise<void>
  onGenIcon?: (what: string) => Promise<string>
}

export function MapCanvas({ map, notes, ownerId, aiOn, onChange, onOpenNote, onOpenMap, onSubmap, parentMap, onCreateNote, onExpand, onRegenerate, onGenIcon }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const [view, setView] = useState({ x: 0, y: 0, k: 1 })
  const [sel, setSel] = useState<{ t: 'n' | 'e'; id: string } | null>(null)
  const [edit, setEdit] = useState<string | null>(null)
  const [picker, setPicker] = useState(false)
  const [iconPick, setIconPick] = useState(false), [iconQ, setIconQ] = useState(''), [iconBusy, setIconBusy] = useState(false), [iconErr, setIconErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [ctx, setCtx] = useState<{ x: number; y: number } | null>(null)
  const ptrs = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<null | { d: number; k: number; cx: number; cy: number; vx: number; vy: number }>(null)
  const drag = useRef<null | { kind: 'pan' | 'node' | 'edge'; id?: string; sx: number; sy: number; ox: number; oy: number; moved: boolean }>(null)
  const mapRef = useRef(map); mapRef.current = map
  const viewRef = useRef(view); viewRef.current = view

  const rootId = map.nodes[0]?.id
  const node = (id: string) => map.nodes.find(n => n.id === id)
  const colorOf = (id: string): string => {
    let cur = id, guard = 0
    while (guard++ < 50) {
      const n = node(cur); if (n?.color) return n.color
      const inc = map.edges.find(e => e.to === cur); if (!inc) return 'var(--accent)'
      if (inc.from === rootId) { const i = map.edges.filter(e => e.from === rootId).findIndex(e => e.to === cur); return COLORS[(i < 0 ? 0 : i) % COLORS.length] }
      cur = inc.from
    }
    return 'var(--accent)'
  }
  const curveOff = (a: MapNode, b: MapNode) => { const dx = b.x - a.x, dy = b.y - a.y; return { x: -dy * PERP, y: dx * PERP } }
  const selNode = sel?.t === 'n' ? node(sel.id) : undefined
  const commit = (nodes = map.nodes, edges = map.edges) => onChange({ ...map, nodes, edges, updatedAt: Date.now() })

  const fit = (m = mapRef.current) => {
    const el = svg.current; if (!el) return
    const r = el.getBoundingClientRect()
    if (!m.nodes.length) return setView({ x: r.width / 2, y: r.height / 2, k: 1 })
    const xs = m.nodes.flatMap(n => [n.x - wOf(n, false) / 2, n.x + wOf(n, false) / 2]), ys = m.nodes.flatMap(n => [n.y - H, n.y + H])
    const w = Math.max(...xs) - Math.min(...xs) + 120, h = Math.max(...ys) - Math.min(...ys) + 120
    const k = Math.min(1.4, r.width / w, r.height / h)
    setView({ k, x: r.width / 2 - ((Math.max(...xs) + Math.min(...xs)) / 2) * k, y: r.height / 2 - ((Math.max(...ys) + Math.min(...ys)) / 2) * k })
  }
  useEffect(() => { fit(); /* eslint-disable-next-line */ }, [map.id])

  useEffect(() => {
    const el = svg.current; if (!el) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect(), v = viewRef.current
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > Math.abs(e.deltaX) * 2) {
        const k = Math.min(2.5, Math.max(0.25, v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))))
        const px = e.clientX - r.left, py = e.clientY - r.top
        setView({ k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k })
      } else setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const world = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect(), v = viewRef.current
    return { x: (e.clientX - r.left - v.x) / v.k, y: (e.clientY - r.top - v.y) / v.k }
  }

  const down = (e: React.PointerEvent, kind: 'pan' | 'node' | 'edge', id?: string) => {
    e.stopPropagation()
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    const w = world(e)
    let ox = 0, oy = 0
    if (kind === 'node') { const n = node(id!)!; ox = n.x - w.x; oy = n.y - w.y }
    if (kind === 'edge') { const ed = mapRef.current.edges.find(x => x.id === id)!; ox = ed.bx; oy = ed.by }
    if (kind === 'pan') { ox = viewRef.current.x; oy = viewRef.current.y }
    drag.current = { kind, id, sx: e.clientX, sy: e.clientY, ox, oy, moved: false }
    if (kind === 'node') { setSel({ t: 'n', id: id! }); setPicker(false) }
    if (kind === 'edge') setSel({ t: 'e', id: id! })
    if (kind === 'pan') { setSel(null); setPicker(false); setIconPick(false); setEdit(null) }
  }
  const moveEv = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || pinch.current) return
    if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 3) d.moved = true
    const m = mapRef.current
    if (d.kind === 'pan') setView(v => ({ ...v, x: d.ox + e.clientX - d.sx, y: d.oy + e.clientY - d.sy }))
    else if (d.kind === 'node' && d.moved) { const w = world(e); onChange({ ...m, nodes: m.nodes.map(n => n.id === d.id ? { ...n, x: Math.round(w.x + d.ox), y: Math.round(w.y + d.oy) } : n), updatedAt: Date.now() }) }
    else if (d.kind === 'edge') {
      const ed = m.edges.find(x => x.id === d.id)!, a = m.nodes.find(n => n.id === ed.from)!, b = m.nodes.find(n => n.id === ed.to)!, w = world(e)
      const co = curveOff(a, b); onChange({ ...m, edges: m.edges.map(x => x.id === d.id ? { ...x, bx: Math.round(w.x - (a.x + b.x) / 2 - co.x / 2), by: Math.round(w.y - (a.y + b.y) / 2 - co.y / 2) } : x), updatedAt: Date.now() })
    }
  }
  const up = () => {
    const d = drag.current; drag.current = null
    if (d && d.kind === 'node' && !d.moved && !pinch.current) { const n = mapRef.current.nodes.find(x => x.id === d.id); if (n?.mapId && onOpenMap) { if (confirm(`Open the mind map “${n.label}”?`)) onOpenMap(n.mapId) } else if (n?.noteId && confirm(`Open the page “${n.label}”?`)) onOpenNote(n.noteId) }
  }

  const addNode = (label: string, x: number, y: number, parent?: string, noteId?: string): MapNode => {
    const n: MapNode = { id: uid('n'), label, x, y, ...(noteId ? { noteId } : {}), ...(parent ? { color: node(parent)?.color } : {}) }
    const e: MapEdge | null = parent ? { id: uid('e'), from: parent, to: n.id, bx: 0, by: 0 } : null
    commit([...map.nodes, n], e ? [...map.edges, e] : map.edges)
    return n
  }
  const childPos = (pid: string, i = 0, total = 1) => {
    const p = node(pid)!, inc = map.edges.find(e => e.to === pid), gp = inc && node(inc.from)
    const base = gp ? Math.atan2(p.y - gp.y, p.x - gp.x) : -Math.PI / 2 + map.edges.filter(e => e.from === pid).length * 0.9
    const spread = total > 1 ? (i - (total - 1) / 2) * 0.7 : map.edges.filter(e => e.from === pid).length % 2 ? 0.55 : -0.0
    const a = base + spread, r = 190
    return { x: Math.round(p.x + Math.cos(a) * r), y: Math.round(p.y + Math.sin(a) * r) }
  }
  const addChild = () => { if (!selNode) return; const pos = childPos(selNode.id); const n = addNode('New idea', pos.x, pos.y, selNode.id); setSel({ t: 'n', id: n.id }); setEdit(n.id) }
  const addSibling = () => {
    if (!selNode) return
    const inc = map.edges.find(e => e.to === selNode.id); if (!inc) return addChild()
    const pos = childPos(inc.from); const n = addNode('New idea', pos.x, pos.y, inc.from); setSel({ t: 'n', id: n.id }); setEdit(n.id)
  }
  const remove = () => {
    if (sel?.t === 'e') { commit(map.nodes, map.edges.filter(e => e.id !== sel.id)); setSel(null); return }
    if (!selNode || selNode.id === rootId) return
    const gone = new Set([selNode.id])
    commit(map.nodes.filter(n => !gone.has(n.id)), map.edges.filter(e => !gone.has(e.from) && !gone.has(e.to))); setSel(null)
  }
  const ancestorNote = (id: string): string => {
    let cur: string | undefined = id; const seen = new Set<string>()
    while (cur && !seen.has(cur)) {
      seen.add(cur)
      const inc: MapEdge | undefined = map.edges.find(e => e.to === cur); if (!inc) break
      const pn = node(inc.from); if (pn?.noteId) return pn.noteId
      cur = inc.from
    }
    return ownerId || ''
  }
  const openSub = () => {
    if (!selNode || !onSubmap) return
    if (selNode.mapId && onOpenMap) return onOpenMap(selNode.mapId)
    const id = onSubmap(selNode.label, selNode.noteId)
    onChange({ ...mapRef.current, nodes: mapRef.current.nodes.map(x => x.id === selNode.id ? { ...x, mapId: id } : x), updatedAt: Date.now() })
    onOpenMap?.(id)
  }
  const openPage = async () => {
    if (!selNode) return
    if (selNode.noteId) return onOpenNote(selNode.noteId)
    const n = await onCreateNote(selNode.label, ancestorNote(selNode.id))
    onChange({ ...mapRef.current, nodes: mapRef.current.nodes.map(x => x.id === selNode.id ? { ...x, noteId: n.id } : x), updatedAt: Date.now() })
    onOpenNote(n.id)
  }
  const expand = async () => {
    if (!selNode || busy) return; setBusy(true)
    try {
      const path: string[] = []; let cur: string | undefined = selNode.id
      while (cur) { path.unshift(node(cur)!.label); cur = map.edges.find(e => e.to === cur)?.from }
      const items = (await onExpand(selNode.label, path.join(' → '))).slice(0, 6)
      const nodes = [...map.nodes], edges = [...map.edges]
      items.forEach((label, i) => { const pos = childPos(selNode.id, i, items.length); const n: MapNode = { id: uid('n'), label, x: pos.x, y: pos.y, color: selNode.color }; nodes.push(n); edges.push({ id: uid('e'), from: selNode.id, to: n.id, bx: 0, by: 0 }) })
      commit(nodes, edges)
    } finally { setBusy(false) }
  }
  const layout = () => {
    const next = layoutMap(map, rootId)
    onChange(next); setTimeout(() => fit(next), 30)
  }

  const key = (e: React.KeyboardEvent) => {
    if (edit) return
    if (e.key === 'Tab') { e.preventDefault(); addChild() }
    else if (e.key === 'Enter') { e.preventDefault(); addSibling() }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove() }
    else if (e.key === 'F2' && selNode) setEdit(selNode.id)
  }

  const edgePath = (e: MapEdge) => {
    const a = node(e.from), b = node(e.to); if (!a || !b) return null
    const co = curveOff(a, b), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, cx = mx + co.x + e.bx * 2, cy = my + co.y + e.by * 2
    let ex = b.x, ey = b.y
    if (map.directed) {
      const dx = cx - b.x || 0.001, dy = cy - b.y || 0.001, hw = wOf(b, false) / 2 + 5, hh = H / 2 + 5
      const t = Math.min(hw / Math.abs(dx), hh / Math.abs(dy)); ex = b.x + dx * t; ey = b.y + dy * t
    }
    return { d: `M${a.x},${a.y} Q${cx},${cy} ${ex},${ey}`, hx: mx + co.x / 2 + e.bx, hy: my + co.y / 2 + e.by }
  }
  const empty = map.nodes.length <= 1

  return (
    <div className="mapwrap">
      <div className="map-tools">
        <div className="grp">
          <button onClick={addChild} disabled={!selNode} title="Tab"><GitBranchPlus size={15} /> Branch</button>
          <button onClick={addSibling} disabled={!selNode || selNode.id === rootId} title="Enter"><CornerDownRight size={15} /> Sibling</button>
          <button onClick={() => selNode && setEdit(selNode.id)} disabled={!selNode} title="F2 / double-click"><Pencil size={15} /> Rename</button>
          {onSubmap && <button onClick={openSub} disabled={!selNode} title='A mind map inside this node'><Network size={15} /> {selNode?.mapId ? 'Open sub-map' : 'Make sub-map'}</button>}
          {parentMap && onOpenMap && <button onClick={() => onOpenMap(parentMap.id)} title={parentMap.title}><ArrowUpToLine size={15} /> Up to “{parentMap.title.slice(0, 18)}”</button>}
          <button onClick={openPage} disabled={!selNode}><FileText size={15} /> {selNode?.noteId ? 'Open page' : 'Create page'}</button>
          <button onClick={() => setPicker(!picker)} disabled={!selNode}><Link2 size={15} /> Link note</button>
          <button onClick={() => setIconPick(!iconPick)} disabled={!selNode}><Ico name="diode" size={15} /> Icon</button>
          {aiOn && <button onClick={expand} disabled={!selNode || busy}>{busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} Expand</button>}
          <button className="danger" onClick={remove} disabled={!sel || selNode?.id === rootId}><Trash2 size={15} /></button>
        </div>
        {sel?.t === 'e' && <input className="edge-label" placeholder="Label this line…" value={map.edges.find(x => x.id === sel.id)?.label || ''} onChange={ev => commit(map.nodes, map.edges.map(x => x.id === sel.id ? { ...x, label: ev.target.value } : x))} />}
        {selNode && <div className="swatches">{COLORS.map(c => <button key={c} style={{ background: c, outline: selNode.color === c ? '2px solid #fff' : 'none' }} onClick={() => commit(map.nodes.map(n => n.id === selNode.id ? { ...n, color: c } : n))} />)}</div>}
        <div className="grp right">
          <button onClick={() => { const p = world({ clientX: svg.current!.getBoundingClientRect().left + 200, clientY: svg.current!.getBoundingClientRect().top + 120 }); const n = addNode('New idea', Math.round(p.x), Math.round(p.y)); setSel({ t: 'n', id: n.id }); setEdit(n.id) }}><Plus size={15} /> Idea</button>
          <button onClick={layout} title="Tidy layout"><LayoutDashboard size={15} /> Tidy</button>
          <button onClick={() => onChange({ ...map, directed: !map.directed, updatedAt: Date.now() })} className={map.directed ? 'on' : ''} title="Show arrows"><MoveRight size={15} /> Arrows</button>
          {onRegenerate && <button onClick={onRegenerate} title="Rebuild from note"><Sparkles size={15} /> Rebuild</button>}
          <button className="icon" onClick={() => setView(v => ({ ...v, k: Math.max(0.25, v.k / 1.2) }))}><Minus size={15} /></button>
          <button className="icon" onClick={() => setView(v => ({ ...v, k: Math.min(2.5, v.k * 1.2) }))}><Plus size={15} /></button>
          <button className="icon" onClick={() => fit()} title="Fit to screen"><Maximize size={15} /></button>
        </div>
      </div>
      {picker && selNode && (
        <div className="map-picker"><NotePicker notes={notes} placeholder="Link this node to a note…"
          onPick={n => { commit(map.nodes.map(x => x.id === selNode.id ? { ...x, noteId: n.id, label: x.label === 'New idea' ? n.title : x.label } : x)); setPicker(false) }}
          onCreate={async t => { const n = await onCreateNote(t, ancestorNote(selNode.id)); commit(map.nodes.map(x => x.id === selNode.id ? { ...x, noteId: n.id } : x)); setPicker(false) }} /></div>
      )}
      {iconPick && selNode && <div className="icon-grid">
        {ICON_NAMES.map(i => <button key={i} title={i} onClick={() => { commit(map.nodes.map(x => x.id === selNode.id ? { ...x, icon: 'lib:' + i } : x)); setIconPick(false) }}><Ico name={i} size={22} /></button>)}
        {onGenIcon && aiOn && <form className="icon-ai" onSubmit={async e => { e.preventDefault(); if (!iconQ.trim() || iconBusy) return; setIconBusy(true); setIconErr(''); try { const ic = await onGenIcon(iconQ.trim()); commit(map.nodes.map(x => x.id === selNode.id ? { ...x, icon: ic } : x)); setIconPick(false); setIconQ('') } catch (er) { setIconErr((er as Error).message) } setIconBusy(false) }}>
          <input value={iconQ} placeholder="Describe an icon to draw with AI…" onChange={e => setIconQ(e.target.value)} />
          <button className="primary" disabled={iconBusy || !iconQ.trim()}>{iconBusy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}</button>
          {iconErr && <small className="bad">{iconErr}</small>}</form>}
        <button className="clr" onClick={() => { commit(map.nodes.map(x => x.id === selNode.id ? { ...x, icon: undefined } : x)); setIconPick(false) }}>No icon</button></div>}
      <svg ref={svg} className="mapsvg" tabIndex={0} onKeyDown={key} onPointerMove={moveEv} onPointerUp={up} onPointerCancel={up}
        onPointerDownCapture={e => { ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; const r = svg.current!.getBoundingClientRect(), v = viewRef.current; pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), k: v.k, cx: (a.x + b.x) / 2 - r.left, cy: (a.y + b.y) / 2 - r.top, vx: v.x, vy: v.y }; drag.current = null } }}
        onPointerMoveCapture={e => { if (!ptrs.current.has(e.pointerId)) return; ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); const pc = pinch.current; if (pc && ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; const k = Math.min(2.5, Math.max(0.25, pc.k * Math.hypot(a.x - b.x, a.y - b.y) / pc.d)); setView({ k, x: pc.cx - ((pc.cx - pc.vx) / pc.k) * k, y: pc.cy - ((pc.cy - pc.vy) / pc.k) * k }) } }}
        onPointerUpCapture={e => { ptrs.current.delete(e.pointerId); if (ptrs.current.size < 2) pinch.current = null }}
        onPointerCancelCapture={e => { ptrs.current.delete(e.pointerId); pinch.current = null }}
        onPointerDown={e => down(e, 'pan')}
        onContextMenu={e => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY }) }}
        onDoubleClick={e => { if (e.target === svg.current) { const w = world(e); const n = addNode('New idea', Math.round(w.x), Math.round(w.y)); setSel({ t: 'n', id: n.id }); setEdit(n.id) } }}>
        <defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--accent)" /></marker><pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="var(--grid)" /></pattern></defs>
        <rect width="100%" height="100%" fill="url(#dots)" />
        <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
          {map.edges.map(e => { const p = edgePath(e); if (!p) return null; const on = sel?.t === 'e' && sel.id === e.id; const col = colorOf(e.to)
            return <g key={e.id}>
              <path d={p.d} className="edge-hit" onPointerDown={ev => down(ev, 'edge', e.id)} />
              <path d={p.d} className={'edge ' + (on ? 'on' : '')} style={{ stroke: col }} markerEnd={map.directed ? 'url(#arrow)' : undefined} />
              {e.label && <text x={p.hx} y={p.hy - 10} textAnchor="middle" className="elabel">{e.label}</text>}
              <circle cx={p.hx} cy={p.hy} r={on ? 7 : 5} style={{ stroke: col }} className={'handle ' + (on ? 'on' : '')} onPointerDown={ev => down(ev, 'edge', e.id)} onDoubleClick={ev => { ev.stopPropagation(); commit(map.nodes, map.edges.map(x => x.id === e.id ? { ...x, bx: 0, by: 0 } : x)) }}><title>Drag to bend · double-click to straighten</title></circle>
            </g> })}
          {map.nodes.map(n => {
            const root = n.id === rootId, w = wOf(n, root), on = sel?.t === 'n' && sel.id === n.id, col = root ? (n.color || 'var(--accent)') : colorOf(n.id)
            return (
              <g key={n.id} transform={`translate(${n.x},${n.y})`} className={'mnode ' + (on ? 'on' : '')} onPointerDown={e => down(e, 'node', n.id)}
                onDoubleClick={e => { e.stopPropagation(); setEdit(n.id) }}>
                <rect x={-w / 2} y={-H / 2} width={w} height={H} rx={root ? 20 : 12} style={{ fill: root || n.color ? col : 'var(--node)', stroke: on ? '#fff' : col }} className="nbox" />
                {edit === n.id
                  ? <foreignObject x={-w / 2} y={-H / 2} width={w} height={H}><input autoFocus className="node-input" defaultValue={n.label} onFocus={e => e.currentTarget.select()} onPointerDown={e => e.stopPropagation()}
                    onBlur={e => { const v = e.target.value.trim(); setEdit(null); if (v) commit(map.nodes.map(x => x.id === n.id ? { ...x, label: v } : x)); else if (n.label === 'New idea' && !root) { commit(map.nodes.filter(x => x.id !== n.id), map.edges.filter(x => x.from !== n.id && x.to !== n.id)) } }}
                    onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { (e.target as HTMLInputElement).value = n.label; (e.target as HTMLInputElement).blur() } }} /></foreignObject>
                  : <>{n.icon && (iconMarkup(n.icon)
                    ? <svg x={-w / 2 + 8} y={-11} width="22" height="22" viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ stroke: root || n.color ? '#fff' : col, pointerEvents: 'none' }} dangerouslySetInnerHTML={{ __html: iconMarkup(n.icon)! }} />
                    : isGlyph(n.icon) && <text x={-w / 2 + 20} dy="6" textAnchor="middle" className="nicon">{n.icon}</text>)}<text x={n.icon ? 12 : 0} textAnchor="middle" dy="5" className={'nlabel ' + (root || n.color ? 'light' : '')}>{n.label}</text></>}
                {n.noteId && <g transform={`translate(${w / 2 - 6},${-H / 2 + 2})`}><circle r="8" className="badge" /><text textAnchor="middle" dy="3.5" className="badge-t">↗</text></g>}
              </g>
            )
          })}
        </g>
      </svg>
      {empty && <div className="map-hint"><b>Build your map</b><span>Click a node, then <i>Branch</i> (or press Tab) to grow it. Drag nodes to move them, drag the dot on a line to bend it, and use <i>Create page</i> to turn any node into a note.</span></div>}
      {ctx && <ContextMenu x={ctx.x} y={ctx.y} close={() => setCtx(null)} items={[
        { label: 'Add idea here', icon: <Plus size={15} />, onClick: () => { const w = world({ clientX: ctx.x, clientY: ctx.y }); const n = addNode('New idea', Math.round(w.x), Math.round(w.y)); setSel({ t: 'n', id: n.id }); setEdit(n.id) } },
        { label: 'Branch from selected', icon: <GitBranchPlus size={15} />, onClick: addChild },
        { label: 'Tidy layout', icon: <LayoutDashboard size={15} />, onClick: layout },
        { label: 'Fit to screen', icon: <Maximize size={15} />, onClick: () => fit() },
        { divider: true, label: '' },
        { label: 'Delete selected', icon: <Trash2 size={15} />, danger: true, onClick: remove },
      ]} />}
    </div>
  )
}
