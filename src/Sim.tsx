import { useState } from 'react'
import { Code2, Loader2, Maximize2, RotateCcw, Trash2, Wand2 } from 'lucide-react'
import { simDoc } from './diagram'
import { simTitle } from './store'
import { Modal } from './ui'

/** An AI-made simulation. Runs in a sandboxed iframe: scripts only, no network, no access to your notes. */
export function Sim({ html, onRemove, onTweak, compact }: { html: string; onRemove?: () => void; onTweak?: (instruction: string) => Promise<void>; compact?: boolean }) {
  const [full, setFull] = useState(false), [code, setCode] = useState(false), [tweak, setTweak] = useState(false), [q, setQ] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [run, setRun] = useState(0)
  const frame = (h: string | number) => <iframe key={run} title={simTitle(html)} sandbox="allow-scripts" srcDoc={simDoc(html)} style={{ height: h }} loading="lazy" />
  return (
    <div className={'sim ' + (compact ? 'compact' : '')}>
      <div className="sim-head"><b>{simTitle(html)}</b><span className="sim-tag">interactive</span>
        <button title="Restart" onClick={() => setRun(r => r + 1)}><RotateCcw size={14} /></button>
        {onTweak && <button title="Change it with AI" onClick={() => setTweak(t => !t)}><Wand2 size={14} /></button>}
        <button title="Full screen" onClick={() => setFull(true)}><Maximize2 size={14} /></button>
        <button title="View code" onClick={() => setCode(c => !c)}><Code2 size={14} /></button>
        {onRemove && <button title="Remove" onClick={onRemove}><Trash2 size={14} /></button>}</div>
      {tweak && onTweak && <form className="sim-tweak" onSubmit={async e => { e.preventDefault(); if (!q.trim() || busy) return; setBusy(true); setErr(''); try { await onTweak(q.trim()); setQ(''); setTweak(false) } catch (er) { setErr((er as Error).message) } setBusy(false) }}>
        <input autoFocus value={q} placeholder="e.g. add a slider for resistance, slow it down, show a graph" onChange={e => setQ(e.target.value)} />
        <button className="primary" disabled={busy || !q.trim()}>{busy ? <Loader2 size={14} className="spin" /> : 'Apply'}</button>{err && <small className="bad">{err}</small>}</form>}
      <div className="sim-frame">{frame(compact ? 300 : 400)}</div>
      {code && <pre className="sim-code"><code>{html}</code></pre>}
      {full && <Modal title={simTitle(html)} onClose={() => setFull(false)} wide>{frame('72vh')}</Modal>}
    </div>
  )
}
