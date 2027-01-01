import { useEffect, useRef, useState } from 'react'
import { Eraser, Loader2, PenLine, Plus, Trash2, Type, Undo2 } from 'lucide-react'

interface Stroke { c: string; w: number; p: number[][] }   // p = [x, y, pressure]
const W = 1000
const COLORS = ['auto', '#e5484d', '#3b82f6', '#22a559', '#f59e0b']
const css = (c: string) => c === 'auto' ? (getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#e8e8ee') : c

function draw(g: CanvasRenderingContext2D, strokes: Stroke[], scale: number, forExport = false) {
  for (const s of strokes) {
    g.strokeStyle = forExport && s.c === 'auto' ? '#000' : css(s.c); g.fillStyle = g.strokeStyle; g.lineCap = g.lineJoin = 'round'
    if (s.p.length === 1) { g.beginPath(); g.arc(s.p[0][0] * scale, s.p[0][1] * scale, s.w * scale / 2, 0, 7); g.fill(); continue }
    for (let i = 1; i < s.p.length; i++) {
      const a = s.p[i - 1], b = s.p[i]; g.lineWidth = Math.max(0.8, s.w * (0.4 + (b[2] || 0.5)) * scale)
      g.beginPath(); g.moveTo(a[0] * scale, a[1] * scale); g.lineTo(b[0] * scale, b[1] * scale); g.stroke()
    }
  }
}
/** A white-background PNG of the drawing, ready to send to a vision AI or save. */
export function inkPng(strokes: Stroke[], h: number): string {
  const c = document.createElement('canvas'); c.width = W; c.height = h; const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, h); draw(g, strokes, 1, true); return c.toDataURL('image/png').split(',')[1]
}
const scroller = (el: HTMLElement | null) => { while (el && el !== document.body) { const o = getComputedStyle(el).overflowY; if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) return el; el = el.parentElement } return null }

/** Sketch / handwriting area. Apple Pencil (or mouse) draws; a finger scrolls unless "Finger draws" is on. */
export function Ink({ data, onData, onRemove, onToText }: {
  data?: Record<string, unknown>; onData: (d: Record<string, unknown>) => void; onRemove: () => void
  onToText: (png: string, removeDrawing: boolean) => Promise<void>
}) {
  const strokes = ((data?.strokes as Stroke[]) || []), h = (data?.h as number) || 380
  const ref = useRef<HTMLCanvasElement>(null), cur = useRef<Stroke | null>(null), live = useRef(strokes); live.current = strokes
  const [color, setColor] = useState('auto'), [size, setSize] = useState(3), [erase, setErase] = useState(false), [finger, setFinger] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const save = (s: Stroke[], hh = h) => onData({ ...data, strokes: s, h: hh })
  const paint = () => { const c = ref.current; if (!c) return; const g = c.getContext('2d')!, k = c.width / W; g.clearRect(0, 0, c.width, c.height); draw(g, cur.current ? [...live.current, cur.current] : live.current, k) }
  useEffect(() => {
    const c = ref.current!, fit = () => { const w = Math.round(c.clientWidth * (devicePixelRatio || 1)); if (c.width !== w) { c.width = w; c.height = Math.round(w * h / W) } paint() }
    fit(); const ro = new ResizeObserver(fit); ro.observe(c); return () => ro.disconnect()
  }, [h, strokes.length, data])
  const pt = (e: React.PointerEvent): number[] => { const r = ref.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * h, e.pointerType === 'pen' ? e.pressure : 0.5] }
  const last = useRef<{ y: number; sc: HTMLElement | null } | null>(null)
  const down = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && !finger) { last.current = { y: e.clientY, sc: scroller(ref.current) }; ref.current!.setPointerCapture(e.pointerId); return }
    e.preventDefault(); ref.current!.setPointerCapture(e.pointerId)
    if (erase) { cur.current = null; last.current = null; hit(e); return }
    cur.current = { c: color, w: size * (e.pointerType === 'pen' ? 1.4 : 1.1), p: [pt(e)] }; paint()
  }
  const hit = (e: React.PointerEvent) => { const [x, y] = pt(e), keep = live.current.filter(s => !s.p.some(q => Math.hypot(q[0] - x, q[1] - y) < 18)); if (keep.length !== live.current.length) { live.current = keep; paint(); eraseDirty.current = true } }
  const eraseDirty = useRef(false)
  const move = (e: React.PointerEvent) => {
    if (last.current) { const d = last.current.y - e.clientY; last.current.y = e.clientY; last.current.sc?.scrollBy(0, d); return }
    if (erase && e.buttons) return hit(e)
    if (!cur.current) return
    const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() || [e.nativeEvent]
    for (const ev of evs) cur.current.p.push(pt({ ...e, clientX: ev.clientX, clientY: ev.clientY, pointerType: e.pointerType, pressure: ev.pressure } as React.PointerEvent))
    paint()
  }
  const up = () => {
    last.current = null
    if (eraseDirty.current) { eraseDirty.current = false; save(live.current) }
    if (cur.current) { const s = [...live.current, cur.current]; cur.current = null; save(s) }
  }
  const convert = async (rm: boolean) => {
    if (!strokes.length) return setErr('Write something first.'); setBusy(true); setErr('')
    try { await onToText(inkPng(strokes, h), rm) } catch (e) { setErr((e as Error).message.replace('NO_PROVIDER', 'Add an AI provider in Settings first.')) } setBusy(false)
  }
  return <div className="ink">
    <div className="ink-bar">
      <button className={!erase ? 'on' : ''} title="Pen" onClick={() => setErase(false)}><PenLine size={15} /></button>
      <button className={erase ? 'on' : ''} title="Eraser (removes whole strokes)" onClick={() => setErase(true)}><Eraser size={15} /></button>
      {COLORS.map(c => <button key={c} className={'sw' + (color === c && !erase ? ' on' : '')} style={{ background: c === 'auto' ? 'var(--text)' : c }} onClick={() => { setColor(c); setErase(false) }} />)}
      <input type="range" min={1} max={10} value={size} onChange={e => setSize(+e.target.value)} title="Pen size" />
      <button title="Undo last stroke" onClick={() => save(strokes.slice(0, -1))}><Undo2 size={15} /></button>
      <button title="Clear" onClick={() => strokes.length && confirm('Clear this drawing?') && save([])}><Trash2 size={15} /></button>
      <label className="ink-f" title="Off: only the Pencil draws and a finger scrolls the page"><input type="checkbox" checked={finger} onChange={e => setFinger(e.target.checked)} /> Finger draws</label>
      <span style={{ flex: 1 }} />
      <button className="txt" disabled={busy} onClick={() => convert(false)} title="Read the handwriting and add it as typed text below">{busy ? <Loader2 size={14} className="spin" /> : <Type size={14} />} To text</button>
      <button className="txt" disabled={busy} onClick={() => convert(true)} title="Convert to text and delete the drawing">To text and remove</button>
      <button title="Remove this sketch block" onClick={onRemove}><Trash2 size={15} /></button>
    </div>
    <canvas ref={ref} className="ink-c" style={{ aspectRatio: `${W} / ${h}`, touchAction: 'none', WebkitTouchCallout: 'none', userSelect: 'none' }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
    <div className="ink-foot"><button onClick={() => save(strokes, h + 240)}><Plus size={13} /> More space</button>{err && <small className="bad">{err}</small>}</div>
  </div>
}
