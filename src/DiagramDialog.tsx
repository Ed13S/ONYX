import { useState } from 'react'
import { Download, Loader2, Network, Sparkles, Workflow, Image as Img, Play, Wrench } from 'lucide-react'
import type { MindMap, Note } from './types'
import { Modal } from './ui'
import { noteText } from './store'
import { genFlow, genMindmap, genSim, genSvg, planSims } from './diagram'
import { Sim } from './Sim'
import { aiReady } from './ai'
import type { Ask } from './Studio'
import type { Settings } from './types'

type Kind = 'mind' | 'flow' | 'svg' | 'topic' | 'sim' | 'tool'

export function DiagramDialog({ note, settings, ask, onClose, onMap, onSvg, onSim, onTopic, openSettings, initial }: {
  note: Note; settings: Settings; ask: Ask; onClose: () => void; onMap: (m: MindMap) => void; onSvg: (svg: string, name: string) => void; onSim: (items: { html: string; after?: string }[]) => void; initial?: Kind; onTopic: (topic: string, ctx: string) => Promise<void>; openSettings: () => void
}) {
  const [kind, setKind] = useState<Kind>(initial || 'svg')
  const [topic, setTopic] = useState(note.title && note.title !== 'Untitled' ? note.title : '')
  const [useNote, setUseNote] = useState(true)
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [svg, setSvg] = useState(''), [sims, setSims] = useState<{ html: string; after?: string; title?: string }[]>([]), [count, setCount] = useState(1), [prog, setProg] = useState('')
  const ready = aiReady(settings)

  const go = async () => {
    setBusy(true); setErr(''); setSvg(''); setSims([])
    const ctx = useNote ? noteText(note) : ''
    try {
      if (kind === 'tool') setSims([{ html: await genSim(ask, topic, '', true) }])
      else if (kind === 'sim') {
        setProg('Planning…'); const plan = await planSims(ask, topic, ctx, count), got: typeof sims = []
        for (let i = 0; i < plan.length; i++) {
          setProg(`Building ${i + 1} of ${plan.length}: ${plan[i].title}…`)
          try { got.push({ html: await genSim(ask, `${plan[i].title}. ${plan[i].brief}`, ctx), after: plan[i].after, title: plan[i].title }); setSims([...got]) } catch (e) { if (!got.length && i === plan.length - 1) throw e }
        }
        if (!got.length) throw new Error('The AI did not return a working simulation. Try a simpler description.')
      }
      else if (kind === 'svg') setSvg(await genSvg(ask, topic, ctx))
      else if (kind === 'topic') { await onTopic(topic, ctx); onClose() }
      else if (kind === 'mind') { onMap(await genMindmap(ask, topic, ctx, useNote ? note.id : undefined)); onClose() }
      else { onMap(await genFlow(ask, topic, ctx)); onClose() }
    } catch (e) { setErr((e as Error).message.replace('NO_PROVIDER', 'Add an AI key first.')) }
    setBusy(false); setProg('')
  }
  const opts: { k: Kind; icon: React.ReactNode; t: string; d: string }[] = [
    { k: 'svg', icon: <Img size={18} />, t: 'Illustration', d: 'A labelled drawing, like a circuit or cycle' },
    { k: 'sim', icon: <Play size={18} />, t: 'Simulation', d: 'An interactive animation with sliders you can play with' },
    { k: 'tool', icon: <Wrench size={18} />, t: 'Mini-tool', d: 'A calculator, timer, tracker or planner that remembers your data' },
    { k: 'flow', icon: <Workflow size={18} />, t: 'Flowchart', d: 'Steps and decisions with arrows' },
    { k: 'topic', icon: <Network size={18} />, t: 'Full topic', d: 'Mind map plus a written page for every node, all linked' },
    { k: 'mind', icon: <Network size={18} />, t: 'Mind map', d: 'Topic with branches, saved as a separate map' },
  ]
  return (
    <Modal title="AI diagram or simulation" onClose={onClose} wide>
      {!ready && <div className="err">Add an AI key to generate diagrams. <button className="link" onClick={() => { onClose(); openSettings() }}>Open settings</button></div>}
      <div className="kinds">{opts.map(o => <button key={o.k} className={'tile ' + (kind === o.k ? 'sel' : '')} onClick={() => setKind(o.k)}>{o.icon}<div><b>{o.t}</b><small>{o.d}</small></div></button>)}</div>
      <label className="field"><span>What should it show?</span><input autoFocus value={topic} placeholder="e.g. How a transistor works as a switch" onChange={e => setTopic(e.target.value)} onKeyDown={e => e.key === 'Enter' && topic.trim() && ready && go()} /></label>
      <label className="check"><input type="checkbox" checked={useNote} onChange={e => setUseNote(e.target.checked)} /> Use this note as source material</label>
      {err && <p className="bad">{err}</p>}
      {kind === 'sim' && <label className="field"><span>How many?</span><select value={count} onChange={e => setCount(+e.target.value)}>{[1, 2, 3, 4, 5].map(n => <option key={n}>{n}</option>)}</select><small className="muted">With more than one, the AI plans a different idea for each and puts each under the matching heading.</small></label>}
      {busy && prog && <p className="muted">{prog}</p>}
      {sims.map((s, i) => <div key={i}>{s.title && <b>{s.title}</b>}<Sim html={s.html} compact /></div>)}
      {svg && <figure className="svgfig big"><div dangerouslySetInnerHTML={{ __html: svg }} /></figure>}
      <div className="rate">
        {sims.length > 0 && <button onClick={() => { onSim(sims); onClose() }} className="primary">{sims.length > 1 ? `Add all ${sims.length} to note` : 'Add to note'}</button>}
        {svg && <>
          <button onClick={() => { onSvg(svg, topic || 'diagram'); onClose() }} className="primary">Add to note</button>
          <button onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); a.download = (topic || 'diagram') + '.svg'; a.click() }}><Download size={14} /> SVG</button>
        </>}
        <button className={svg || sims.length ? '' : 'primary'} disabled={busy || !topic.trim() || !ready} onClick={go}>{busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} {svg || sims.length ? 'Try again' : 'Generate'}</button>
      </div>
    </Modal>
  )
}

