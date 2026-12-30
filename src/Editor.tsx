import { Sim } from './Sim'
import { Ink } from './Ink'
import { CircuitBlock } from './Circuit'
import { Model3D, isModel } from './Model3D'
import { blocksToText } from './store'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AlignLeft, ArrowDown, ArrowUp, CheckSquare, ChevronRight, Copy, FileUp, GripVertical, Heading1, Heading2, Heading3, Link2, List, MessageSquareQuote,
  Network, Plus, Sigma, Trash2, ListCollapse, Download, Sparkles, Variable, ImagePlus, Play, PenLine, Camera, Move3d } from 'lucide-react'
import type { Block, BlockType, MindMap, Note } from './types'
import { block, textToBlocks, uid } from './store'
import { ContextMenu, NotePicker, Modal, useLongPress, type MenuItem } from './ui'
import { EquationBlock, MathPopover } from './Equation'
import { RichText, mathSpan, type RTApi } from './RichText'
import { fixWord } from './autocorrect'
import { PAIRS, fixToken, symbolize } from './symbols'
import { delFile, fmtSize, getFile, putFile } from './attachments'

export type Placement = 'child' | 'independent' | 'auto'
interface Props {
  note: Note; notes: Note[]; maps: MindMap[]
  onChange: (blocks: Block[]) => void
  onTitle: (t: string) => void
  onOpenNote: (id: string) => void
  onCreateNote: (title: string, placement: Placement, parentId: string) => Promise<Note>
  onOpenMap: (id: string) => void
  onNewMap: (kind: 'note' | 'blank') => MindMap
  onAIDiagram: (kind?: 'sim') => void
  onTweakSim: (html: string, instruction: string) => Promise<string>
  onPhoto: () => void
  onReadInk: (png: string) => Promise<string>
  autoCorrect: boolean
  onFix: (blockId?: string) => void
}

type Kind = BlockType | 'inline' | 'aidiagram' | 'media' | 'aisim' | 'photo' | 'model'
export const SLASH_LIST = () => TYPES.map(t => [`/${t.label.toLowerCase()}`, t.hint] as [string, string])
const TYPES: { type: Kind; label: string; hint: string; icon: ReactNode; kw: string }[] = [
  { type: 'p', label: 'Text', hint: 'Plain paragraph', icon: <AlignLeft size={16} />, kw: 'text paragraph' },
  { type: 'h1', label: 'Heading', hint: 'Big section title', icon: <Heading1 size={16} />, kw: 'heading title h1' },
  { type: 'h2', label: 'Subheading', hint: 'Smaller title', icon: <Heading2 size={16} />, kw: 'subheading h2' },
  { type: 'h3', label: 'Small heading', hint: 'Third level', icon: <Heading3 size={16} />, kw: 'small heading h3 sub' },
  { type: 'bullet', label: 'Bullet list', hint: 'Simple list', icon: <List size={16} />, kw: 'bullet list' },
  { type: 'todo', label: 'To-do', hint: 'Tick-off checklist', icon: <CheckSquare size={16} />, kw: 'todo task check' },
  { type: 'callout', label: 'Callout', hint: 'Highlighted note', icon: <MessageSquareQuote size={16} />, kw: 'callout quote highlight' },
  { type: 'inline', label: 'Math in this line', hint: 'Equation inside a sentence', icon: <Variable size={16} />, kw: 'inline math equation formula mathbox' },
  { type: 'equation', label: 'Equation block', hint: 'Big centred equation', icon: <Sigma size={16} />, kw: 'equation math formula display' },
  { type: 'toggle', label: 'Dropdown', hint: 'Hide an answer until clicked', icon: <ListCollapse size={16} />, kw: 'dropdown toggle collapse' },
  { type: 'link', label: 'Link to note', hint: 'Connect another note', icon: <Link2 size={16} />, kw: 'link note page' },
  { type: 'media', label: 'Image or video', hint: 'Add from your photos, camera or files', icon: <ImagePlus size={16} />, kw: 'image video photo picture camera movie media' },
  { type: 'file', label: 'File', hint: 'Attach any file', icon: <FileUp size={16} />, kw: 'file attachment image pdf upload' },
  { type: 'map', label: 'Mind map', hint: 'Insert or create a map', icon: <Network size={16} />, kw: 'mind map diagram' },
  { type: 'ink', label: 'Sketch or handwriting', hint: 'Draw with Apple Pencil or mouse; turn writing into text', icon: <PenLine size={16} />, kw: 'sketch draw drawing handwriting handwrite pencil pen ink write scribble' },
  { type: 'model', label: '3D model', hint: 'Add an STL, OBJ, GLTF or GLB file you can rotate', icon: <Move3d size={16} />, kw: '3d model stl obj gltf glb cad print mesh' },
  { type: 'wire', label: 'WireFrame circuit', hint: 'Add a .wire circuit, view and edit it here', icon: <Network size={16} />, kw: 'wire wireframe circuit schematic electronics diagram .wire' },
  { type: 'photo', label: 'Photo to text', hint: 'Read a photo of handwriting, a book or a board', icon: <Camera size={16} />, kw: 'photo picture handwriting scan book ocr camera read' },
  { type: 'aisim', label: 'AI simulation', hint: 'Interactive animation you can play with', icon: <Play size={16} />, kw: 'ai simulation animation interactive simulate animate demo' },
  { type: 'aidiagram', label: 'AI diagram', hint: 'Draw one with AI', icon: <Sparkles size={16} />, kw: 'ai diagram draw flowchart picture illustration' },
]
const TEXTY: BlockType[] = ['p', 'h1', 'h2', 'h3', 'bullet', 'todo', 'callout']
const PH: Partial<Record<BlockType, string>> = { h1: 'Heading', h2: 'Subheading', h3: 'Small heading' }

