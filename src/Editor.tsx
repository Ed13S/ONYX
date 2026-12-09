import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AlignLeft, ArrowDown, ArrowUp, CheckSquare, ChevronRight, Copy, FileUp, GripVertical, Heading1, Heading2, Link2, List, MessageSquareQuote,
  Network, Plus, Sigma, Trash2, ListCollapse, Download,
} from 'lucide-react'
import type { Block, BlockType, Note } from './types'
import { block } from './store'
import { ContextMenu, NotePicker, Modal, type MenuItem } from './ui'
import { EquationBlock } from './Equation'
import { delFile, fmtSize, getFile, putFile } from './attachments'
import { uid } from './store'

export type Placement = 'child' | 'independent' | 'auto'
interface Props {
  note: Note; notes: Note[]
  onChange: (blocks: Block[]) => void
  onTitle: (t: string) => void
  onOpenNote: (id: string) => void
  onCreateNote: (title: string, placement: Placement, parentId: string) => Promise<Note>
  onOpenMap: () => void
}

const TYPES: { type: BlockType; label: string; hint: string; icon: ReactNode; kw: string }[] = [
  { type: 'p', label: 'Text', hint: 'Plain paragraph', icon: <AlignLeft size={16} />, kw: 'text paragraph' },
  { type: 'h1', label: 'Heading', hint: 'Big section title', icon: <Heading1 size={16} />, kw: 'heading title h1' },
  { type: 'h2', label: 'Subheading', hint: 'Smaller title', icon: <Heading2 size={16} />, kw: 'subheading h2' },
  { type: 'bullet', label: 'Bullet list', hint: 'Simple list', icon: <List size={16} />, kw: 'bullet list' },
  { type: 'todo', label: 'To-do', hint: 'Tick-off checklist', icon: <CheckSquare size={16} />, kw: 'todo task check' },
  { type: 'callout', label: 'Callout', hint: 'Highlighted note', icon: <MessageSquareQuote size={16} />, kw: 'callout quote highlight' },
  { type: 'equation', label: 'Equation', hint: 'Fractions, powers, symbols', icon: <Sigma size={16} />, kw: 'equation math formula' },
  { type: 'toggle', label: 'Dropdown', hint: 'Hide an answer until clicked', icon: <ListCollapse size={16} />, kw: 'dropdown toggle collapse' },
  { type: 'link', label: 'Link to note', hint: 'Connect another note', icon: <Link2 size={16} />, kw: 'link note page' },
  { type: 'file', label: 'File', hint: 'Attach any file', icon: <FileUp size={16} />, kw: 'file attachment image pdf upload' },
  { type: 'map', label: 'Mind map', hint: 'Visual map of this note', icon: <Network size={16} />, kw: 'mind map diagram' },
]
const TEXTY: BlockType[] = ['p', 'h1', 'h2', 'bullet', 'todo', 'callout']

