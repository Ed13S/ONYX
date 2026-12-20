import { symbolize } from './symbols'
import { Sim } from './Sim'
import { extractHtml } from './diagram'
import { Fragment, type ReactNode } from 'react'
import { InlineMath } from './Equation'
import { sanitizeSvg } from './diagram'

const MATH = /(?<![\\$])\$(?!\s)([^$\n]*?[^\s$\\])\$(?!\d)/g
const norm = (t: string) => symbolize(normOld(t))
const normOld = (t: string) => t.replace(/\\\[([\s\S]*?)\\\]/g, (_, m) => '\n$$' + m.trim() + '$$\n').replace(/\\\(([\s\S]*?)\\\)/g, (_, m) => '$' + m.trim() + '$')

function styled(s: string, k: string): ReactNode[] {
  const out: ReactNode[] = []; const re = /(\*\*[^*]+\*\*)|(`[^`]+`)|(\*[^*\s][^*]*\*)/g; let last = 0, m: RegExpExecArray | null, i = 0
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index))
    const t = m[0]
    out.push(t.startsWith('**') ? <b key={k + i++}>{t.slice(2, -2)}</b> : t.startsWith('`') ? <code key={k + i++}>{t.slice(1, -1)}</code> : <i key={k + i++}>{t.slice(1, -1)}</i>)
    last = m.index + t.length
  }
  if (last < s.length) out.push(s.slice(last)); return out
}
function inline(s: string, k: string): ReactNode[] {
  const out: ReactNode[] = []; let last = 0, m: RegExpExecArray | null, i = 0; MATH.lastIndex = 0
  while ((m = MATH.exec(s))) { if (m.index > last) out.push(...styled(s.slice(last, m.index), k + 's' + i)); out.push(<InlineMath key={k + 'm' + i++} latex={m[1]} />); last = MATH.lastIndex }
  if (last < s.length) out.push(...styled(s.slice(last), k + 'e')); return out
}

export function Md({ text, onSvg, onSim }: { text: string; onSvg?: (svg: string) => void; onSim?: (html: string) => void }) {
  const lines = norm(text).split('\n'); const els: ReactNode[] = []
  let list: { ordered: boolean; items: ReactNode[] } | null = null; let i = 0; let key = 0
  const flush = () => { if (list) { const L = list; els.push(L.ordered ? <ol key={key++}>{L.items}</ol> : <ul key={key++}>{L.items}</ul>); list = null } }
  while (i < lines.length) {
    const l = lines[i], t = l.trim()
    if (/^```/.test(t)) {
      flush(); const lang = t.slice(3).trim().toLowerCase(); const body: string[] = []; i++
      while (i < lines.length && !/^```/.test(lines[i].trim())) body.push(lines[i++]); i++
      const src = body.join('\n')
      if (lang === 'svg' || /^\s*<svg/i.test(src)) els.push(<figure key={key++} className="svgfig"><div dangerouslySetInnerHTML={{ __html: sanitizeSvg(src) }} />{onSvg && <button className="btn" onClick={() => onSvg(sanitizeSvg(src))}>Add diagram to note</button>}</figure>)
      else if ((lang === 'html' || /^\s*<!doctype html/i.test(src)) && extractHtml('```html\n' + src + '\n```')) els.push(<div key={key++}><Sim html={src} compact />{onSim && <button className="btn" onClick={() => onSim(src)}>Add simulation to note</button>}</div>)
      else els.push(<pre key={key++}><code>{src}</code></pre>)
      continue
    }
    let m: RegExpMatchArray | null
    if ((m = t.match(/^\$\$(.+)\$\$$/))) { flush(); els.push(<div key={key++} className="md-eq"><InlineMath latex={m[1].trim()} display /></div>) }
    else if ((m = t.match(/^(#{1,6})\s+(.*)/))) { flush(); const n = Math.min(m[1].length, 3); const C = (['h3', 'h4', 'h5'] as const)[n - 1]; els.push(<C key={key++} className="md-h">{inline(m[2], 'h' + key)}</C>) }
    else if ((m = t.match(/^[-*+•]\s+(.*)/))) { if (!list || list.ordered) { flush(); list = { ordered: false, items: [] } } list.items.push(<li key={key++}>{inline(m[1], 'l' + key)}</li>) }
    else if ((m = t.match(/^\d+[.)]\s+(.*)/))) { if (!list || !list.ordered) { flush(); list = { ordered: true, items: [] } } list.items.push(<li key={key++}>{inline(m[1], 'l' + key)}</li>) }
    else if ((m = t.match(/^>\s?(.*)/))) { flush(); els.push(<blockquote key={key++}>{inline(m[1], 'q' + key)}</blockquote>) }
    else if (!t) flush()
    else if (/^[-*_]{3,}$/.test(t)) { flush(); els.push(<hr key={key++} />) }
    else { flush(); els.push(<p key={key++}>{inline(t, 'p' + key)}</p>) }
    i++
  }
  flush()
  return <Fragment>{els}</Fragment>
}
