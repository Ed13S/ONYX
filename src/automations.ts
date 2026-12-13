import type { Automation, Act, Note, Sched } from './types'
import type { Ask } from './Studio'
import { askJSON } from './ai'
import { generateQuiz, loadSaved, storeSaved } from './quizgen'
import { noteText, textToBlocks, block, uid } from './store'

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const clampN = (n: unknown, lo: number, hi: number, d: number) => Math.min(hi, Math.max(lo, Math.round(Number(n)) || d))
const timeOk = (t: unknown) => (/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(t)) ? String(t) : '18:00')
const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}` }

/** The most recent scheduled moment at or before `now` (null for manual automations). */
export function lastDue(s: Sched, now = Date.now()): number | null {
  if (s.kind === 'manual') return null
  if (s.kind === 'once') return s.at <= now ? s.at : null
  const [h, m] = s.time.split(':').map(Number), d = new Date(now); d.setHours(h, m, 0, 0)
  if (s.kind === 'daily') return d.getTime() <= now ? d.getTime() : d.getTime() - 864e5
  d.setDate(d.getDate() - ((d.getDay() - s.day + 7) % 7))
  return d.getTime() <= now ? d.getTime() : d.getTime() - 7 * 864e5
}
export const isDue = (a: Automation, now = Date.now()) => { const d = lastDue(a.sched, now); return a.enabled && d !== null && d > (a.lastRun ?? a.created) }

export const describeAct = (x: Act): string =>
  x.do === 'quiz' ? `make a ${x.count}-question quiz from ${x.scope === 'week' ? 'this week’s notes' : x.scope === 'note' ? 'your most recent note' : 'all your notes'}`
  : x.do === 'flashcards' ? `make ${x.count} flashcards from ${x.scope === 'week' ? 'this week’s notes' : 'all your notes'}`
  : x.do === 'summary' ? `write a summary of the last ${x.days} day${x.days > 1 ? 's' : ''} of notes`
  : x.do === 'note' ? `write a note called “${x.title}”` : `remind you: “${x.text}”`
export const describeSched = (s: Sched) => s.kind === 'manual' ? 'Only when you press Run' : s.kind === 'once' ? `Once, ${new Date(s.at).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : s.kind === 'daily' ? `Every day at ${clock(s.time)}` : `Every ${DAYS[s.day]} at ${clock(s.time)}`

/** Turn a plain-English request into a recipe made only of actions ONYX already has. */
export async function draftAutomation(ask: Ask, request: string): Promise<{ ok: true; a: Automation } | { ok: false; reason: string }> {
  const j = await askJSON<{ supported?: boolean; reason?: string; name?: string; schedule?: Record<string, unknown>; actions?: Record<string, unknown>[]; notifyEmail?: boolean }>(ask,
    `You turn a student's request into an ONYX automation. ONYX can ONLY do these actions: {"do":"quiz","scope":"week|note|all","count":5-20}, {"do":"flashcards","scope":"week|all","count":5-20}, {"do":"summary","days":1-30}, {"do":"note","title":"…","prompt":"what to write"}, {"do":"remind","text":"…"}. Schedule is {"kind":"once","date":"YYYY-MM-DD","time":"HH:MM"} for a single one-off ("tonight at 7:30", "tomorrow 8am"), or {"kind":"daily","time":"HH:MM"} or {"kind":"weekly","day":0-6 (0 is Sunday),"time":"HH:MM"} or {"kind":"manual"} (24-hour time: 7:30pm is 19:30, 7:30am is 07:30; only use 18:00 if no time is given). The student's current local date and time is ${new Date().toString()}. Reply with ONLY JSON: {"supported":true,"name":"short name","schedule":{…},"actions":[…],"notifyEmail":false} (notifyEmail true only if they asked for email). If the request needs anything else (messaging other people, editing or deleting files, spending money, running code, browsing the web), reply {"supported":false,"reason":"one plain sentence on what ONYX can't do here and what it can"}.`,
    [{ role: 'user', content: request }], x => x != null)
  if (!j) return { ok: false, reason: 'I couldn’t turn that into an automation. Try rephrasing, for example “every Sunday at 6pm, quiz me on this week’s notes”.' }
  if (!j.supported) return { ok: false, reason: j.reason || 'ONYX can’t automate that yet. It can make quizzes, flashcards and summaries, write notes and remind you, on a daily or weekly schedule.' }
  const acts: Act[] = []
  for (const x of j.actions || []) {
    if (x.do === 'quiz') acts.push({ do: 'quiz', scope: (['week', 'note', 'all'] as const).find(s => s === x.scope) || 'week', count: clampN(x.count, 5, 20, 10) })
    else if (x.do === 'flashcards') acts.push({ do: 'flashcards', scope: x.scope === 'all' ? 'all' : 'week', count: clampN(x.count, 5, 20, 10) })
    else if (x.do === 'summary') acts.push({ do: 'summary', days: clampN(x.days, 1, 30, 7) })
    else if (x.do === 'note' && x.title && x.prompt) acts.push({ do: 'note', title: String(x.title).slice(0, 80), prompt: String(x.prompt).slice(0, 400) })
    else if (x.do === 'remind' && x.text) acts.push({ do: 'remind', text: String(x.text).slice(0, 160) })
  }
  if (!acts.length) return { ok: false, reason: 'None of that is something ONYX can automate yet. It can make quizzes, flashcards and summaries, write notes and remind you.' }
  const sc = j.schedule || {}
  let once: number | null = null
  if (sc.kind === 'once') { const d = new Date(`${String(sc.date)}T${timeOk(sc.time)}:00`).getTime(); if (Number.isFinite(d)) once = d <= Date.now() ? d + 864e5 : d }
  const sched: Sched = once !== null ? { kind: 'once', at: once } : sc.kind === 'daily' ? { kind: 'daily', time: timeOk(sc.time) } : sc.kind === 'weekly' ? { kind: 'weekly', day: clampN(sc.day, 0, 6, 0), time: timeOk(sc.time) } : { kind: 'manual' }
  return { ok: true, a: { id: uid('a'), name: String(j.name || 'Automation').slice(0, 60), sched, acts, notifyApp: true, notifyEmail: !!j.notifyEmail, enabled: true, created: Date.now() } }
}

export interface RunCtx { ask: Ask; notes: Note[]; addNotes: (n: Note[]) => void }
const recent = (notes: Note[], days: number) => notes.filter(n => !n.aiDraft && Date.now() - n.updatedAt < days * 864e5)
const textOf = (ns: Note[]) => ns.map(n => `# ${n.title}\n${noteText(n)}`).join('\n\n')

/** Runs each action and returns one plain line per result (these become the notification). */
export async function runAutomation(a: Automation, c: RunCtx): Promise<string[]> {
  const out: string[] = []
  for (const x of a.acts) {
    try {
      if (x.do === 'remind') out.push(x.text)
      else if (x.do === 'quiz') {
        const pool = x.scope === 'week' ? recent(c.notes, 7) : x.scope === 'note' ? [...c.notes].sort((p, q) => q.updatedAt - p.updatedAt).slice(0, 1) : c.notes
        const src = textOf(pool.length ? pool : c.notes); if (src.trim().length < 40) { out.push('Skipped the quiz: no notes with enough text yet.'); continue }
        const qs = await generateQuiz(c.ask, { text: src, count: x.count, types: ['mc', 'tf', 'fill'], diff: 'mixed' })
        if (qs.length < 2) throw new Error('the AI’s quiz couldn’t be read')
        storeSaved([{ id: uid('q'), title: `${a.name} (${new Date().toLocaleDateString()})`, qs, best: -1, plays: 0, at: Date.now() }, ...loadSaved()])
        out.push(`Your quiz is ready: ${qs.length} questions. Open Quiz mode → Your quizzes.`)
      } else if (x.do === 'flashcards') {
        const pool = x.scope === 'week' ? recent(c.notes, 7) : c.notes, src = textOf(pool.length ? pool : c.notes)
        const j = await askJSON<{ front: string; back: string }[]>(c.ask, `Make exactly ${x.count} flashcards from the notes. Reply with ONLY a JSON array of {"front":"question","back":"short answer"}. Write maths as $latex$.`, [{ role: 'user', content: src.slice(0, 12000) }], v => Array.isArray(v) && v.length > 0)
        if (!j) throw new Error('couldn’t read the flashcards')
        const t = Date.now()
        c.addNotes([{ id: uid('n'), title: `Flashcards: ${a.name} (${new Date().toLocaleDateString()})`, parentId: null, blocks: [block('p', `${j.length} flashcards. Open Study tools → Flashcards to review them.`)], tags: ['ai-draft'], createdAt: t, updatedAt: t, aiDraft: true, cards: j.slice(0, x.count).map(k => ({ id: uid('c'), front: String(k.front), back: String(k.back), box: 0, due: t })) }])
        out.push(`${j.length} new flashcards are in a draft note.`)
      } else {
        const pool = x.do === 'summary' ? recent(c.notes, x.days) : [], src = x.do === 'summary' ? textOf(pool) : ''
        if (x.do === 'summary' && !src.trim()) { out.push(`No notes changed in the last ${x.days} day${x.days > 1 ? 's' : ''}, so no summary.`); continue }
        const r = await c.ask(x.do === 'summary' ? 'You write a clear study summary of the student’s recent notes in Markdown: "## Key points" bullets, "## Formulas" if any, "## Things to review". Maths as $latex$.' : 'You are an expert teacher writing study notes in Markdown with ## headings, bullets and a worked example. Maths as $latex$.',
          [{ role: 'user', content: x.do === 'summary' ? src.slice(0, 14000) : x.prompt }])
        const title = x.do === 'summary' ? `Summary: ${new Date().toLocaleDateString()}` : x.title, t = Date.now()
        c.addNotes([{ id: uid('n'), title, parentId: null, blocks: textToBlocks(r.text), tags: ['ai-draft'], createdAt: t, updatedAt: t, aiDraft: true, cards: [] }])
        out.push(`“${title}” was added as a draft note.`)
      }
    } catch (e) { out.push(`Couldn’t finish one step (${describeAct(x)}): ${(e as Error).message.replace('NO_PROVIDER', 'no AI set up')}`) }
  }
  return out
}