export function Editor(p: Props) {
  const { note, notes } = p
  const blocks = note.blocks
  const [focusId, setFocusId] = useState<string | null>(null)
  const [slash, setSlash] = useState<{ id: string; q: string; sel: number } | null>(null)
  const [ctx, setCtx] = useState<{ x: number; y: number; id: string } | null>(null)
  const [adder, setAdder] = useState<{ id: string; x: number; y: number } | null>(null)
  const [placing, setPlacing] = useState<{ id: string; title: string } | null>(null)
  const fileTarget = useRef<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!focusId) return
    const el = document.querySelector<HTMLElement>(`[data-bid="${focusId}"]`)
    el?.focus(); if (el instanceof HTMLTextAreaElement) el.setSelectionRange(el.value.length, el.value.length)
    setFocusId(null)
  }, [focusId, blocks])

  const set = (next: Block[]) => p.onChange(next)
  const patch = (id: string, d: Partial<Block>) => set(blocks.map(b => b.id === id ? { ...b, ...d } : b))
  const idx = (id: string) => blocks.findIndex(b => b.id === id)
  const insertAfter = (id: string, nb: Block) => { const i = idx(id); set([...blocks.slice(0, i + 1), nb, ...blocks.slice(i + 1)]); setFocusId(nb.id) }
  const remove = (id: string) => { const next = blocks.filter(b => b.id !== id); set(next.length ? next : [block('p')]) }
  const move = (id: string, d: -1 | 1) => { const i = idx(id), j = i + d; if (j < 0 || j >= blocks.length) return; const n = [...blocks];[n[i], n[j]] = [n[j], n[i]]; set(n) }

  const makeType = (id: string, type: BlockType) => {
    const b = blocks.find(x => x.id === id)!
    if (type === 'file') { fileTarget.current = id; fileInput.current?.click(); return }
    if (type === 'map') { p.onOpenMap(); patch(id, { type: 'map', text: '' }); return }
    const extra: Partial<Block> = type === 'equation' ? { latex: b.latex || '' } : type === 'toggle' ? { body: b.body || '', open: true } : {}
    const text = ['equation', 'link', 'map'].includes(type) ? '' : b.text
    patch(id, { type, text, ...extra }); setFocusId(id)
  }

  const addFiles = async (files: FileList | File[], afterId: string, replace = false) => {
    let after = afterId, cur = [...blocks]
    for (const f of Array.from(files)) {
      const fid = uid('f'); await putFile(fid, f)
      const nb = block('file', f.name, { file: { id: fid, name: f.name, mime: f.type, size: f.size } })
      const i = cur.findIndex(b => b.id === after)
      if (replace && cur[i] && !cur[i].text && cur[i].type === 'p') { cur[i] = { ...nb, id: cur[i].id }; replace = false }
      else cur = [...cur.slice(0, i + 1), nb, ...cur.slice(i + 1)]
      after = nb.id
    }
    set(cur)
  }

  const menuFor = (id: string): MenuItem[] => {
    const b = blocks.find(x => x.id === id)!
    return [
      ...TYPES.filter(t => t.type !== 'file' && t.type !== 'map' && t.type !== b.type).slice(0, 8).map(t => ({ label: 'Turn into ' + t.label.toLowerCase(), icon: t.icon, onClick: () => makeType(id, t.type) })),
      { divider: true, label: '' },
      { label: 'Move up', icon: <ArrowUp size={15} />, onClick: () => move(id, -1) },
      { label: 'Move down', icon: <ArrowDown size={15} />, onClick: () => move(id, 1) },
      { label: 'Duplicate', icon: <Copy size={15} />, onClick: () => insertAfter(id, { ...b, id: uid('b') }) },
      { divider: true, label: '' },
      { label: 'Delete block', icon: <Trash2 size={15} />, danger: true, onClick: () => remove(id) },
    ]
  }

  const slashItems = useMemo(() => !slash ? [] : TYPES.filter(t => (t.label + ' ' + t.kw).toLowerCase().includes(slash.q.toLowerCase())), [slash])
  const choose = (id: string, type: BlockType) => {
    const b = blocks.find(x => x.id === id)!
    setSlash(null)
    if (b.text.startsWith('/')) { patch(id, { text: '' }); setTimeout(() => makeType(id, type), 0) } else insertAfter(id, block(type))
  }

  const onText = (b: Block, v: string) => {
    const sc: [string, BlockType][] = [['# ', 'h1'], ['## ', 'h2'], ['- ', 'bullet'], ['* ', 'bullet'], ['[] ', 'todo'], ['> ', 'callout']]
    if (b.type === 'p') {
      const hit = sc.find(([k]) => v === k)
      if (hit) { patch(b.id, { type: hit[1], text: '' }); setSlash(null); return }
    }
    if (b.type === 'p' && v.startsWith('/') && !v.includes(' ')) setSlash({ id: b.id, q: v.slice(1), sel: 0 })
    else if (slash?.id === b.id) setSlash(null)
    patch(b.id, { text: v })
  }

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>, b: Block) => {
    const el = e.currentTarget, i = idx(b.id)
    if (slash?.id === b.id) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSlash({ ...slash, sel: Math.min(slash.sel + 1, slashItems.length - 1) }); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSlash({ ...slash, sel: Math.max(slash.sel - 1, 0) }); return }
      if (e.key === 'Escape') { setSlash(null); return }
      if (e.key === 'Enter') { e.preventDefault(); const it = slashItems[slash.sel]; if (it) choose(b.id, it.type); return }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (!b.text && (b.type === 'bullet' || b.type === 'todo')) { patch(b.id, { type: 'p' }); return }
      const pos = el.selectionStart, before = b.text.slice(0, pos), after = b.text.slice(el.selectionEnd)
      const nt: BlockType = b.type === 'bullet' || b.type === 'todo' ? b.type : 'p'
      const nb = block(nt, after)
      set([...blocks.slice(0, i), { ...b, text: before }, nb, ...blocks.slice(i + 1)]); setFocusId(nb.id)
    } else if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0) {
      if (b.type !== 'p') { e.preventDefault(); patch(b.id, { type: 'p' }) }
      else if (i > 0) {
        const prev = blocks[i - 1]
        e.preventDefault()
        if (TEXTY.includes(prev.type)) { set([...blocks.slice(0, i - 1), { ...prev, text: prev.text + b.text }, ...blocks.slice(i + 1)]); setFocusId(prev.id) }
        else if (!b.text) { remove(b.id) }
      }
    } else if (e.key === 'ArrowUp' && el.selectionStart === 0 && i > 0) { e.preventDefault(); setFocusId(blocks[i - 1].id) }
    else if (e.key === 'ArrowDown' && el.selectionStart === b.text.length && i < blocks.length - 1) { e.preventDefault(); setFocusId(blocks[i + 1].id) }
  }

  const bn = (n: number) => n // bullet counter placeholder
  void bn

  return (
    <div className="editor" onDragOver={e => e.preventDefault()}
      onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files, blocks[blocks.length - 1].id) } }}
      onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files, blocks[blocks.length - 1].id) } }}>
      <input ref={fileInput} type="file" multiple hidden onChange={async e => {
        const f = e.target.files; if (f?.length && fileTarget.current) await addFiles(f, fileTarget.current, true)
        e.target.value = ''; fileTarget.current = null
      }} />
      <input className="doc-title" placeholder="Untitled" value={note.title}
        onChange={e => p.onTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setFocusId(blocks[0].id) } }} />

      {blocks.map(b => (
        <div key={b.id} className={'blk blk-' + b.type} onContextMenu={e => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY, id: b.id }) }}>
          <div className="gutter">
            <button title="Add block below" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setAdder({ id: b.id, x: r.left, y: r.bottom + 4 }) }}><Plus size={15} /></button>
            <button title="Drag or click for options" onClick={e => setCtx({ x: e.clientX, y: e.clientY, id: b.id })}><GripVertical size={15} /></button>
          </div>
          <div className="blk-body">
            {TEXTY.includes(b.type) && (
              <div className="row">
                {b.type === 'bullet' && <span className="dot">•</span>}
                {b.type === 'todo' && <input type="checkbox" checked={!!b.done} onChange={e => patch(b.id, { done: e.target.checked })} />}
                <Auto b={b} placeholder={b.type === 'h1' ? 'Heading' : b.type === 'h2' ? 'Subheading' : blocks.length === 1 && !b.text ? 'Type here, or press / for blocks…' : ''}
                  onChange={v => onText(b, v)} onKeyDown={e => onKey(e, b)} />
              </div>
            )}
            {b.type === 'equation' && <EquationBlock latex={b.latex || ''} onChange={l => patch(b.id, { latex: l })} />}
            {b.type === 'toggle' && (
              <div className="toggle">
                <div className="toggle-head">
                  <button onClick={() => patch(b.id, { open: !b.open })} aria-label="Expand"><ChevronRight size={16} style={{ transform: b.open ? 'rotate(90deg)' : 'none' }} /></button>
                  <input data-bid={b.id} placeholder="Dropdown title (question or term)" value={b.text} onChange={e => patch(b.id, { text: e.target.value })} />
                </div>
                {b.open && <Auto b={{ ...b, text: b.body || '' }} placeholder="Hidden content (answer, definition, steps)…" onChange={v => patch(b.id, { body: v })} onKeyDown={() => { }} cls="toggle-body" />}
              </div>
            )}
            {b.type === 'link' && (b.ref
              ? <LinkCard note={notes.find(n => n.id === b.ref)} onOpen={() => p.onOpenNote(b.ref!)} onUnlink={() => patch(b.id, { ref: undefined, text: '' })} />
              : <div className="link-new"><div className="lbl">Link to a note</div>
                <NotePicker notes={notes} exclude={note.id} placeholder="Search or type a new note name…"
                  onPick={n => patch(b.id, { ref: n.id, text: n.title })}
                  onCreate={t => setPlacing({ id: b.id, title: t })} /></div>)}
            {b.type === 'file' && b.file && <FilePreview b={b} onRemove={() => { delFile(b.file!.id); remove(b.id) }} />}
            {b.type === 'map' && (
              <button className="map-card" onClick={p.onOpenMap}><Network size={18} /><div><b>Mind map of “{note.title || 'Untitled'}”</b><small>Open the interactive canvas</small></div><ChevronRight size={16} /></button>
            )}
          </div>
        </div>
      ))}
      <div className="tail" onClick={() => { const last = blocks[blocks.length - 1]; if (last.text || last.type !== 'p') insertAfter(last.id, block('p')); else setFocusId(last.id) }} />

      {slash && slashItems.length > 0 && (
        <div className="slash" style={slashPos(slash.id)}>
          {slashItems.map((t, i) => (
            <button key={t.type} className={i === slash.sel ? 'sel' : ''} onMouseDown={e => { e.preventDefault(); choose(slash.id, t.type) }}>
              <span className="ic">{t.icon}</span><span><b>{t.label}</b><small>{t.hint}</small></span>
            </button>
          ))}
        </div>
      )}
      {adder && (
        <ContextMenu x={adder.x} y={adder.y} close={() => setAdder(null)}
          items={TYPES.map(t => ({ label: t.label, icon: t.icon, onClick: () => { const nb = block(t.type === 'file' || t.type === 'map' ? 'p' : t.type, '', t.type === 'toggle' ? { open: true, body: '' } : t.type === 'equation' ? { latex: '' } : {}); insertAfter(adder.id, nb); if (t.type === 'file' || t.type === 'map') setTimeout(() => makeType(nb.id, t.type), 0) } }))} />
      )}
      {ctx && <ContextMenu x={ctx.x} y={ctx.y} close={() => setCtx(null)} items={menuFor(ctx.id)} />}
      {placing && (
        <Modal title="Where should this note live?" onClose={() => setPlacing(null)} className="small">
          <p className="muted">“{placing.title}” is new. Choose how it connects.</p>
          {([
            ['child', 'Inside this note', `Nested under “${note.title || 'Untitled'}” as an extension of it`],
            ['independent', 'Separate note', 'Stands on its own at the top level'],
            ['auto', 'Let ONYX decide', 'Picks the best parent from your existing notes'],
          ] as [Placement, string, string][]).map(([k, t, d]) => (
            <button key={k} className="choice" onClick={async () => {
              const id = placing.id, title = placing.title; setPlacing(null)
              const n = await p.onCreateNote(title, k, note.id)
              patch(id, { ref: n.id, text: n.title })
            }}><b>{t}</b><small>{d}</small></button>
          ))}
        </Modal>
      )}
    </div>
  )

  function slashPos(id: string): React.CSSProperties {
    const el = document.querySelector<HTMLElement>(`[data-bid="${id}"]`)?.getBoundingClientRect()
    return el ? { position: 'fixed', left: Math.min(el.left, innerWidth - 300), top: Math.min(el.bottom + 6, innerHeight - 340) } : {}
  }
}