export function NewMapDialog({ notes, activeId, ready, onClose, onBlank, onFromNote, onAI }: {
  notes: Note[]; activeId: string; ready: boolean; onClose: () => void; onBlank: (title: string) => void; onFromNote: (id: string) => void; onAI: (topic: string) => Promise<void>
}) {
  const [title, setTitle] = useState(''), [from, setFrom] = useState(activeId), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  return (
    <Modal title="New mind map" onClose={onClose} className="small">
      <p className="muted">Make one map per subject. Maps are separate from notes, and any node can link to a note.</p>
      <label className="field"><span>Map name</span><input autoFocus value={title} placeholder="e.g. Systems Engineering" onChange={e => setTitle(e.target.value)} /></label>
      <button className="choice" disabled={!title.trim()} onClick={() => onBlank(title.trim())}><b>Blank map</b><small>Start with one centre node</small></button>
      <div className="choice-row"><select value={from} onChange={e => setFrom(e.target.value)}>{notes.map(n => <option key={n.id} value={n.id}>{n.title || 'Untitled'}</option>)}</select>
        <button className="btn" onClick={() => onFromNote(from)}>From this note</button></div>
      <button className="choice" disabled={!title.trim() || !ready || busy} onClick={async () => { setBusy(true); setErr(''); try { await onAI(title.trim()) } catch (e) { setErr((e as Error).message) } setBusy(false) }}>
        <b>{busy ? 'Generating…' : 'Generate with AI'}</b><small>{ready ? 'AI proposes branches for this subject' : 'Needs an AI key'}</small></button>
      {err && <p className="bad">{err}</p>}
    </Modal>
  )
}