interface Slash { id: string; q: string; sel: number; x: number; y: number }

/** Pick whole blocks by dragging across them (a browser can't select text across separate editable blocks). */
function useBlockPick(blocks: Block[], onDelete: (ids: string[]) => void) {
  const [range, setRange] = useState<[number, number] | null>(null)
  const bl = useRef(blocks); bl.current = blocks
  const rg = useRef(range); rg.current = range
  const del = useRef(onDelete); del.current = onDelete
  useEffect(() => {
    let start = -1, active = false
    const idx = (t: EventTarget | null) => { const id = (t as HTMLElement | null)?.closest?.('[data-block]')?.getAttribute('data-block'); return id ? bl.current.findIndex(b => b.id === id) : -1 }
    const down = (e: MouseEvent) => { if (e.button !== 0) return; const i = idx(e.target); if (i < 0 && !(e.target as HTMLElement)?.closest?.('.blk-ctl')) setRange(null); start = i; active = false }
    const move = (e: MouseEvent) => {
      if (start < 0 || e.buttons !== 1) return
      const i = idx(document.elementFromPoint(e.clientX, e.clientY)); if (i < 0) return
      if (i !== start || active) { active = true; getSelection()?.removeAllRanges(); (document.activeElement as HTMLElement | null)?.blur?.(); setRange([Math.min(start, i), Math.max(start, i)]) }
    }
    const up = () => { start = -1 }
    const copy = (e: ClipboardEvent) => { const r = rg.current; if (!r) return; e.preventDefault(); e.clipboardData?.setData('text/plain', blocksToText(bl.current.slice(r[0], r[1] + 1))) }
    const key = (e: KeyboardEvent) => {
      const r = rg.current; if (!r) return
      if (e.key === 'Escape') setRange(null)
      else if ((e.key === 'Backspace' || e.key === 'Delete') && !(e.target as HTMLElement)?.closest?.('input,textarea,[contenteditable]')) { e.preventDefault(); del.current(bl.current.slice(r[0], r[1] + 1).map(b => b.id)); setRange(null) }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'x') { e.preventDefault(); navigator.clipboard?.writeText(blocksToText(bl.current.slice(r[0], r[1] + 1))); del.current(bl.current.slice(r[0], r[1] + 1).map(b => b.id)); setRange(null) }
    }
    const sel = (e: KeyboardEvent) => { // Cmd/Ctrl+A twice: second press picks every block
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && (e.target as HTMLElement)?.closest?.('[data-bid]') && !(e.target as HTMLElement).closest?.('.doc-title')) {
        const t = e.target as HTMLElement, s = getSelection(); if (s && !s.isCollapsed && s.toString().trim() === (t.innerText || '').trim()) { e.preventDefault(); setRange([0, bl.current.length - 1]); (document.activeElement as HTMLElement | null)?.blur?.() }
      }
    }
    document.addEventListener('mousedown', down, true); document.addEventListener('mousemove', move); document.addEventListener('mouseup', up)
    document.addEventListener('copy', copy); document.addEventListener('keydown', key); document.addEventListener('keydown', sel, true)
    return () => { document.removeEventListener('mousedown', down, true); document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); document.removeEventListener('copy', copy); document.removeEventListener('keydown', key); document.removeEventListener('keydown', sel, true) }
  }, [])
  const picked = new Set(range ? blocks.slice(range[0], range[1] + 1).map(b => b.id) : [])
  return { picked, count: picked.size, clear: () => setRange(null) }
}

