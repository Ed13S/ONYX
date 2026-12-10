import { useEffect, useRef, useState } from 'react'
import { MathfieldElement } from 'mathlive'
import { Keyboard } from 'lucide-react'

MathfieldElement.fontsDirectory = new URL(import.meta.env.BASE_URL + 'mathlive-fonts', document.baseURI).href.replace(/\/$/, '')
MathfieldElement.soundsDirectory = null

type Tpl = { label: string; tex: string; show?: string }
const GROUPS: { name: string; items: Tpl[] }[] = [
  { name: 'Structures', items: [
    { label: 'Fraction', tex: '\\frac{#@}{#?}', show: 'a⁄b' },
    { label: 'Power', tex: '#@^{#?}', show: 'xⁿ' },
    { label: 'Subscript', tex: '#@_{#?}', show: 'xₙ' },
    { label: 'Square root', tex: '\\sqrt{#?}', show: '√' },
    { label: 'Nth root', tex: '\\sqrt[#?]{#?}', show: 'ⁿ√' },
    { label: 'Brackets', tex: '\\left(#?\\right)', show: '( )' },
    { label: 'Absolute value', tex: '\\left|#?\\right|', show: '| |' },
    { label: 'Sum', tex: '\\sum_{#?}^{#?}#?', show: 'Σ' },
    { label: 'Integral', tex: '\\int_{#?}^{#?}#?\\,dx', show: '∫' },
    { label: 'Limit', tex: '\\lim_{#?\\to #?}#?', show: 'lim' },
    { label: 'Vector', tex: '\\vec{#?}', show: 'v⃗' },
    { label: 'Bar', tex: '\\overline{#?}', show: 'x̄' },
    { label: 'Matrix 2×2', tex: '\\begin{pmatrix}#? & #?\\\\ #? & #?\\end{pmatrix}', show: '▦ 2×2' },
    { label: 'Matrix 3×3', tex: '\\begin{pmatrix}#? & #? & #?\\\\ #? & #? & #?\\\\ #? & #? & #?\\end{pmatrix}', show: '▦ 3×3' },
    { label: 'Cases', tex: '\\begin{cases}#? & #?\\\\ #? & #?\\end{cases}', show: '{ cases' },
  ] },
  { name: 'Greek', items: 'α:alpha β:beta γ:gamma δ:delta ε:epsilon θ:theta λ:lambda μ:mu π:pi ρ:rho σ:sigma τ:tau φ:phi ω:omega Δ:Delta Σ:Sigma Φ:Phi Ω:Omega'.split(' ').map(s => ({ label: s.split(':')[1], tex: '\\' + s.split(':')[1] + ' ', show: s.split(':')[0] })) },
  { name: 'Symbols', items: [
    ['±', '\\pm'], ['×', '\\times'], ['÷', '\\div'], ['·', '\\cdot'], ['≠', '\\ne'], ['≈', '\\approx'], ['≤', '\\le'], ['≥', '\\ge'],
    ['∞', '\\infty'], ['→', '\\to'], ['⇒', '\\Rightarrow'], ['∂', '\\partial'], ['∇', '\\nabla'], ['°', '^\\circ'], ['∈', '\\in'], ['∴', '\\therefore'],
    ['sin', '\\sin('], ['cos', '\\cos('], ['tan', '\\tan('], ['log', '\\log('], ['ln', '\\ln('],
  ].map(([show, tex]) => ({ label: show, tex: tex + ' ', show })) },
]

