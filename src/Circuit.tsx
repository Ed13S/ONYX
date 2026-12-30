import { useEffect, useRef, useState } from 'react'
import { Download, Maximize2, Save, Trash2, Upload } from 'lucide-react'
import { Modal } from './ui'

export const WIRE_URL = 'https://ed13s.github.io/WireFrame/'
const wireSrc = (full: boolean) => { let u = ''; try { u = localStorage.getItem('onyx.wireUrl') || '' } catch { /* ignore */ } return (u || WIRE_URL) + (full ? '' : '?embed=1') }
const sameOrigin = (src: string) => { try { return new URL(src, location.href).origin === location.origin } catch { return false } }
const nameOf = (doc: string) => { try { return JSON.parse(doc)?.meta?.title || 'circuit' } catch { return 'circuit' } }

/** Browser-saved WireFrame projects (only readable when ONYX and WireFrame share a site, i.e. the web version). */
function browserProjects(): { id: string; name: string }[] {
  try { return JSON.parse(localStorage.getItem('wf_projects') || '[]').filter((p: { id: string }) => localStorage.getItem('wf_p_' + p.id)) } catch { return [] }
}

function Views({ frame }: { frame: React.RefObject<HTMLIFrameElement | null> }) {
  const [m, setM] = useState('sch')
  return <span className="wire-views">{VIEWS.map(([k, t]) => <button key={k} className={m === k ? 'on' : ''} onClick={() => { setM(k); setView(frame.current, k) }}>{t}</button>)}</span>
}

function Frame({ doc, full, frameRef, onLoaded }: { doc: string; full: boolean; frameRef: React.RefObject<HTMLIFrameElement | null>; onLoaded?: () => void }) {
  const src = wireSrc(full)
  useEffect(() => {
    let alive = true, tries = 0, done = false
    const tick = () => {
      if (!alive || done) return
      const w = frameRef.current?.contentWindow; if (!w) return
      if (sameOrigin(src)) {
        try { const A = (w as unknown as { App?: { importDoc?: (o: unknown) => void; doc?: unknown; fit?: () => void; fitContent?: () => void } }).App; if (A?.importDoc && A.doc) { A.importDoc(JSON.parse(doc)); A.fit?.(); setTimeout(() => A.fitContent?.(), 250); done = true; onLoaded?.(); return } } catch { /* not ready */ }
      } else w.postMessage({ type: 'onyx-wire-load', doc }, '*')
      if (++tries < 60) setTimeout(tick, 500)
    }
    const h = (e: MessageEvent) => { if (e.source === frameRef.current?.contentWindow && e.data?.type === 'onyx-wire-loaded') { done = true; onLoaded?.() } }
    addEventListener('message', h); const t = setTimeout(tick, 700)
    return () => { alive = false; clearTimeout(t); removeEventListener('message', h) }
  }, [doc, src])
  return <iframe ref={frameRef} title="WireFrame circuit" src={src} className="wire-frame" style={{ height: full ? "74vh" : 430 }} allow="clipboard-read; clipboard-write" />
}

/** Switches the embedded WireFrame between its views: sch (schematic), build (breadboard), 3d, pcb. */
async function setView(frame: HTMLIFrameElement | null, mode: string) {
  const w = frame?.contentWindow; if (!w) return
  if (sameOrigin(frame!.src)) { try { await (w as unknown as { App: { setMode: (m: string) => Promise<void> } }).App.setMode(mode) } catch { /* ignore */ } return }
  w.postMessage({ type: 'onyx-wire-mode', mode }, '*')
}
const VIEWS: [string, string][] = [['sch', 'Schematic'], ['build', 'Breadboard'], ['3d', '3D']]

/** Asks the embedded WireFrame for its current document. */
function exportFrom(frame: HTMLIFrameElement | null): Promise<string> {
  return new Promise((res, rej) => {
    const w = frame?.contentWindow; if (!w) return rej(new Error('The circuit is not open.'))
    if (sameOrigin(frame!.src)) { try { return res(JSON.stringify((w as unknown as { App: { exportDoc: () => unknown } }).App.exportDoc(), null, 1)) } catch (e) { return rej(e as Error) } }
    const t = setTimeout(() => { removeEventListener('message', h); rej(new Error('WireFrame did not answer. Check your internet connection.')) }, 5000)
    const h = (e: MessageEvent) => { if (e.source !== w || e.data?.type !== 'makespec-wire') return; clearTimeout(t); removeEventListener('message', h); e.data.error ? rej(new Error(e.data.error)) : res(e.data.text) }
    addEventListener('message', h); w.postMessage({ type: 'makespec-wire-request' }, '*')
  })
}

