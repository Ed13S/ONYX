import { useMemo, useState } from 'react'
import type { Block } from './types'
import { parseJSON } from './ai'
import { Modal } from './ui'

const MODES = {
  fix: ['Fix mistakes', 'Spelling, punctuation and grammar only. Uses Australian spelling.', 'Fix spelling, punctuation and grammar only, using Australian English spelling. Do not reword anything that is already correct.'],
  clarity: ['Improve expression', 'Clearer, tighter, less awkward wording. Same meaning.', 'Improve clarity and expression: remove wordiness, fix awkward or ambiguous phrasing, and fix any mistakes. Keep the meaning, facts, technical terms and Australian English spelling. Keep roughly the same length.'],
  formal: ['Make formal', 'Academic, exam-ready tone.', 'Rewrite in a clear, formal, academic tone suitable for study notes. Keep the meaning, facts and technical terms. Use Australian English spelling.'],
  simple: ['Simplify', 'Easier language for students.', 'Rewrite in simpler, friendlier language that a Year 10 student can follow. Keep every technical term and fact; do not remove content.'],
} as const
type Mode = keyof typeof MODES
interface Item { id: string; f: 'text' | 'body'; v: string }
interface Hit extends Item { nv: string; ok: boolean }

function diff(a: string, b: string) {
  const x = a.split(/(\s+)/), y = b.split(/(\s+)/), n = x.length, m = y.length
  if (n * m > 250000) return [{ t: 'del' as const, s: a }, { t: 'ins' as const, s: b }]
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const out: { t: 'same' | 'del' | 'ins'; s: string }[] = []; let i = 0, j = 0
  while (i < n && j < m) { if (x[i] === y[j]) { out.push({ t: 'same', s: x[i] }); i++; j++ } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ t: 'del', s: x[i++] }); else out.push({ t: 'ins', s: y[j++] }) }
  while (i < n) out.push({ t: 'del', s: x[i++] }); while (j < m) out.push({ t: 'ins', s: y[j++] })
  return out
}
const dollars = (s: string) => (s.match(/\$/g) || []).length

export function WritingFixDialog({ blocks, blockId, ask, onApply, onClose }: {
  blocks: Block[]; blockId?: string; ask: (system: string, msgs: { role: 'user'; content: string }[]) => Promise<{ text: string }>
  onApply: (changes: Map<string, string>) => void; onClose: () => void
}) {
  const [mode, setMode] = useState<Mode>('fix'), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [hits, setHits] = useState<Hit[] | null>(null)
  const items = useMemo(() => {
    const it: Item[] = []
    for (const b of blocks) {
      if (blockId && b.id !== blockId) continue
      if (['p', 'h1', 'h2', 'h3', 'bullet', 'todo', 'callout', 'toggle'].includes(b.type) && b.text.trim()) it.push({ id: b.id, f: 'text', v: b.text })
      if (b.type === 'toggle' && b.body?.trim()) it.push({ id: b.id, f: 'body', v: b.body })
    }
    return it
  }, [blocks, blockId])
  const run = async () => {
    setErr(''); const found: Hit[] = []
    try {
      for (let s = 0; s < items.length; s += 40) {
        setBusy(`Checking ${Math.min(s + 40, items.length)} of ${items.length}…`)
        const batch = items.slice(s, s + 40)
        const r = await ask(`You are a careful editor. ${MODES[mode][2]} Keep line breaks, the language, and any text between dollar signs ($...$) exactly as is. Reply with ONLY a JSON array of strings, the same length and order as the input.`, [{ role: 'user', content: JSON.stringify(batch.map(i => i.v)) }])
        const out = parseJSON<string[]>(r.text)
        if (!out || out.length !== batch.length) throw new Error('The AI sent back something unexpected. Try again.')
        batch.forEach((it, i) => { const nv = String(out[i]); if (nv.trim() && nv !== it.v && dollars(nv) === dollars(it.v) && nv.length < it.v.length * 3 + 40) found.push({ ...it, nv, ok: true }) })
      }
      setHits(found)
    } catch (e) { setErr((e as Error).message.replace('NO_PROVIDER', 'Add an AI provider in Settings first.')) }
    setBusy('')
  }
  const chosen = hits?.filter(h => h.ok) || []
  return <Modal title="Writing fixer" onClose={onClose} wide>
    {!hits ? <>
      <p className="muted">{blockId ? 'Checks the paragraph you picked.' : `Checks all ${items.length} passages in this note.`} You review every change before anything is applied.</p>
      <div className="wf-modes">{(Object.keys(MODES) as Mode[]).map(k => <button key={k} className={'choice' + (mode === k ? ' on' : '')} onClick={() => setMode(k)}><b>{MODES[k][0]}</b><small>{MODES[k][1]}</small></button>)}</div>
      {err && <p className="err">{err}</p>}
      <div className="row-between" style={{ marginTop: 12 }}><span className="muted small">{busy}</span><button className="btn primary" disabled={!!busy || !items.length} onClick={run}>{busy ? 'Working…' : items.length ? 'Check my writing' : 'Nothing to check'}</button></div>
    </> : !hits.length ? <p>No changes suggested. Your writing already looks good for “{MODES[mode][0]}”.</p> : <>
      <div className="row-between"><span className="muted small">{chosen.length} of {hits.length} changes selected</span>
        <span><button className="btn" onClick={() => setHits(hits.map(h => ({ ...h, ok: !chosen.length })))}>{chosen.length ? 'Select none' : 'Select all'}</button> <button className="btn primary" disabled={!chosen.length} onClick={() => { onApply(new Map(chosen.map(h => [h.id + h.f, h.nv]))); onClose() }}>Apply {chosen.length}</button></span></div>
      <div className="wf-list">{hits.map((h, i) => <label key={i} className={'wf-item' + (h.ok ? '' : ' off')}>
        <input type="checkbox" checked={h.ok} onChange={() => setHits(hits.map((x, k) => k === i ? { ...x, ok: !x.ok } : x))} />
        <span>{diff(h.v, h.nv).map((d, k) => d.t === 'same' ? d.s : d.t === 'del' ? <del key={k}>{d.s}</del> : <ins key={k}>{d.s}</ins>)}</span></label>)}</div>
    </>}
  </Modal>
}