export function Editor(p: Props) {
  const { note, notes } = p
  const blocks = note.blocks
  const pick = useBlockPick(blocks, ids => { const rest = blocks.filter(b => !ids.includes(b.id)); p.onChange(rest.length ? rest : [{ ...blocks[0], text: '', type: 'p' }]) })
  const picked = pick.picked
  const [focus, setFocus] = useState<{ id: string; pos: number | 'end' } | null>(null)
  const [slash, setSlashState] = useState<Slash | null>(null)
  const slashRef = useRef<Slash | null>(null)
  const setSlash = (s: Slash | null) => { slashRef.current = s; setSlashState(s) }
  const [ctx, setCtx] = useState<{ x: number; y: number; id: string } | null>(null)
  const [adder, setAdder] = useState<{ id: string; x: number; y: number } | null>(null)
  const [placing, setPlacing] = useState<{ id: string; title: string } | null>(null)
  const [math, setMath] = useState<{ span: HTMLElement; api: RTApi } | null>(null)
  const fileTarget = useRef<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const apis = useRef<Record<string, RTApi>>({})
  const register = (id: string, a: RTApi | null) => { if (a) apis.current[id] = a; else delete apis.current[id] }
  const blocksRef = useRef(blocks); blocksRef.current = blocks

  useEffect(() => {
    if (!focus) return
    const api = apis.current[focus.id]
    if (api) { api.el.focus(); api.setCaret(focus.pos === 'end' ? 1e9 : focus.pos) }
    else document.querySelector<HTMLElement>(`[data-bid="${focus.id}"]`)?.focus()
    setFocus(null)
  }, [focus, blocks])

  const set = (next: Block[]) => p.onChange(next)
  const patch = (id: string, d: Partial<Block>) => set(blocksRef.current.map(b => b.id === id ? { ...b, ...d } : b))
  const idx = (id: string) => blocksRef.current.findIndex(b => b.id === id)
  const insertAfter = (id: string, nb: Block, pos: number | 'end' = 'end') => { const i = idx(id), bl = blocksRef.current; set([...bl.slice(0, i + 1), nb, ...bl.slice(i + 1)]); setFocus({ id: nb.id, pos }) }
  const remove = (id: string) => { const next = blocksRef.current.filter(b => b.id !== id); set(next.length ? next : [block('p')]) }
  const move = (id: string, d: -1 | 1) => { const bl = blocksRef.current, i = idx(id), j = i + d; if (j < 0 || j >= bl.length) return; const n = [...bl];[n[i], n[j]] = [n[j], n[i]]; set(n) }

  const makeType = (id: string, type: Kind) => {
    const b = blocksRef.current.find(x => x.id === id)!
    if (type === 'aidiagram') { p.onAIDiagram(); return }
    if (type === 'aisim') { p.onAIDiagram('sim'); return }
    if (type === 'photo') { p.onPhoto(); return }
    if (type === 'media') { fileTarget.current = id; if (fileInput.current) fileInput.current.accept = 'image/*,video/*'; fileInput.current?.click(); return }
    if (type === 'inline') { openInlineMath(id); return }
    if (type === 'file') { fileTarget.current = id; if (fileInput.current) fileInput.current.accept = ''; fileInput.current?.click(); return }
    if (type === 'model') { fileTarget.current = id; if (fileInput.current) fileInput.current.accept = '.stl,.obj,.gltf,.glb'; fileInput.current?.click(); return }
    const extra: Partial<Block> = type === 'equation' ? { latex: b.latex || '' } : type === 'toggle' ? { body: b.body || '', open: true } : {}
    const text = ['equation', 'link', 'map', 'ink', 'wire'].includes(type) ? '' : b.text
    patch(id, { type, text, ...extra }); setFocus({ id, pos: 'end' })
  }
  const openInlineMath = (id: string) => {
    const api = apis.current[id]; if (!api) return
    const span = api.insertMath(); setMath({ span, api })
  }

  const addFiles = async (files: FileList | File[], afterId: string, replace = false) => {
    let after = afterId, cur = [...blocksRef.current]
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
    const b = blocksRef.current.find(x => x.id === id)!
    return [
      ...TYPES.filter(t => ['p', 'h1', 'h2', 'h3', 'bullet', 'todo', 'callout', 'equation', 'toggle'].includes(t.type) && t.type !== b.type).map(t => ({ label: 'Turn into ' + t.label.toLowerCase(), icon: t.icon, onClick: () => makeType(id, t.type) })),
      { divider: true, label: '' },
      { label: 'Fix spelling & grammar (AI)', icon: <Sparkles size={15} />, onClick: () => p.onFix(id) },
      { label: 'Move up', icon: <ArrowUp size={15} />, onClick: () => move(id, -1) },
      { label: 'Move down', icon: <ArrowDown size={15} />, onClick: () => move(id, 1) },
      { label: 'Duplicate', icon: <Copy size={15} />, onClick: () => insertAfter(id, { ...b, id: uid('b') }) },
      { divider: true, label: '' },
      { label: 'Delete block', icon: <Trash2 size={15} />, danger: true, onClick: () => remove(id) },
    ]
  }

  // ---------- slash menu (never writes the "/" into the text)
  const items = (q: string) => TYPES.filter(t => (t.label + ' ' + t.kw).toLowerCase().includes(q.toLowerCase()))
  const slashItems = useMemo(() => slash ? items(slash.q) : [], [slash])
  const choose = (id: string, type: Kind) => {
    setSlash(null)
    const b = blocksRef.current.find(x => x.id === id)!
    const blank = !b.text.trim()
    if (type === 'inline') return openInlineMath(id)
    if (type === 'aidiagram') return p.onAIDiagram()
    if (type === 'aisim') return p.onAIDiagram('sim')
    if (type === 'photo') return p.onPhoto()
    if (blank) makeType(id, type)
    else { const nb = block('p'); insertAfter(id, nb); setTimeout(() => makeType(nb.id, type), 0) }
  }

  const onBefore = (b: Block) => (e: InputEvent, api: RTApi) => {
    const sl = slashRef.current
    if (sl && sl.id === b.id) {
      if (e.inputType === 'insertText' && e.data != null) {
        e.preventDefault()
        const d = e.data, next = sl.q + d, has = items(next).length > 0
        if (!has || (/\s/.test(d) && !sl.q)) { setSlash(null); api.insertText('/' + next) }   // just text, not a command
        else setSlash({ ...sl, q: next, sel: 0 })
      } else if (e.inputType === 'deleteContentBackward') { e.preventDefault(); sl.q ? setSlash({ ...sl, q: sl.q.slice(0, -1), sel: 0 }) : setSlash(null) }
      else setSlash(null)
      return
    }
    if (p.autoCorrect && e.inputType === 'insertText' && e.data && getSelection()?.isCollapsed) {
      const t0 = api.text(), c0 = api.caret(), before = t0.slice(0, c0), open = ((before.replace(/\\\$/g, '').match(/\$/g) || []).length % 2) === 1
      const sel0 = getSelection() as Selection & { modify: (a: string, b: string, c: string) => void }
      const swap = (n: number, to: string) => { for (let i = 0; i < n; i++) sel0.modify('extend', 'backward', 'character'); document.execCommand('insertText', false, to) }
      if (!open && e.data.length === 1 && PAIRS[before.slice(-1) + e.data]) { e.preventDefault(); swap(1, PAIRS[before.slice(-1) + e.data]); return }
      if (!open && /^[\s.,;:!?)]$/.test(e.data)) {
        const word = before.match(/(\S+)$/)?.[1] || ''
        const core = word.replace(/[.,;:!?)]+$/, ''), fx = core && fixToken(core)
        if (fx && core.length) { const tail = word.length - core.length; if (!tail) {
          e.preventDefault()
          if (fx.startsWith('$') && fx.endsWith('$') && fx.length > 2) {   // real inline math, not literal dollar signs
            swap(core.length, '')
            const old = api.insertMath(), sp = mathSpan(fx.slice(1, -1)); old.replaceWith(sp)
            const z = document.createTextNode('\u200b'); sp.after(z)
            const r = document.createRange(), sl = getSelection(); r.setStart(z, 1); r.collapse(true); sl?.removeAllRanges(); sl?.addRange(r)
            document.execCommand('insertText', false, e.data); api.commit()
          } else swap(core.length, fx + e.data)
          return } }
      }
    }
    if (p.autoCorrect && e.inputType === 'insertText' && e.data && /^[\s.,;:!?)]$/.test(e.data) && getSelection()?.isCollapsed) {
      const t = api.text(), c = api.caret(), m = t.slice(0, c).match(/([A-Za-z']+)$/)
      if (m && !/[$\\]$/.test(t.slice(0, c - m[1].length))) {
        const fix = fixWord(m[1]), sel = getSelection() as Selection & { modify: (a: string, b: string, c: string) => void }
        if (fix) { for (let i = 0; i < m[1].length; i++) sel.modify('extend', 'backward', 'character'); document.execCommand('insertText', false, fix) }
      }
    }
    if (e.inputType === 'insertText' && e.data === '/' && getSelection()?.isCollapsed) {
      const c = api.caret(), t = api.text()
      if (c === 0 || /\s/.test(t[c - 1] || ' ')) { e.preventDefault(); const r = api.caretRect(); setSlash({ id: b.id, q: '', sel: 0, x: r.left, y: r.bottom + 6 }) }
    }
  }

  const onText = (b: Block, v: string) => {
    const sc: [string, BlockType][] = [['# ', 'h1'], ['## ', 'h2'], ['### ', 'h3'], ['- ', 'bullet'], ['* ', 'bullet'], ['[] ', 'todo'], ['> ', 'callout']]
    if (b.type === 'p') { const hit = sc.find(([k]) => v === k); if (hit) { patch(b.id, { type: hit[1], text: '' }); setFocus({ id: b.id, pos: 'end' }); return } }
    patch(b.id, { text: v })
  }

  const onKey = (e: React.KeyboardEvent<HTMLDivElement>, api: RTApi, b: Block) => {
    const bl = blocksRef.current, i = idx(b.id), sl = slashRef.current
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'm') { e.preventDefault(); openInlineMath(b.id); return }
    if (sl?.id === b.id) {
      const list = items(sl.q)
      if (e.key === 'ArrowDown') { e.preventDefault(); setSlash({ ...sl, sel: Math.min(sl.sel + 1, list.length - 1) }) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setSlash({ ...sl, sel: Math.max(sl.sel - 1, 0) }) }
      else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); const it = list[sl.sel]; if (it) choose(b.id, it.type); else setSlash(null) }
      else if (e.key === 'Escape') { e.preventDefault(); setSlash(null) }
      return
    }
    const sel = getSelection(), collapsed = !!sel?.isCollapsed
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (e.shiftKey) { document.execCommand('insertLineBreak'); return }
      const text = api.text(), c = api.caret()
      if (!text && (b.type === 'bullet' || b.type === 'todo')) { patch(b.id, { type: 'p' }); return }
      const nt: BlockType = b.type === 'bullet' || b.type === 'todo' ? b.type : 'p'
      const nb = block(nt, text.slice(c))
      set([...bl.slice(0, i), { ...b, text: text.slice(0, c) }, nb, ...bl.slice(i + 1)]); setFocus({ id: nb.id, pos: 0 })
    } else if (e.key === 'Backspace' && collapsed && api.caret() === 0) {
      if (b.type !== 'p') { e.preventDefault(); patch(b.id, { type: 'p' }) }
      else if (i > 0) {
        const prev = bl[i - 1]; e.preventDefault()
        if (TEXTY.includes(prev.type)) { set([...bl.slice(0, i - 1), { ...prev, text: prev.text + api.text() }, ...bl.slice(i + 1)]); setFocus({ id: prev.id, pos: prev.text.length }) }
        else if (!api.text()) remove(b.id)
      }
    } else if (e.key === 'ArrowUp' && collapsed && api.caret() === 0 && i > 0) { e.preventDefault(); setFocus({ id: bl[i - 1].id, pos: 'end' }) }
    else if (e.key === 'ArrowDown' && collapsed && api.caret() >= api.text().length && i < bl.length - 1) { e.preventDefault(); setFocus({ id: bl[i + 1].id, pos: 0 }) }
  }

  const onPasteText = (b: Block) => (text: string, api: RTApi) => {
    const sym = symbolize(text)
    if (!/\n/.test(text.trim())) { if (sym !== text) { api.insertText(sym); return true } return false }
    const nbs = textToBlocks(text), bl = blocksRef.current, i = idx(b.id)
    const blank = !api.text().trim()
    set(blank ? [...bl.slice(0, i), ...nbs, ...bl.slice(i + 1)] : [...bl.slice(0, i + 1), ...nbs, ...bl.slice(i + 1)])
    return true
  }

  const closeMath = () => {
    if (!math) return
    const { span, api } = math
    if (!span.dataset.latex?.trim()) { span.remove(); api.commit() }
    api.el.focus(); setMath(null)
    if (span.isConnected) {
      const nxt = span.nextSibling, r = document.createRange(), sel = getSelection()
      if (nxt && nxt.nodeType === 3) r.setStart(nxt, Math.min(1, (nxt as Text).length)); else r.setStartAfter(span)
      r.collapse(true); sel?.removeAllRanges(); sel?.addRange(r)
    }
  }

  return (
    <div className="editor" onDragOver={e => e.preventDefault()}
      onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files, blocks[blocks.length - 1].id) } }}
      onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files, blocks[blocks.length - 1].id) } }}>
      <input ref={fileInput} type="file" multiple hidden onChange={async e => {
        const f = e.target.files; if (f?.length && fileTarget.current) await addFiles(f, fileTarget.current, true)
        e.target.value = ''; fileTarget.current = null
      }} />
      <input className="doc-title" placeholder="Untitled" value={note.title}
        onChange={e => p.onTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setFocus({ id: blocks[0].id, pos: 0 }) } }} />

      {pick.count > 1 && <div className="pickbar"><b>{pick.count} blocks selected</b><button className="btn" onClick={() => { const r = blocks.filter(b => picked.has(b.id)); navigator.clipboard?.writeText(blocksToText(r)) }}>Copy</button><button className="btn" onClick={pick.clear}>Done</button></div>}
      {blocks.map(b => (
        <Shell key={b.id} b={b} picked={picked.has(b.id)} onAdd={(x, y) => setAdder({ id: b.id, x, y })} onMenu={(x, y) => setCtx({ x, y, id: b.id })}>
          {TEXTY.includes(b.type) && (
            <div className="row">
              {b.type === 'bullet' && <span className="dot">•</span>}
              {b.type === 'todo' && <input type="checkbox" checked={!!b.done} onChange={e => patch(b.id, { done: e.target.checked })} />}
              <RichText id={b.id} value={b.text} className={`${b.type} ${b.type === 'todo' && b.done ? 'done' : ''}`}
                placeholder={PH[b.type] ?? (blocks.length === 1 && !b.text ? 'Type here, or press / for blocks…' : '')}
                onChange={v => onText(b, v)} onKeyDown={(e, api) => onKey(e, api, b)} onBeforeInput={onBefore(b)} onPasteText={onPasteText(b)}
                onMathClick={(span, api) => setMath({ span, api })} onBlur={() => { if (slashRef.current?.id === b.id) setTimeout(() => setSlash(null), 120) }} register={register} />
            </div>
          )}
          {b.type === 'equation' && <EquationBlock latex={b.latex || ''} onChange={l => patch(b.id, { latex: l })} />}
          {b.type === 'toggle' && (
            <div className="toggle">
              <div className="toggle-head">
                <button onClick={() => patch(b.id, { open: !b.open })} aria-label="Expand"><ChevronRight size={16} style={{ transform: b.open ? 'rotate(90deg)' : 'none' }} /></button>
                <input data-bid={b.id} placeholder="Dropdown title (question or term)" value={b.text} onChange={e => patch(b.id, { text: e.target.value })} />
              </div>
              {b.open && <RichText id={b.id + '-body'} value={b.body || ''} className="toggle-body" placeholder="Hidden content (answer, definition, steps)…"
                onChange={v => patch(b.id, { body: v })} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); document.execCommand('insertLineBreak') } }}
                onMathClick={(span, api) => setMath({ span, api })} register={register} />}
            </div>
          )}
          {b.type === 'link' && (b.ref
            ? <LinkCard note={notes.find(n => n.id === b.ref)} onOpen={() => p.onOpenNote(b.ref!)} onUnlink={() => patch(b.id, { ref: undefined, text: '' })} />
            : <div className="link-new"><div className="lbl">Link to a note</div>
              <NotePicker notes={notes} exclude={note.id} placeholder="Search or type a new note name…"
                onPick={n => patch(b.id, { ref: n.id, text: n.title })} onCreate={t => setPlacing({ id: b.id, title: t })} /></div>)}
          {b.type === 'file' && b.file && <FilePreview b={b} onRemove={() => { delFile(b.file!.id); remove(b.id) }} />}
          {b.type === 'wire' && <CircuitBlock data={b.data} onData={d => patch(b.id, { data: d })} onRemove={() => remove(b.id)} />}
          {b.type === 'ink' && <Ink data={b.data} onData={d => patch(b.id, { data: d })} onRemove={() => remove(b.id)} onToText={async (png, rm) => {
            const md = await p.onReadInk(png), nb = textToBlocks(md), bl = blocksRef.current, i = idx(b.id)
            set([...bl.slice(0, i + 1), ...nb, ...bl.slice(i + 1)].filter(x => !(rm && x.id === b.id)))
          }} />}
          {b.type === 'sim' && <Sim html={b.text} data={b.data} onData={d => patch(b.id, { data: d })} onRemove={() => remove(b.id)} onTweak={async ins => patch(b.id, { text: await p.onTweakSim(b.text, ins) })} />}
          {b.type === 'map' && <MapBlock b={b} maps={p.maps} onPick={m => patch(b.id, { ref: m.id })} onNew={k => patch(b.id, { ref: p.onNewMap(k).id })} onOpen={p.onOpenMap} />}
        </Shell>
      ))}
      <div className="tail" onClick={() => { const last = blocks[blocks.length - 1]; if (last.text || last.type !== 'p') insertAfter(last.id, block('p')); else setFocus({ id: last.id, pos: 'end' }) }} />

      {slash && slashItems.length > 0 && (
        <div className="slash" style={{ position: 'fixed', left: Math.max(8, Math.min(slash.x, innerWidth - 300)), top: Math.min(slash.y, innerHeight - 340) }}>
          <div className="slash-q">{slash.q ? <>Filter: <b>{slash.q}</b></> : 'Insert a block · type to filter'}</div>
          {slashItems.map((t, i) => (
            <button key={t.type} className={i === slash.sel ? 'sel' : ''} onMouseDown={e => { e.preventDefault(); choose(slash.id, t.type) }}>
              <span className="ic">{t.icon}</span><span><b>{t.label}</b><small>{t.hint}</small></span>
            </button>
          ))}
        </div>
      )}
      {adder && (
        <ContextMenu x={adder.x} y={adder.y} close={() => setAdder(null)}
          items={TYPES.filter(t => t.type !== 'inline').map(t => ({ label: t.label, icon: t.icon, onClick: () => { const nb = block('p'); insertAfter(adder.id, nb); setTimeout(() => makeType(nb.id, t.type), 0) } }))} />
      )}
      {ctx && <ContextMenu x={ctx.x} y={ctx.y} close={() => setCtx(null)} items={menuFor(ctx.id)} />}
      {math && <MathPopover latex={math.span.dataset.latex || ''} anchor={math.span.getBoundingClientRect()}
        onChange={l => { math.span.dataset.latex = l; const mf = math.span.firstElementChild as HTMLElement & { value: string }; if (mf) mf.value = l; math.api.commit() }}
        onClose={closeMath} onDelete={() => { math.span.remove(); math.api.commit(); math.api.el.focus(); setMath(null) }} />}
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
}