function Auto({ b, onChange, onKeyDown, placeholder, cls = '' }: { b: Block; onChange: (v: string) => void; onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void; placeholder?: string; cls?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => { const el = ref.current; if (el) { el.style.height = '0'; el.style.height = el.scrollHeight + 'px' } }, [b.text])
  return <textarea ref={ref} data-bid={b.id} rows={1} className={`txt ${b.type} ${cls} ${b.type === 'todo' && b.done ? 'done' : ''}`} value={b.text} placeholder={placeholder}
    onChange={e => onChange(e.target.value)} onKeyDown={onKeyDown} spellCheck />
}

function LinkCard({ note, onOpen, onUnlink }: { note?: Note; onOpen: () => void; onUnlink: () => void }) {
  if (!note) return <div className="link-card missing"><span>Linked note was deleted</span><button onClick={onUnlink}>Remove</button></div>
  return (
    <div className="link-card" onClick={onOpen}>
      <Link2 size={16} /><div><b>{note.title || 'Untitled'}</b><small>{(note.blocks.find(x => x.type === 'p' && x.text)?.text || 'Empty note').slice(0, 90)}</small></div>
      <button title="Unlink" onClick={e => { e.stopPropagation(); onUnlink() }}>Unlink</button>
    </div>
  )
}