export function EquationBlock({ latex, onChange, alwaysBar = false, autoFocus = false, size }: { latex: string; onChange: (l: string) => void; alwaysBar?: boolean; autoFocus?: boolean; size?: number }) {
  const ref = useRef<MathfieldElement>(null)
  const [focus, setFocus] = useState(alwaysBar)
  const [tab, setTab] = useState(0)
  const hold = useRef<number | undefined>(undefined)

  useEffect(() => {
    const mf = ref.current; if (!mf) return
    mf.mathVirtualKeyboardPolicy = 'manual'
    if (mf.value !== latex) mf.value = latex
    if (autoFocus) setTimeout(() => mf.focus(), 30)
    const onInput = () => onChange(mf.value)
    const onIn = () => { clearTimeout(hold.current); setFocus(true) }
    const onOut = () => { if (!alwaysBar) hold.current = window.setTimeout(() => setFocus(false), 180) }
    mf.addEventListener('input', onInput); mf.addEventListener('focusin', onIn); mf.addEventListener('focusout', onOut)
    return () => { mf.removeEventListener('input', onInput); mf.removeEventListener('focusin', onIn); mf.removeEventListener('focusout', onOut) }
  }, [])
  useEffect(() => { const mf = ref.current; if (mf && mf.value !== latex && !focus) mf.value = latex }, [latex])

  const put = (tex: string) => { const mf = ref.current; if (!mf) return; mf.focus(); mf.insert(tex, { focus: true, feedback: false, selectionMode: 'placeholder' }); onChange(mf.value) }

  return (
    <div className={'eq ' + (focus ? 'active' : '')}>
      {focus && (
        <div className="eq-bar" onMouseDown={e => e.preventDefault()}>
          <div className="eq-tabs">
            {GROUPS.map((g, i) => <button key={g.name} className={i === tab ? 'on' : ''} onClick={() => setTab(i)}>{g.name}</button>)}
            <button className="kb" title="Touch keyboard" onClick={() => { const mf = ref.current; mf?.focus(); window.mathVirtualKeyboard.visible = !window.mathVirtualKeyboard.visible }}><Keyboard size={14} /> Keyboard</button>
          </div>
          <div className="eq-items">
            {GROUPS[tab].items.map(t => <button key={t.label} title={t.label} onClick={() => put(t.tex)}>{t.show || t.label}</button>)}
          </div>
        </div>
      )}
      <math-field ref={ref as never} aria-label="Equation" style={size ? { fontSize: size } : undefined} />
      {!latex && !focus && !alwaysBar && <span className="eq-hint">Click to write an equation</span>}
    </div>
  )
}

declare module 'react' {
  namespace JSX { interface IntrinsicElements { 'math-field': React.DetailedHTMLProps<React.HTMLAttributes<MathfieldElement>, MathfieldElement> } }
}

/** Static, read-only inline math used inside paragraphs and chat bubbles. */
export function makeInlineMath(latex: string): HTMLElement {
  const mf = document.createElement('math-field') as MathfieldElement
  mf.readOnly = true; mf.value = latex
  mf.setAttribute('tabindex', '-1')
  return mf
}
export function InlineMath({ latex, display }: { latex: string; display?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => { const el = ref.current; if (!el) return; el.innerHTML = ''; const m = makeInlineMath(latex); if (display) m.style.fontSize = '1.25em'; el.appendChild(m) }, [latex, display])
  return <span ref={ref} className={display ? 'imath display' : 'imath'} />
}

/** Floating editor for a single inline equation. */
export function MathPopover({ latex, anchor, onChange, onClose, onDelete }: { latex: string; anchor: DOMRect; onChange: (l: string) => void; onClose: () => void; onDelete: () => void }) {
  const w = Math.min(560, innerWidth - 16)
  const left = Math.max(8, Math.min(anchor.left, innerWidth - w - 8))
  const top = anchor.bottom + 8 + 260 > innerHeight ? Math.max(8, anchor.top - 270) : anchor.bottom + 8
  return (
    <div className="mpop-wrap" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="mpop" style={{ left, top, width: w }}>
        <EquationBlock latex={latex} onChange={onChange} alwaysBar autoFocus size={22} />
        <div className="mpop-foot"><button className="btn" onClick={onDelete}>Remove</button><button className="primary" onClick={onClose}>Done</button></div>
      </div>
    </div>
  )
}
