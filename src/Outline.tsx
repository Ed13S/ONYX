import { useMemo, useState, type ReactElement } from 'react'
import { ChevronDown, ChevronRight, Download, Folder, FileText, Network } from 'lucide-react'
import { Modal } from './ui'
import type { MindMap, Note } from './types'

const d = (t: number) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', year: '2-digit' })

/** The whole notebook as a tree: folders, notes, sub-notes, with dates, so you can see what's in it at a glance. */
export function Outline({ notes, maps, onOpen, onExport, onClose }: { notes: Note[]; maps: MindMap[]; onOpen: (id: string) => void; onExport: (id: string) => void; onClose: () => void }) {
  const kids = useMemo(() => { const m = new Map<string | null, Note[]>(); for (const n of notes) { const p = n.parentId && notes.some(x => x.id === n.parentId) ? n.parentId : null; (m.get(p) || m.set(p, []).get(p)!).push(n) } for (const l of m.values()) l.sort((a, b) => (b.folder ? 1 : 0) - (a.folder ? 1 : 0) || a.createdAt - b.createdAt); return m }, [notes])
  const count = (id: string): number => (kids.get(id) || []).reduce((t, c) => t + 1 + count(c.id), 0)
  const [shut, setShut] = useState<Record<string, boolean>>({})
  const row = (n: Note, depth: number): ReactElement => {
    const sub = kids.get(n.id) || [], isShut = shut[n.id], hasMap = !!n.mapId && maps.some(m => m.id === n.mapId)
    return <div key={n.id}>
      <div className="ol-row" style={{ paddingLeft: 6 + depth * 18 }}>
        <button className="ol-tw" onClick={() => setShut(s => ({ ...s, [n.id]: !s[n.id] }))} disabled={!sub.length}>{sub.length ? (isShut ? <ChevronRight size={13} /> : <ChevronDown size={13} />) : <span style={{ width: 13 }} />}</button>
        <button className="ol-name" onClick={() => { onOpen(n.id); onClose() }}>{n.folder ? <Folder size={14} /> : <FileText size={14} />}<span>{n.title || 'Untitled'}</span>{hasMap && <Network size={12} />}{n.aiDraft && <i className="draft">draft</i>}</button>
        <small className="muted">{sub.length ? `${count(n.id)} inside · ` : ''}{d(n.updatedAt)}</small>
        <button className="ol-ex" title="Export as .onyx" onClick={() => onExport(n.id)}><Download size={13} /></button>
      </div>
      {!isShut && sub.map(c => row(c, depth + 1))}
    </div>
  }
  const roots = kids.get(null) || []
  return <Modal title="Notebook outline" onClose={onClose} wide>
    <p className="muted small">{notes.length} notes · {roots.filter(n => n.folder).length} folders · {maps.length} mind maps. Click a note to open it. The arrow exports that note and everything inside it as a .onyx file.</p>
    <div className="row" style={{ gap: 6, margin: '8px 0 0' }}><button className="btn" onClick={() => setShut(Object.fromEntries(notes.filter(n => notes.some(c => c.parentId === n.id)).map(n => [n.id, true])))}>Collapse all</button><button className="btn" onClick={() => setShut({})}>Expand all</button></div>
    <div className="ol">{roots.length ? roots.map(n => row(n, 0)) : <p className="muted">Nothing here yet.</p>}</div>
  </Modal>
}
