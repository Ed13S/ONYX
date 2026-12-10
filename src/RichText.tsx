import { useEffect, useLayoutEffect, useRef } from 'react'
import { makeInlineMath } from './Equation'

/**
 * Text is stored as a plain string. Inline equations are written $latex$ (a literal dollar is \$).
 * In the editor each equation is an atomic, clickable chip so people never see the dollar signs.
 */
const MATH_RE = /(?<![\\$])\$(?!\s)([^$\n]*?[^\s$\\])\$(?!\d)/g
const ZW = '​'

export interface RTApi {
  el: HTMLElement
  text(): string
  caret(): number
  setCaret(n: number): void
  insertText(s: string): void
  insertMath(): HTMLElement
  caretRect(): DOMRect
  commit(): void
}

const lenOf = (n: Node): number => {
  if (n.nodeType === 3) { const d = (n as Text).data; return d.replace(/​/g, '').length + (d.match(/\$/g) || []).length }
  if (n instanceof HTMLElement) {
    if (n.classList.contains('im')) return (n.dataset.latex || '').length + 2
    if (n.tagName === 'BR') return 1
  }
  let t = 0; n.childNodes.forEach(c => { t += lenOf(c) }); return t
}
export function ser(n: Node): string {
  let out = ''
  n.childNodes.forEach(c => {
    if (c.nodeType === 3) out += (c as Text).data.replace(/​/g, '').replace(/\$/g, '\\$')
    else if (c instanceof HTMLElement) {
      if (c.classList.contains('im')) out += '$' + (c.dataset.latex || '') + '$'
      else if (c.tagName === 'BR') out += '\n'
      else out += ser(c)
    }
  })
  return out
}
export function mathSpan(latex: string): HTMLElement {
  const sp = document.createElement('span')
  sp.className = 'im'; sp.contentEditable = 'false'; sp.dataset.latex = latex
  sp.appendChild(makeInlineMath(latex))
  return sp
}
function render(el: HTMLElement, value: string) {
  el.innerHTML = ''
  let last = 0; let m: RegExpExecArray | null
  MATH_RE.lastIndex = 0
  const text = (s: string) => { if (s) el.appendChild(document.createTextNode(s.replace(/\\\$/g, '$'))) }
  while ((m = MATH_RE.exec(value))) {
    text(value.slice(last, m.index))
    el.appendChild(mathSpan(m[1]))
    const nxt = value[MATH_RE.lastIndex]
    if (nxt === undefined || nxt === '$') el.appendChild(document.createTextNode(ZW))
    last = MATH_RE.lastIndex
  }
  text(value.slice(last))
}
function apply(r: Range) { const s = getSelection(); s?.removeAllRanges(); s?.addRange(r) }
function caretOffset(root: HTMLElement): number {
  const sel = getSelection(); if (!sel || !sel.rangeCount) return 0
  const r = sel.getRangeAt(0); if (!root.contains(r.startContainer)) return 0
  const pre = document.createRange(); pre.selectNodeContents(root); pre.setEnd(r.startContainer, r.startOffset)
  return lenOf(pre.cloneContents())
}
function setCaret(root: HTMLElement, offset: number) {
  const r = document.createRange(); let acc = 0
  for (const c of Array.from(root.childNodes)) {
    const L = lenOf(c)
    if (c.nodeType === 3) {
      if (offset <= acc + L) {
        const d = (c as Text).data; let w = acc
        for (let i = 0; i <= d.length; i++) { if (w >= offset) { r.setStart(c, i); r.collapse(true); return apply(r) } if (i < d.length) w += d[i] === ZW ? 0 : d[i] === '$' ? 2 : 1 }
      }
    } else if (offset <= acc + L) { if (offset === acc) r.setStartBefore(c); else r.setStartAfter(c); r.collapse(true); return apply(r) }
    acc += L
  }
  r.selectNodeContents(root); r.collapse(false); apply(r)
}

interface Props {
  id: string; value: string; className?: string; placeholder?: string
  onChange: (v: string) => void
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>, api: RTApi) => void
  onBeforeInput?: (e: InputEvent, api: RTApi) => void
  onPasteText?: (text: string, api: RTApi) => boolean
  onMathClick?: (span: HTMLElement, api: RTApi) => void
  onBlur?: () => void
  register: (id: string, api: RTApi | null) => void
}

export function RichText({ id, value, className = '', placeholder, onChange, onKeyDown, onBeforeInput, onPasteText, onMathClick, onBlur, register }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const cb = useRef({ onChange, onBeforeInput, onMathClick, onPasteText })
  cb.current = { onChange, onBeforeInput, onMathClick, onPasteText }
  const apiRef = useRef<RTApi | null>(null)

  if (!apiRef.current) {
    apiRef.current = {
      get el() { return ref.current! },
      text: () => ser(ref.current!),
      caret: () => caretOffset(ref.current!),
      setCaret: n => setCaret(ref.current!, n),
      insertText: s => { ref.current!.focus(); document.execCommand('insertText', false, s) },
      insertMath: () => {
        const el = ref.current!; el.focus()
        const sel = getSelection()!
        if (!sel.rangeCount || !el.contains(sel.anchorNode)) setCaret(el, caretOffset(el))
        const r = sel.getRangeAt(0); r.deleteContents()
        const sp = mathSpan(''); const after = document.createTextNode(ZW)
        r.insertNode(after); r.insertNode(sp)
        const nr = document.createRange(); nr.setStart(after, 1); nr.collapse(true); apply(nr)
        return sp
      },
      caretRect: () => {
        const sel = getSelection(); const el = ref.current!
        if (sel?.rangeCount && el.contains(sel.anchorNode)) { const rects = sel.getRangeAt(0).getClientRects(); if (rects.length) return rects[0] }
        return el.getBoundingClientRect()
      },
      commit: () => cb.current.onChange(ser(ref.current!)),
    }
  }

  useLayoutEffect(() => { const el = ref.current; if (el && ser(el) !== value) render(el, value) }, [value])
  useEffect(() => {
    const el = ref.current!; register(id, apiRef.current)
    const bi = (e: Event) => cb.current.onBeforeInput?.(e as InputEvent, apiRef.current!)
    el.addEventListener('beforeinput', bi)
    return () => { el.removeEventListener('beforeinput', bi); register(id, null) }
  }, [id])

  return (
    <div ref={ref} data-bid={id} data-ph={placeholder} contentEditable suppressContentEditableWarning spellCheck
      className={'rt ' + className} role="textbox" aria-multiline="true"
      onInput={() => { const el = ref.current!; if (!el.textContent?.replace(/​/g, '') && !el.querySelector('.im')) el.innerHTML = ''; cb.current.onChange(ser(el)) }}
      onKeyDown={e => onKeyDown?.(e, apiRef.current!)}
      onBlur={onBlur}
      onClick={e => { const sp = (e.target as HTMLElement).closest?.('.im') as HTMLElement | null; if (sp) cb.current.onMathClick?.(sp, apiRef.current!) }}
      onPaste={e => {
        if (e.clipboardData.files.length) return
        e.preventDefault()
        const t = e.clipboardData.getData('text/plain')
        if (cb.current.onPasteText?.(t, apiRef.current!)) return
        document.execCommand('insertText', false, t)
      }}
      onDrop={e => { if (!e.dataTransfer.files.length) e.preventDefault() }}
    />
  )
}
