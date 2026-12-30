import { useEffect, useMemo, useRef, useState } from 'react'
import { Clipboard, Download, FileDown, Printer, Search } from 'lucide-react'
import type { Block, Note, Vault } from './types'
import { block, blocksToText, noteToMarkdown, textToBlocks } from './store'
import type { Conflict } from './drive'
import { Modal, keyLabel } from './ui'
import { Md } from './Md'
import { inviteLink, startCollab, stopCollab } from './collab'
import { publishShare, shareUrl, unshare, validRelay } from './relay'

const save = (name: string, text: string, type = 'text/markdown') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click() }

export function ShareDialog({ note, vault, relayUrl, onShared, onCollab, onClose }: { note: Note; vault: Vault; relayUrl?: string; onShared: (id: string | undefined) => void; onCollab: (c: Note['collab']) => void; onClose: () => void }) {
  const [copied, setCopied] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [linkCopied, setLinkCopied] = useState(false)
  const ok = !!relayUrl && validRelay(relayUrl), link = ok && note.shareId ? shareUrl(relayUrl!, note.shareId) : ''
  const publish = async () => { setBusy(true); setErr(''); try { onShared(await publishShare(relayUrl!, { id: note.shareId, title: note.title || 'Untitled', markdown: blocksToText(note.blocks) })) } catch (e) { setErr((e as Error).message) } setBusy(false) }
  const [inv, setInv] = useState(false)
  const goLive = async () => { setBusy(true); setErr(''); try { onCollab(await startCollab(relayUrl!, note)) } catch (e) { setErr((e as Error).message) } setBusy(false) }
  const stopLive = async () => { if (!confirm('Stop live editing? Everyone keeps their own copy, but changes will no longer sync.')) return; setBusy(true); await stopCollab(note.collab!); onCollab(undefined); setBusy(false) }
  const stop = async () => { setBusy(true); try { await unshare(relayUrl!, note.shareId!) } catch { /* page may already be gone */ } onShared(undefined); setBusy(false) }
  const md = noteToMarkdown(note)
  const print = () => {
    const w = window.open('', '_blank'); if (!w) return
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    const body = note.blocks.map(b => b.type === 'h1' ? `<h1>${esc(b.text)}</h1>` : b.type === 'h2' ? `<h2>${esc(b.text)}</h2>` : b.type === 'equation' ? `<p class="eq">${esc(b.latex || '')}</p>` : b.type === 'toggle' ? `<p><b>${esc(b.text)}</b><br>${esc(b.body || '')}</p>` : b.type === 'bullet' ? `<li>${esc(b.text)}</li>` : `<p>${esc(b.text)}</p>`).join('')
    w.document.write(`<title>${esc(note.title)}</title><style>body{font:16px/1.6 Georgia,serif;max-width:720px;margin:40px auto}.eq{font-family:monospace;text-align:center}</style><h1>${esc(note.title)}</h1>${body}`); w.document.close(); w.print()
  }
  const opts = [
    { icon: <Clipboard size={18} />, t: copied ? 'Copied' : 'Copy as Markdown', d: 'Paste into any app', go: () => { navigator.clipboard.writeText(md); setCopied(true) } },
    { icon: <Download size={18} />, t: 'Download Markdown', d: 'Opens in Obsidian, Notion, VS Code', go: () => save((note.title || 'note') + '.md', md) },
    { icon: <Printer size={18} />, t: 'Print or save as PDF', d: 'Clean printable page', go: print },
    { icon: <FileDown size={18} />, t: 'Back up whole vault', d: 'Every note and map as one file', go: () => save('onyx-vault-backup.json', JSON.stringify(vault), 'application/json') },
  ]
  return <Modal title="Share or export" onClose={onClose} className="small">
    <div className="guide open" style={{ marginBottom: 6 }}><b>Share as a web page</b>
      {!ok ? <p className="muted small">Anyone with the link can read this note, no ONYX needed. Needs your ONYX relay: set it up in Settings, Outside AI.</p> : !link ? <>
        <p className="muted small">Makes a read-only page with a private link. Only people you send the link to can find it.</p>
        <button className="btn primary" disabled={busy} onClick={publish}>{busy ? 'Publishing…' : 'Create link'}</button></> : <>
        <div className="sharelink"><input readOnly value={link} onFocus={e => e.target.select()} /><button className="btn" onClick={() => { navigator.clipboard.writeText(link); setLinkCopied(true) }}>{linkCopied ? 'Copied' : 'Copy'}</button></div>
        <div className="row" style={{ gap: 8, marginTop: 8 }}><button className="btn" disabled={busy} onClick={publish}>{busy ? 'Updating…' : 'Update page with my latest edits'}</button><button className="btn" disabled={busy} onClick={stop}>Stop sharing</button></div></>}
      {err && <p className="err">{err}</p>}</div>
    <div className="guide open" style={{ marginBottom: 6 }}><b>Edit together (live)</b>
      {!ok ? <p className="muted small">Lets other people edit this note with you at the same time. Needs your ONYX relay: set it up in Settings, Outside AI.</p> : !note.collab ? <>
        <p className="muted small">Everyone with the invite link can read and edit this note, and sees changes within a couple of seconds. Each person needs ONYX (web or app). Text, equations, simulations and circuits sync; images, files, sketches and maps stay on your own copy.</p>
        <button className="btn primary" disabled={busy} onClick={goLive}>{busy ? 'Starting…' : 'Start live editing'}</button></> : <>
        <div className="sharelink"><input readOnly value={inviteLink(note.collab)} onFocus={e => e.target.select()} /><button className="btn" onClick={() => { navigator.clipboard.writeText(inviteLink(note.collab!)); setInv(true) }}>{inv ? 'Copied' : 'Copy invite'}</button></div>
        <p className="muted small">Anyone with this link can edit, so only send it to people you trust.</p>
        <button className="btn" disabled={busy} onClick={stopLive}>Stop live editing</button></>}</div>
    {opts.map(o => <button key={o.t} className="choice row" onClick={o.go}><span className="ic">{o.icon}</span><span><b>{o.t}</b><small>{o.d}</small></span></button>)}</Modal>
}

