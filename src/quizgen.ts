import type { Ask } from './Studio'
import { askJSON } from './ai'

export type QType = 'mc' | 'tf' | 'short' | 'fill'
export interface Q { t: QType; q: string; o?: string[]; a: number | string; e?: string }
export interface Saved { id: string; title: string; qs: Q[]; best: number; plays: number; at: number }
export const QUIZ_LS = 'onyx.quizzes.v1'
export const loadSaved = (): Saved[] => { try { return JSON.parse(localStorage.getItem(QUIZ_LS) || '[]') } catch { return [] } }
export const storeSaved = (s: Saved[]) => { try { localStorage.setItem(QUIZ_LS, JSON.stringify(s.slice(0, 40))) } catch { /* full */ } }

export const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s.]/gu, '').replace(/\s+/g, ' ').trim()
export const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }

export function cleanQs(raw: unknown, shuf: boolean): Q[] {
  const arr = Array.isArray(raw) ? raw : (raw as { questions?: unknown[] })?.questions
  if (!Array.isArray(arr)) return []
  const out: Q[] = []
  for (const r of arr as Record<string, unknown>[]) {
    const t = String(r.t || r.type || 'mc').toLowerCase().slice(0, 2), q = String(r.q || r.question || '').trim(), e = r.e || r.explanation ? String(r.e || r.explanation) : undefined
    if (!q) continue
    if (t === 'tf') { const a = r.a === true || /^true$/i.test(String(r.a)); out.push({ t: 'tf', q, o: ['True', 'False'], a: a ? 0 : 1, e }) }
    else if (t === 'mc') {
      const o = (Array.isArray(r.o) ? r.o : Array.isArray(r.options) ? r.options : []).map(String), ai = typeof r.a === 'number' ? r.a : o.findIndex(x => norm(x) === norm(String(r.a)))
      if (o.length < 2 || ai < 0 || ai >= o.length) continue
      const idx = o.map((_, i) => i), order = shuf ? shuffle(idx) : idx
      out.push({ t: 'mc', q, o: order.map(i => o[i]), a: order.indexOf(ai), e })
    } else if (t === 'fi') { if (r.a != null) out.push({ t: 'fill', q: /_{2,}/.test(q) ? q : q + ' ____', a: String(r.a), e }) }
    else if (r.a != null) out.push({ t: 'short', q, a: String(r.a), e })
  }
  return out
}


const TDESC: Record<QType, string> = { mc: 'mc (multiple choice, exactly 4 options, "a" is the index 0-3 of the right one)', tf: 'tf (true/false statement, "a" is true or false)', short: 'short (open question, "a" is a model answer in 1-2 sentences)', fill: 'fill (sentence containing ____ for the missing word or phrase, "a" is that word)' }

/** Writes a quiz in small batches (reliable on free models). Shared by Quiz mode and automations. */
export async function generateQuiz(ask: Ask, o: { text?: string; topic?: string; count: number; types: QType[]; diff: string; images?: { mime: string; data: string }[] }): Promise<Q[]> {
  const parts = Math.ceil(o.count / 8), list: Q[] = []
  for (let k = 0; k < parts; k++) {
    const n = Math.min(8, o.count - list.length); if (n <= 0) break
    const sys = `You write accurate, exam-quality quiz questions. Reply with ONLY a JSON array of exactly ${n} items: {"t":"mc|tf|short|fill","q":"question","o":["…"],"a":…,"e":"one short sentence explaining the answer"}. Use only these types, mixed roughly evenly: ${o.types.map(t => TDESC[t]).join('; ')}. Difficulty: ${o.diff}. ${parts > 1 ? `This is part ${k + 1} of ${parts}: cover a different part of the source from the others. ` : 'Cover the whole source, not just the start. '}Make wrong options plausible. Write maths as $latex$. No duplicate questions.${list.length ? ` Already asked (do not repeat): ${list.map(x => x.q.slice(0, 50)).join(' | ')}` : ''}`
    const user = o.topic && !o.text ? `Topic: ${o.topic}` : `Source material:\n${(o.text || '').slice(0, 14000)}${o.images?.length ? '\n(see attached images too)' : ''}`
    const got = await askJSON<unknown>(ask, sys, [{ role: 'user', content: user, ...(o.images?.length ? { images: o.images } : {}) }], j => cleanQs(j, true).length > 0)
    list.push(...cleanQs(got, true).slice(0, n))
  }
  return list
}
