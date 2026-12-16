import { useEffect, useRef, useState } from 'react'
import { Code2, Loader2, Maximize2, RotateCcw, Trash2, Wand2 } from 'lucide-react'
import { simDoc } from './diagram'
import { simTitle } from './store'
import { Modal } from './ui'

/** An AI-made simulation. Runs in a sandboxed iframe: scripts only, no network, no access to your notes. */
export function Sim({ html, data, onData, onRemove, onTweak, compact }: { html: string; data?: Record<string, unknown>; onData?: (d: Record<string, unknown>) => void; onRemove?: () => void; onTweak?: (instruction: string) => Promise<void>; compact?: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null), live = useRef(data || {}), initial = useRef(data || {})
  useEffect(() => {
    const h = (e: MessageEvent) => { if (e.source !== ref.current?.contentWindow || !e.data?.onyx) return; live.current = { ...live.current, [String(e.data.k)]: e.data.v }; if (JSON.stringify(live.current).length < 100000) onData?.(live.current) }
    addEventListener('message', h); return () => removeEventListener('message', h)
  })
  const [full, setFull] = useState(false), [code, setCode] = useState(false), [tweak, setTweak] = useState(false), [q, setQ] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [run, setRun] = useState(0)
  const [fh, setFh] = useState(() => { try { return Math.min(1400, Math.max(200, Number(localStorage.getItem('onyx.simH')) || 0)) || 0 } catch { return 0 } })
  const grow = (e: React.PointerEvent, base: number) => {
    e.preventDefault(); const y0 = e.clientY; let h = base
    const mv = (ev: PointerEvent) => { h = Math.min(1400, Math.max(200, base + ev.clientY - y0)); setFh(h) }
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); try { localStorage.setItem('onyx.simH', String(h)) } catch { /* ignore */ } }
    addEventListener('pointermove', mv); addEventListener('pointerup', up)
  }
  const frame = (h: string | number) => <iframe ref={ref} key={run} title={simTitle(html)} sandbox="allow-scripts" srcDoc={simDoc(html, initial.current)} style={{ height: h }} loading="lazy" />
  return (
    <div className={'sim ' + (compact ? 'compact' : '')}>
      <div className="sim-head"><b>{simTitle(html)}</b><span className="sim-tag">{data && Object.keys(data).length ? 'saved' : 'interactive'}</span>
        <button title="Restart" onClick={() => setRun(r => r + 1)}><RotateCcw size={14} /></button>
        {onTweak && <button title="Change it with AI" onClick={() => setTweak(t => !t)}><Wand2 size={14} /></button>}
        <button title="Full screen" onClick={() => setFull(true)}><Maximize2 size={14} /></button>
        <button title="View code" onClick={() => setCode(c => !c)}><Code2 size={14} /></button>
        {onRemove && <button title="Remove" onClick={onRemove}><Trash2 size={14} /></button>}</div>
      {tweak && onTweak && <form className="sim-tweak" onSubmit={async e => { e.preventDefault(); if (!q.trim() || busy) return; setBusy(true); setErr(''); try { await onTweak(q.trim()); setQ(''); setTweak(false) } catch (er) { setErr((er as Error).message) } setBusy(false) }}>
        <input autoFocus value={q} placeholder="e.g. add a slider for resistance, slow it down, show a graph" onChange={e => setQ(e.target.value)} />
        <button className="primary" disabled={busy || !q.trim()}>{busy ? <Loader2 size={14} className="spin" /> : 'Apply'}</button>{err && <small className="bad">{err}</small>}</form>}
      <div className="sim-frame" style={{ height: fh || (compact ? 300 : 400) }}>{frame('100%')}</div>
      <div className="sim-grip" title="Drag to make this taller or shorter (double-click to reset)" onDoubleClick={() => { setFh(0); try { localStorage.removeItem('onyx.simH') } catch { /* ignore */ } }} onPointerDown={e => grow(e, fh || (compact ? 300 : 400))}><span /></div>
      {code && <pre className="sim-code"><code>{html}</code></pre>}
      {full && <Modal title={simTitle(html)} onClose={() => setFull(false)} wide>{frame('72vh')}</Modal>}
    </div>
  )
}