function Shell({ b, picked, children, onAdd, onMenu }: { b: Block; picked?: boolean; children: ReactNode; onAdd: (x: number, y: number) => void; onMenu: (x: number, y: number) => void }) {
  const lp = useLongPress(onMenu)
  return (
    <div data-block={b.id} className={'blk blk-' + b.type + (picked ? ' picked' : '')} onContextMenu={e => { e.preventDefault(); onMenu(e.clientX, e.clientY) }} {...lp}>
      <div className="gutter">
        <button title="Add block below" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onAdd(r.left, r.bottom + 4) }}><Plus size={15} /></button>
        <button title="Block options" onClick={e => onMenu(e.clientX, e.clientY)}><GripVertical size={15} /></button>
      </div>
      <div className="blk-body">{children}</div>
    </div>
  )
}

function MapBlock({ b, maps, onPick, onNew, onOpen }: { b: Block; maps: MindMap[]; onPick: (m: MindMap) => void; onNew: (k: 'note' | 'blank') => void; onOpen: (id: string) => void }) {
  const m = maps.find(x => x.id === b.ref)
  if (m) return <button className="map-card" onClick={() => onOpen(m.id)}><Network size={18} /><div><b>{m.title || 'Mind map'}</b><small>{m.nodes.length} nodes · open the canvas</small></div><ChevronRight size={16} /></button>
  return (
    <div className="link-new"><div className="lbl">Mind map</div>
      <div className="picker">
        <button className="create" onClick={() => onNew('note')}>＋ New map from this note</button>
        <button className="create" onClick={() => onNew('blank')}>＋ New blank map</button>
        {maps.slice(0, 6).map(x => <button key={x.id} onClick={() => onPick(x)}>{x.title || 'Untitled map'}</button>)}
      </div>
    </div>
  )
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
  const [mblob, setMblob] = useState<Blob | null>(null)
  useEffect(() => { if (isModel(f.name)) getFile(f.id).then(x => x && setMblob(x)) }, [f.id])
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
  if (isModel(f.name)) return mblob ? <Model3D blob={mblob} name={f.name} onRemove={onRemove} /> : <div className="file"><div className="file-head"><b>{f.name}</b><small>Loading…</small></div></div>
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