export function CircuitBlock({ data, onData, onRemove }: { data?: Record<string, unknown>; onData: (d: Record<string, unknown>) => void; onRemove: () => void }) {
  const doc = (data?.wire as string) || '', ref = useRef<HTMLIFrameElement>(null), fullRef = useRef<HTMLIFrameElement>(null)
  const [full, setFull] = useState(false), [msg, setMsg] = useState(''), [picking, setPicking] = useState(false), file = useRef<HTMLInputElement>(null)
  const load = (text: string) => {
    try { const o = JSON.parse(text); if (!o || !Array.isArray(o.parts)) throw 0; onData({ ...data, wire: text }); setMsg(''); setPicking(false) }
    catch { setMsg('That file is not a WireFrame (.wire) circuit.') }
  }
  const save = async (fr: HTMLIFrameElement | null, quiet = false) => { try { const t = await exportFrom(fr); if (t !== doc) onData({ ...data, wire: t }); if (!quiet) setMsg('Saved to this note.') } catch (e) { setMsg((e as Error).message) } }
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([doc], { type: 'application/json' })); a.download = nameOf(doc).replace(/[^\w -]+/g, '') + '.wire'; a.click() }
  const projects = picking ? browserProjects() : []
  if (!doc) return <div className="wire-empty" onDragOver={e => e.preventDefault()} onDrop={async e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) load(await f.text()) }}>
    <b>WireFrame circuit</b><p className="muted small">Drop a <code>.wire</code> file here, or:</p>
    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <button className="btn primary" onClick={() => file.current?.click()}><Upload size={14} /> Upload a .wire file</button>
      <button className="btn" onClick={() => setPicking(p => !p)}>From WireFrame in this browser</button>
      <button className="link" onClick={onRemove}>Cancel</button></div>
    <input ref={file} type="file" accept=".wire,.wireframe,.json,application/json" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) load(await f.text()); e.target.value = '' }} />
    {picking && (projects.length ? <div className="wire-list">{projects.map(p => <button key={p.id} className="btn" onClick={() => load(localStorage.getItem('wf_p_' + p.id) || '')}>{p.name}</button>)}</div>
      : <p className="muted small">No WireFrame projects were found in this browser. They are only visible in the web version of ONYX. On the desktop app, upload the .wire file instead (in WireFrame: save or export it, or download it from your Google projects).</p>)}
    {msg && <p className="err">{msg}</p>}
  </div>
  return <div className="wire">
    <div className="wire-bar"><b>{nameOf(doc)}</b><span className="muted small">WireFrame circuit</span><Views frame={ref} /><span style={{ flex: 1 }} />
      <button title="Save what you changed into this note" onClick={() => save(ref.current)}><Save size={14} /> Save</button>
      <button title="Open the full WireFrame editor to add or change parts" onClick={() => setFull(true)}><Maximize2 size={14} /> Edit</button>
      <button title="Download as a .wire file" onClick={download}><Download size={14} /></button>
      <button title="Replace with another .wire file" onClick={() => file.current?.click()}><Upload size={14} /></button>
      <button title="Remove" onClick={onRemove}><Trash2 size={14} /></button></div>
    <input ref={file} type="file" accept=".wire,.wireframe,.json,application/json" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) load(await f.text()); e.target.value = '' }} />
    <Frame doc={doc} full={false} frameRef={ref} />
    {msg && <small className="muted" style={{ padding: '0 8px' }}>{msg}</small>}
    {full && <Modal title={`Edit: ${nameOf(doc)}`} onClose={() => setFull(false)} wide>
      <div style={{ marginBottom: 6 }}><Views frame={fullRef} /></div>
      <Frame doc={doc} full frameRef={fullRef} />
      <div className="row-between" style={{ marginTop: 8 }}><span className="muted small">Add or change parts, then press Save to this note.</span>
        <span><button className="btn primary" onClick={async () => { await save(fullRef.current, true); setFull(false) }}>Save to this note</button></span></div></Modal>}
  </div>
}