export function ManualDialog({ onClose }: { onClose: () => void }) {
  const [t, setT] = useState(''), [q, setQ] = useState('')
  useEffect(() => { fetch('./manual.md').then(r => r.text()).then(setT).catch(() => setT('The manual could not be loaded. It is also at github.com/Ed13S/ONYX (public/manual.md).')) }, [])
  const secs = useMemo(() => t.split(/\n(?=## )/), [t]), shown = q.trim() ? secs.filter(s => s.toLowerCase().includes(q.toLowerCase())) : secs
  return <Modal title="User manual" onClose={onClose} wide>
    <input autoFocus placeholder="Search the manual…" value={q} onChange={e => setQ(e.target.value)} style={{ width: '100%', marginBottom: 10 }} />
    <div style={{ maxHeight: '64vh', overflow: 'auto' }}>{shown.length ? <Md text={shown.join('\n\n')} /> : <p className="muted">Nothing matches “{q}”.</p>}</div>
  </Modal>
}

export function HelpDialog({ onClose, onManual }: { onClose: () => void; onManual?: () => void }) {
  const items: [string, string][] = [
    ['Write', 'Click and type. Press / on an empty line for equations, dropdowns, links, files and a mind map. # + space makes a heading.'],
    ['Equations', 'Add an equation block, click it, then pick fractions, powers, roots, matrices and symbols from the bar. You can also type on the touch keyboard.'],
    ['Links', 'Add a “Link to note” block, search for a note, or type a new name. ONYX asks if it belongs inside the current note or on its own, or can decide.'],
    ['Mind map', 'Open the Mind map tab. Drag nodes, drag the dot on a line to bend it, double-click empty space to add an idea, and “Create page” on a node to make its note.'],
    ['Study', 'The right panel teaches from your note, builds flashcards, summaries and a listenable podcast. Add an AI key in Settings for full answers.'],
    ['Everywhere', 'Right-click blocks, notes in the sidebar and the map for options. ⌘/Ctrl+K opens the command palette, ⌘/Ctrl+P switches notes.'],
  ]
  return <Modal title="How ONYX works" onClose={onClose}>{onManual && <button className="btn primary" style={{ marginBottom: 10 }} onClick={onManual}>Open the full user manual</button>}<div className="help">{items.map(([h, t]) => <div key={h}><b>{h}</b><p>{keyLabel(t)}</p></div>)}</div></Modal>
}

interface Cmd { label: string; hint?: string; run: () => void; group: string }
export function Palette({ mode, notes, commands, onOpen, onClose }: { mode: 'cmd' | 'switch'; notes: Note[]; commands: Cmd[]; onOpen: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState(''), [sel, setSel] = useState(0)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => ref.current?.focus(), [])
  const items = useMemo(() => {
    const ql = q.toLowerCase()
    const ns = notes.filter(n => n.title.toLowerCase().includes(ql) || (ql.length > 2 && blocksToText(n.blocks).toLowerCase().includes(ql))).slice(0, 8).map(n => ({ group: 'Notes', label: n.title || 'Untitled', run: () => onOpen(n.id) } as Cmd))
    const cs = mode === 'cmd' ? commands.filter(c => c.label.toLowerCase().includes(ql)) : []
    return [...cs, ...ns]
  }, [q, notes, commands, mode])
  const go = (c?: Cmd) => { if (!c) return; onClose(); setTimeout(c.run, 0) }
  return (
    <div className="overlay top" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="palette">
        <div className="pal-in"><Search size={16} /><input ref={ref} placeholder={mode === 'cmd' ? 'Search notes or type a command…' : 'Jump to a note…'} value={q}
          onChange={e => { setQ(e.target.value); setSel(0) }}
          onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setSel(Math.min(sel + 1, items.length - 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(Math.max(sel - 1, 0)) } else if (e.key === 'Enter') go(items[sel]); else if (e.key === 'Escape') onClose() }} /></div>
        <div className="pal-list">{items.map((c, i) => <button key={i} className={i === sel ? 'sel' : ''} onMouseEnter={() => setSel(i)} onClick={() => go(c)}><small>{c.group}</small><span>{c.label}</span>{c.hint && <kbd>{c.hint}</kbd>}</button>)}
          {!items.length && <div className="empty">Nothing found</div>}</div>
      </div>
    </div>
  )
}

export function ConflictDialog({ conflicts, onResolve, onClose }: { conflicts: Conflict[]; onResolve: (id: string, blocks: Block[], title: string) => void; onClose: () => void }) {
  const c = conflicts[0]
  const [manual, setManual] = useState<string | null>(null)
  useEffect(() => setManual(null), [c?.id])
  if (!c) return null
  const a = blocksToText(c.mine.blocks).split('\n'), b = blocksToText(c.theirs.blocks).split('\n')
  const aS = new Set(a), bS = new Set(b)
  const both = () => {
    const have = new Set(c.mine.blocks.map(x => x.text + (x.latex || '') + (x.body || '')))
    return [...c.mine.blocks, ...c.theirs.blocks.filter(x => !have.has(x.text + (x.latex || '') + (x.body || '')))]
  }
  const col = (lines: string[], other: Set<string>, h: string) => <div className="dcol"><h4>{h}</h4>{lines.map((l, i) => <div key={i} className={'dl ' + (l && !other.has(l) ? 'diff' : '')}>{l || ' '}</div>)}</div>
  return (
    <Modal title={`Conflict: ${c.mine.title || 'Untitled'}${conflicts.length > 1 ? ` (${conflicts.length} left)` : ''}`} onClose={onClose} wide>
      <p className="muted">This note changed on two devices. Highlighted lines differ.</p>
      {manual === null ? <div className="diff-grid">{col(a, bS, 'Mine (this device)')}{col(b, aS, 'Theirs (Google Drive)')}</div>
        : <textarea className="manual" value={manual} onChange={e => setManual(e.target.value)} />}
      <div className="rate">
        <button onClick={() => onResolve(c.id, c.mine.blocks, c.mine.title)}>Keep mine</button>
        <button onClick={() => onResolve(c.id, c.theirs.blocks, c.theirs.title)}>Keep theirs</button>
        <button onClick={() => onResolve(c.id, both(), c.mine.title)}>Keep both</button>
        {manual === null ? <button onClick={() => setManual(blocksToText(both()))}>Edit manually</button> : <button className="primary" onClick={() => onResolve(c.id, textToBlocks(manual), c.mine.title)}>Save edit</button>}
      </div>
    </Modal>
  )
}
void block
