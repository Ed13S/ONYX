/** Shows ⌘ on Mac/iPad and Ctrl elsewhere. */
export const isMac = typeof navigator !== 'undefined' && (/Mac|iPhone|iPad|iPod/i.test(navigator.platform || '') || (/Mac/i.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1))
export const keyLabel = (s: string) => isMac ? s.replace(/⌘\/Ctrl|Ctrl\/⌘|Cmd\/Ctrl|Ctrl\/Cmd/g, '⌘').replace(/Ctrl\s?\+/g, '⌘').replace(/Alt\s?\+/g, '⌥').replace(/Shift\s?\+/g, '⇧') : s.replace(/⌘\/Ctrl|Ctrl\/⌘|Cmd\/Ctrl|Ctrl\/Cmd/g, 'Ctrl').replace(/⌘/g, 'Ctrl+')
import { useEffect, useMemo, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { Search, X } from 'lucide-react'
import type { Note } from './types'

export interface MenuItem { label: string; icon?: ReactNode; onClick?: () => void; danger?: boolean; divider?: boolean; hint?: string }

export function ContextMenu({ x, y, items, close }: { x: number; y: number; items: MenuItem[]; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x, y })
  useEffect(() => {
    const r = ref.current?.getBoundingClientRect()
    if (r) setPos({ x: Math.min(x, innerWidth - r.width - 8), y: Math.min(y, innerHeight - r.height - 8) })
    const off = (e: Event) => { if (!ref.current?.contains(e.target as Node)) close() }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
    addEventListener('mousedown', off); addEventListener('keydown', key); addEventListener('scroll', close, true)
    return () => { removeEventListener('mousedown', off); removeEventListener('keydown', key); removeEventListener('scroll', close, true) }
  }, [])
  return (
    <div ref={ref} className="ctx" style={{ left: pos.x, top: pos.y }} onContextMenu={e => e.preventDefault()}>
      {items.map((it, i) => it.divider ? <hr key={i} /> :
        <button key={i} className={it.danger ? 'danger' : ''} onClick={() => { it.onClick?.(); close() }}>
          <span className="ic">{it.icon}</span><span>{it.label}</span>{it.hint && <kbd>{it.hint}</kbd>}
        </button>)}
    </div>
  )
}

import { Component } from 'react'
class Guard extends Component<{ children: ReactNode }, { err: string }> {
  state = { err: '' }
  static getDerivedStateFromError(e: unknown) { return { err: String((e as Error)?.stack || e).slice(0, 600) } }
  render() { return this.state.err ? <div className="guide open"><b>Something went wrong in this panel.</b><pre className="code">{this.state.err}</pre><p className="muted small">Please send this text to Claude.</p></div> : this.props.children }
}
export function Modal({ title, onClose, children, wide, className = '' }: { title?: string; onClose: () => void; children: ReactNode; wide?: boolean; className?: string }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [onClose])
  return (
    <div className="overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''} ${className}`}>
        <div className="modal-head">{title && <h2>{title}</h2>}<button className="icon" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
        <Guard>{children}</Guard>
      </div>
    </div>
  )
}

/** Searchable note chooser, used by link blocks and mind-map nodes. */
export function NotePicker({ notes, exclude, onPick, onCreate, placeholder = 'Search notes…' }: {
  notes: Note[]; exclude?: string; onPick: (n: Note) => void; onCreate?: (title: string) => void; placeholder?: string
}) {
  const [q, setQ] = useState('')
  const list = useMemo(() => notes.filter(n => n.id !== exclude && n.title.toLowerCase().includes(q.toLowerCase())).slice(0, 8), [notes, q, exclude])
  const exact = notes.some(n => n.title.toLowerCase() === q.trim().toLowerCase())
  return (
    <div className="picker">
      <div className="picker-search"><Search size={14} /><input autoFocus placeholder={placeholder} value={q} onChange={e => setQ(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { if (list[0] && (exact || !onCreate)) onPick(list[0]); else if (q.trim() && onCreate) onCreate(q.trim()) } }} /></div>
      {list.map(n => <button key={n.id} onClick={() => onPick(n)}>{n.title || 'Untitled'}</button>)}
      {onCreate && q.trim() && !exact && <button className="create" onClick={() => onCreate(q.trim())}>＋ Create “{q.trim()}”</button>}
      {!list.length && !q.trim() && <div className="empty">No other notes yet. Type a name to create one.</div>}
    </div>
  )
}

export const timeAgo = (t: number) => {
  const s = (Date.now() - t) / 1000
  if (s < 60) return 'Just now'
  if (s < 3600) return Math.floor(s / 60) + ' min ago'
  if (s < 86400) return Math.floor(s / 3600) + ' h ago'
  return new Date(t).toLocaleDateString()
}

/** Touch long-press -> context menu (iPad / phone have no right-click). */
export function useLongPress(cb: (x: number, y: number) => void, ms = 480) {
  const t = useRef<number | undefined>(undefined), p = useRef({ x: 0, y: 0 })
  const stop = () => { clearTimeout(t.current) }
  return {
    onTouchStart: (e: TouchEvent) => { const c = e.touches[0]; p.current = { x: c.clientX, y: c.clientY }; stop(); t.current = window.setTimeout(() => cb(p.current.x, p.current.y), ms) },
    onTouchMove: (e: TouchEvent) => { const c = e.touches[0]; if (Math.hypot(c.clientX - p.current.x, c.clientY - p.current.y) > 10) stop() },
    onTouchEnd: stop, onTouchCancel: stop,
  }
}
