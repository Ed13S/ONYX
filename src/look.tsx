import { FileText, Folder } from 'lucide-react'
import { Ico, ICON_NAMES, iconMarkup, isGlyph } from './icons'
import { Modal } from './ui'
import type { Note } from './types'

export const COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899', '#9ca3af']
export const sortKey = (n: Note) => n.order ?? 1e13 + n.createdAt
export const bySort = (a: Note, b: Note) => sortKey(a) - sortKey(b)

/** A note's icon: its own (drawn or emoji), else folder / page. Tinted with its colour. */
export function NoteIcon({ n, size = 14, icon }: { n: Note; size?: number; icon?: string }) {
  const style = n.color ? { color: n.color } : undefined, ic = n.icon || icon
  if (ic && isGlyph(ic)) return <span style={{ fontSize: size, lineHeight: 1, width: size, textAlign: 'center' }}>{ic}</span>
  if (ic && iconMarkup(ic)) return <span style={style} className="ni"><svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: iconMarkup(ic)! }} /></span>
  return <span style={style} className="ni">{n.folder ? <Folder size={size} /> : <FileText size={size} />}</span>
}

const EMOJI = ['📘', '📗', '📙', '📕', '📓', '🧪', '⚡', '🔧', '💡', '🌊', '🧲', '🔬', '🧮', '📐', '🎯', '⭐']

export function StyleDialog({ note, onChange, onClose }: { note: Note; onChange: (p: { icon?: string; color?: string }) => void; onClose: () => void }) {
  return <Modal title={`Icon and colour: ${note.title || 'Untitled'}`} onClose={onClose}>
    <b className="small">Colour</b>
    <div className="swatches"><button className={'sw none ' + (!note.color ? 'on' : '')} title="No colour" onClick={() => onChange({ color: undefined })}>×</button>
      {COLORS.map(c => <button key={c} className={'sw ' + (note.color === c ? 'on' : '')} style={{ background: c }} onClick={() => onChange({ color: c })} />)}</div>
    <b className="small">Icon</b>
    <div className="icon-grid"><button className={!note.icon ? 'on' : ''} title="Default" onClick={() => onChange({ icon: undefined })}>{note.folder ? <Folder size={18} /> : <FileText size={18} />}</button>
      {ICON_NAMES.map(k => <button key={k} className={note.icon === 'lib:' + k ? 'on' : ''} title={k} onClick={() => onChange({ icon: 'lib:' + k })}><Ico name={k} size={18} /></button>)}
      {EMOJI.map(e => <button key={e} className={note.icon === e ? 'on' : ''} onClick={() => onChange({ icon: e })}>{e}</button>)}</div>
    <div className="rate"><button className="primary" onClick={onClose}>Done</button></div>
  </Modal>
}
