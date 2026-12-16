import { useMemo, useState } from 'react'
import { ChevronRight, LayoutGrid } from 'lucide-react'
import type { MindMap, Note } from './types'
import { noteText } from './store'
import { NoteIcon, bySort } from './look'

const ago = (t: number) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' })

/** Every note as a card, grouped by where it lives. Click a card to open it; click a folder or notebook to look inside. */
export function Gallery({ notes, maps, parent, onParent, onOpen }: { notes: Note[]; maps: MindMap[]; parent: string | null; onParent: (id: string | null) => void; onOpen: (id: string) => void }) {
  const [flat, setFlat] = useState(false)
  const kids = useMemo(() => { const m = new Map<string, number>(); for (const n of notes) if (n.parentId) m.set(n.parentId, (m.get(n.parentId) || 0) + 1); return m }, [notes])
  const mapIcon = (n: Note) => { const m = maps.find(x => x.id === n.mapId) || maps.find(x => x.noteId === n.id); const r = m && (m.nodes.find(x => x.id === 'root') || m.nodes[0]); return r?.icon }
  const cur = parent ? notes.find(n => n.id === parent) : null
  const list = (flat ? notes : notes.filter(n => (n.parentId ?? null) === (cur ? cur.id : null) || (!cur && n.parentId && !notes.some(x => x.id === n.parentId)))).slice().sort(flat ? (a, b) => b.updatedAt - a.updatedAt : bySort)
  const trail: Note[] = []; { let c = cur; const seen = new Set<string>(); while (c && !seen.has(c.id)) { seen.add(c.id); trail.unshift(c); c = notes.find(x => x.id === c!.parentId) || null } }
  return <div className="scroll"><div className="page gallery">
    <div className="gal-head"><LayoutGrid size={18} />
      <div className="crumbs"><button onClick={() => onParent(null)}>All notes</button>{!flat && trail.map(t => <span key={t.id}><ChevronRight size={12} /><button onClick={() => onParent(t.id)}>{t.title || 'Untitled'}</button></span>)}</div>
      <label className="check"><input type="checkbox" checked={flat} onChange={e => setFlat(e.target.checked)} /> Show every note, newest first</label></div>
    <div className="gal-grid">{list.map(n => {
      const inside = kids.get(n.id) || 0, snip = noteText(n).replace(/\s+/g, ' ').trim().slice(0, 150), hasMap = !!n.mapId && maps.some(m => m.id === n.mapId)
      return <div key={n.id} className="gal-card" style={n.color ? { borderTopColor: n.color } : undefined} onClick={() => (inside && !flat && (n.folder || !snip)) ? onParent(n.id) : onOpen(n.id)}>
        <div className="gal-top"><NoteIcon n={n} size={20} icon={mapIcon(n)} /><b>{n.title || 'Untitled'}</b></div>
        <p>{snip || (n.folder ? 'Folder' : 'Empty note')}</p>
        <div className="gal-foot"><small>{ago(n.updatedAt)}</small>{hasMap && <small>map</small>}{n.aiDraft && <i className="draft">draft</i>}
          {inside > 0 && !flat && <button className="link" onClick={e => { e.stopPropagation(); onParent(n.id) }}>{inside} inside ›</button>}</div>
      </div>
    })}{!list.length && <p className="muted">Nothing in here yet.</p>}</div>
  </div></div>
}
