import { useRef, useState } from 'react'
import { Camera, ImagePlus, Loader2, X } from 'lucide-react'
import type { Msg } from './ai'
import { Modal } from './ui'
import { readImages, shrink, type FigMode, type Img, type ReadMode } from './vision'

const MODES: [ReadMode, string, string][] = [['handwriting', 'Handwritten', 'Exercise book, notebook, loose page'], ['page', 'Printed page', 'Textbook, worksheet'], ['board', 'Whiteboard', 'Board or poster']]

export function PhotoNotes({ ask, onDone, onClose, insert }: {
  ask: (system: string, msgs: Msg[]) => Promise<{ text: string }>; onDone: (title: string, markdown: string) => void; onClose: () => void; insert?: boolean
}) {
  const [imgs, setImgs] = useState<{ url: string; img: Img }[]>([]), [mode, setMode] = useState<ReadMode>('handwriting'), [tidy, setTidy] = useState(true), [fig, setFig] = useState<FigMode>('both'), [busy, setBusy] = useState(''), [err, setErr] = useState('')
  const cam = useRef<HTMLInputElement>(null), pick = useRef<HTMLInputElement>(null)
  const add = async (files: FileList | null) => {
    if (!files?.length) return; setBusy('Preparing photos…')
    try { const out: typeof imgs = []; for (const f of Array.from(files)) { const img = await shrink(f); out.push({ url: `data:${img.mime};base64,${img.data}`, img }) } setImgs(x => [...x, ...out]) } catch { setErr('Could not open that image.') }
    setBusy('')
  }
  const go = async () => {
    setErr(''); const list = imgs.map(i => i.img), parts: string[] = []
    try {
      for (let i = 0; i < list.length; i += 4) { setBusy(`Reading pages ${i + 1}–${Math.min(i + 4, list.length)} of ${list.length}…`); parts.push(await readImages(ask, list.slice(i, i + 4), mode, tidy, fig)) }
      const md = parts.join('\n\n'), h = md.match(/^#\s+(.+)$/m)
      onDone(h ? h[1].trim() : 'Photo notes ' + new Date().toLocaleDateString(), h ? md.replace(/^#\s+.+\n+/, '') : md); onClose()
    } catch (e) { setErr((e as Error).message.replace('NO_PROVIDER', 'Add an AI provider in Settings first (Gemini’s free key reads handwriting well).')); setBusy('') }
  }
  return <Modal title="Photos to notes" onClose={onClose} wide>
    <p className="muted">Take or choose photos of handwritten notes, a textbook page or a whiteboard. ONYX reads them and turns them into typed notes with equations. For a book, add the pages in order.</p>
    <div className="wf-modes">{MODES.map(([k, t, d]) => <button key={k} className={'choice' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}><b>{t}</b><small>{d}</small></button>)}</div>
    <div className="pn-thumbs">{imgs.map((i, n) => <div key={n} className="pn-t"><img src={i.url} alt={`Page ${n + 1}`} /><span>{n + 1}</span><button onClick={() => setImgs(imgs.filter((_, k) => k !== n))}><X size={12} /></button></div>)}</div>
    <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
      <button className="btn" onClick={() => cam.current?.click()}><Camera size={15} /> Take photo</button>
      <button className="btn" onClick={() => pick.current?.click()}><ImagePlus size={15} /> Choose photos</button>
      <select value={fig} onChange={e => setFig(e.target.value as FigMode)} title="Diagrams and figures"><option value="both">Diagrams: picture + redraw</option><option value="crop">Diagrams: cropped picture</option><option value="redraw">Diagrams: redraw clean</option><option value="none">Diagrams: skip</option></select>
      <label className="check" style={{ marginLeft: 'auto' }}><input type="checkbox" checked={tidy} onChange={e => setTidy(e.target.checked)} /> Tidy into study notes</label></div>
    <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={e => { add(e.target.files); e.target.value = '' }} />
    <input ref={pick} type="file" accept="image/*" multiple hidden onChange={e => { add(e.target.files); e.target.value = '' }} />
    {err && <p className="err">{err}</p>}
    <div className="row-between" style={{ marginTop: 12 }}><span className="muted small">{busy}</span>
      <button className="btn primary" disabled={!imgs.length || !!busy} onClick={go}>{busy.startsWith('Reading') ? <Loader2 size={14} className="spin" /> : null} {insert ? 'Add to this note' : 'Make notes'} ({imgs.length})</button></div>
  </Modal>
}
