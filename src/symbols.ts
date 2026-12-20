// LaTeX and keyboard shortcuts that turn into real symbols. Used while typing, on paste, in chat and for AI-written notes.
const SYM: Record<string, string> = Object.fromEntries(`alpha:α beta:β gamma:γ delta:δ epsilon:ε varepsilon:ε zeta:ζ eta:η theta:θ vartheta:ϑ iota:ι kappa:κ lambda:λ mu:μ nu:ν xi:ξ pi:π rho:ρ sigma:σ tau:τ upsilon:υ phi:φ varphi:φ chi:χ psi:ψ omega:ω
Gamma:Γ Delta:Δ Theta:Θ Lambda:Λ Xi:Ξ Pi:Π Sigma:Σ Phi:Φ Psi:Ψ Omega:Ω ohm:Ω micro:µ
times:× div:÷ pm:± mp:∓ cdot:· leq:≤ le:≤ geq:≥ ge:≥ neq:≠ ne:≠ approx:≈ equiv:≡ propto:∝ sim:∼ infty:∞ partial:∂ nabla:∇ degree:° circ:° angle:∠ perp:⊥ parallel:∥
to:→ rightarrow:→ leftarrow:← leftrightarrow:↔ Rightarrow:⇒ Leftarrow:⇐ Leftrightarrow:⇔ uparrow:↑ downarrow:↓ implies:⇒ iff:⇔ therefore:∴ because:∵
in:∈ notin:∉ forall:∀ exists:∃ cup:∪ cap:∩ subset:⊂ emptyset:∅ hbar:ℏ ell:ℓ sqrt:√ sum:∑ int:∫ prod:∏ ldots:… dots:… degC:°C`.split(/\s+/).map(p => p.split(':') as [string, string]))
export const symbolFor = (name: string) => SYM[name] ?? null

/** \( … \) → $…$ and \[ … \] → $$…$$ */
export const normMath = (t: string) => t.replace(/\\\[([\s\S]*?)\\\]/g, (_, m) => '\n$$' + m.trim() + '$$\n').replace(/\\\(([\s\S]*?)\\\)/g, (_, m) => '$' + m.trim() + '$')

const KEEP = /(\$\$[\s\S]*?\$\$|\$(?!\s)[^$\n]*?[^\s$\\]\$|```[\s\S]*?```|`[^`\n]*`)/g   // math and code are left alone
const plain = (t: string, fn: (s: string) => string) => t.split(KEEP).map((s, i) => (i % 2 ? s : fn(s))).join('')
const STRUCT = /\\(?:d?frac|sqrt|vec|hat|bar|overline|text|mathrm)(?:\[[^\]]*\])?(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})+(?:\^\{?-?\w+\}?|_\{?\w+\}?)*/g
const NAME = /\\([A-Za-z]+)(?![A-Za-z{])/g

/** Whole-text pass: wraps structural LaTeX (\frac{a}{b}, \sqrt{x}) in $…$ and swaps bare \alpha, \omega, \to … for the symbol. */
export function symbolize(text: string): string {
  if (!text.includes('\\')) return text
  let t = plain(normMath(text), s => s.replace(STRUCT, m => '$' + m + '$'))
  t = plain(t, s => s.replace(NAME, (m, n) => SYM[n] ?? m))
  return t
}

/** The word just typed (no spaces). Returns what it should become, or null to leave it. */
export function fixToken(tok: string): string | null {
  let m: RegExpMatchArray | null
  if ((m = tok.match(/^\\([A-Za-z]+)$/)) && SYM[m[1]]) return SYM[m[1]]
  if (/^\\(?:d?frac|sqrt|vec|hat|bar|overline|text|mathrm)/.test(tok) && symbolize(tok) !== tok && /^\$/.test(symbolize(tok))) return symbolize(tok)
  if ((m = tok.match(/^([A-Za-z][A-Za-z0-9]?)\^(-?\d{1,2})$/))) return `$${m[1]}^{${m[2]}}$`
  return null
}
/** Two keys that make one symbol: -> <= >= != +- => ~= */
export const PAIRS: Record<string, string> = { '->': '→', '<-': '←', '<=': '≤', '>=': '≥', '!=': '≠', '+-': '±', '=>': '⇒', '~=': '≈' }