function FilePreview({ b, onRemove }: { b: Block; onRemove: () => void }) {
  const f = b.file!
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  useEffect(() => {
    let u = ''
    getFile(f.id).then(async blob => {
      if (!blob) return
      u = URL.createObjectURL(blob); setUrl(u)
      if (/^text\/|json|xml|javascript/.test(f.mime) || /\.(md|txt|csv|py|js|ts|html|css|java|c|cpp|cs|php|sql|yml|yaml|log|sh)$/i.test(f.name)) setText((await blob.text()).slice(0, 6000))
    })
    return () => { if (u) URL.revokeObjectURL(u) }
  }, [f.id])
  const m = f.mime
  return (
    <div className="file">
      <div className="file-head"><b>{f.name}</b><small>{fmtSize(f.size)}</small>
        {url && <a href={url} download={f.name} title="Download"><Download size={15} /></a>}
        <button title="Remove" onClick={onRemove}><Trash2 size={15} /></button></div>
      {url && m.startsWith('image/') && <img src={url} alt={f.name} />}
      {url && m.startsWith('audio/') && <audio controls src={url} />}
      {url && m.startsWith('video/') && <video controls src={url} />}
      {url && m === 'application/pdf' && <iframe src={url} title={f.name} />}
      {text && <pre>{text}</pre>}
    </div>
  )
}
