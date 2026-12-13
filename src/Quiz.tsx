import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, Clock, Download, FileUp, Flag, Layers, Loader2, Play, RotateCcw, Sparkles, Trash2, X } from 'lucide-react'
import type { Card, Note, Settings } from './types'
import { aiReady } from './ai'
import { noteText, uid } from './store'
import { Md } from './Md'
import { attachmentPrompt, extract, type Attachment } from './extract'
import type { Ask } from './Studio'
import { cleanQs, generateQuiz, loadSaved, norm, shuffle, storeSaved as store, type Q, type QType, type Saved } from './quizgen'

type Ans = number | string | undefined

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** true / false for auto-graded types, null when the student has to mark it themselves. */
function grade(q: Q, a: Ans): boolean | null {
  if (a === undefined || a === '') return false
  if (q.t === 'mc' || q.t === 'tf') return a === q.a
  if (q.t === 'fill') { const g = norm(String(a)); return String(q.a).split(/\s*(?:\/|\|| or )\s*/).some(x => norm(x) === g) }
  return null
}

export function QuizMode({ note, notes, settings, ask, onClose, onCards, openSettings }: {
  note: Note; notes: Note[]; settings: Settings; ask: Ask; onClose: () => void; onCards: (c: Card[]) => void; openSettings: () => void
}) {
  const ready = aiReady(settings)
  const [screen, setScreen] = useState<'setup' | 'play' | 'result'>('setup')
  const [src, setSrc] = useState<'note' | 'pick' | 'dates' | 'file' | 'paste' | 'topic'>('note')
  const [picked, setPicked] = useState<string[]>([note.id]), [files, setFiles] = useState<Attachment[]>([]), [paste, setPaste] = useState(''), [topic, setTopic] = useState('')
  const [count, setCount] = useState(10), [types, setTypes] = useState<QType[]>(['mc', 'tf']), [diff, setDiff] = useState('mixed'), [mode, setMode] = useState<'practice' | 'exam'>('practice')
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [saved, setSaved] = useState<Saved[]>(loadSaved)
  const [title, setTitle] = useState(''), [qs, setQs] = useState<Q[]>([]), [sid, setSid] = useState('')
  const [idx, setIdx] = useState(0), [ans, setAns] = useState<Ans[]>([]), [checked, setChecked] = useState<boolean[]>([]), [marks, setMarks] = useState<(boolean | null)[]>([]), [flags, setFlags] = useState<boolean[]>([])
  const [secs, setSecs] = useState(0), [limit, setLimit] = useState(0), [took, setTook] = useState(0)
  const fileIn = useRef<HTMLInputElement>(null)

  const iso = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const [from, setFrom] = useState(iso(Date.now() - 6 * 864e5)), [to, setTo] = useState(iso(Date.now()))
  const preset = (days: number) => { setFrom(iso(Date.now() - (days - 1) * 864e5)); setTo(iso(Date.now())) }
  const dated = notes.filter(n => { const a = new Date(from + 'T00:00:00').getTime(), b = new Date(to + 'T23:59:59').getTime(); return (n.updatedAt >= a && n.updatedAt <= b) || (n.createdAt >= a && n.createdAt <= b) })
  const sourceText = () => {
    if (src === 'dates') return dated.map(n => `# ${n.title}\n${noteText(n)}`).join('\n\n')
    if (src === 'note') return noteText(note)
    if (src === 'pick') return notes.filter(n => picked.includes(n.id)).map(n => `# ${n.title}\n${noteText(n)}`).join('\n\n')
    if (src === 'file') return attachmentPrompt(files)
    if (src === 'paste') return paste
    return ''
  }
  const canGo = ready && types.length > 0 && (src === 'topic' ? !!topic.trim() : src === 'file' ? files.some(f => f.kind !== 'unsupported') : src === 'paste' ? paste.trim().length > 40 : src === 'pick' ? picked.length > 0 : src === 'dates' ? dated.reduce((t, n) => t + noteText(n).length, 0) > 40 : noteText(note).trim().length > 20)

  const start = (list: Q[], name: string, id: string, m = mode) => {
    setQs(list); setTitle(name); setSid(id); setIdx(0); setAns(list.map(() => undefined)); setChecked(list.map(() => false)); setMarks(list.map(() => null)); setFlags(list.map(() => false))
    setSecs(0); setLimit(m === 'exam' ? Math.max(60, list.length * 60) : 0); setScreen('play')
  }

  const generate = async () => {
    setBusy(true); setErr('')
    try {
      const text = sourceText().slice(0, 14000)
      const imgs = src === 'file' ? files.filter(f => f.kind === 'image').map(f => ({ mime: f.mime, data: f.data! })) : []
      const list = await generateQuiz(ask, { text, topic: src === 'topic' ? topic : undefined, count, types, diff, images: imgs })
      if (list.length < 2) throw new Error('The AI’s reply couldn’t be read as a quiz. Try again.')
      const name = (src === 'note' ? note.title : src === 'topic' ? topic : src === 'file' ? files[0]?.name.replace(/\.\w+$/, '') : src === 'dates' ? `Notes ${from} to ${to}` : src === 'pick' ? (picked.length > 1 ? `${notes.find(n => n.id === picked[0])?.title} + ${picked.length - 1} more` : notes.find(n => n.id === picked[0])?.title) : 'Pasted text') || 'Quiz'
      const id = uid('q'), s = [{ id, title: name + ' quiz', qs: list, best: -1, plays: 0, at: Date.now() }, ...saved]
      setSaved(s); store(s); start(list, name + ' quiz', id)
    } catch (e) { setErr((e as Error).message.replace('NO_PROVIDER', 'Add an AI key first.')) }
    setBusy(false)
  }

  // timer
  useEffect(() => {
    if (screen !== 'play') return
    const t = setInterval(() => setSecs(s => s + 1), 1000); return () => clearInterval(t)
  }, [screen])
  useEffect(() => { if (screen === 'play' && limit && secs >= limit) finish() }, [secs]) // eslint-disable-line

  const q = qs[idx]
  const setA = (v: Ans) => setAns(a => a.map((x, i) => i === idx ? v : x))
  const check = (i = idx) => {
    const g = grade(qs[i], ans[i]); setChecked(c => c.map((x, j) => j === i ? true : x)); setMarks(m => m.map((x, j) => j === i ? g : x))
  }
  const pickMc = (v: number) => { if (mode === 'practice') { if (checked[idx]) return; setAns(a => a.map((x, i) => i === idx ? v : x)); const g = v === q.a; setChecked(c => c.map((x, j) => j === idx ? true : x)); setMarks(m => m.map((x, j) => j === idx ? g : x)) } else setA(v) }
  const finish = () => {
    const mk = qs.map((qq, i) => mode === 'practice' && checked[i] ? marks[i] : grade(qq, ans[i]))
    setMarks(mk); setChecked(qs.map(() => true)); setTook(secs); setScreen('result')
    const sc = Math.round((mk.filter(Boolean).length / qs.length) * 100)
    setSaved(s => { const n = s.map(x => x.id === sid ? { ...x, best: Math.max(x.best, sc), plays: x.plays + 1 } : x); store(n); return n })
  }
  const score = marks.filter(Boolean).length, pct = qs.length ? Math.round((score / qs.length) * 100) : 0
  const next = () => idx < qs.length - 1 ? setIdx(idx + 1) : finish()

  // keyboard shortcuts while playing
  useEffect(() => {
    if (screen !== 'play' || !q) return
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea')) return
      const k = e.key.toLowerCase()
      if (q.o && /^[a-d1-4]$/.test(k)) { const n = /\d/.test(k) ? +k - 1 : k.charCodeAt(0) - 97; if (n < q.o.length) pickMc(n) }
      if (e.key === 'Enter' || e.key === 'ArrowRight') { if (mode === 'exam' || checked[idx] || !['short', 'fill'].includes(q.t)) { if (mode === 'exam' || checked[idx]) next() } }
      if (e.key === 'ArrowLeft' && idx > 0) setIdx(idx - 1)
    }
    addEventListener('keydown', h); return () => removeEventListener('keydown', h)
  })

  const missed = useMemo(() => qs.map((x, i) => ({ x, i })).filter(({ i }) => !marks[i]), [qs, marks])
  const answerText = (x: Q) => x.o ? x.o[x.a as number] : String(x.a)
  const toCards = () => {
    const base = missed.length ? missed : qs.map((x, i) => ({ x, i }))
    const cards: Card[] = base.map(({ x }) => ({ id: uid('c'), front: x.q.replace(/____/g, '…'), back: answerText(x) + (x.e ? `\n${x.e}` : ''), box: 0, due: Date.now() }))
    onCards([...note.cards, ...cards])
  }
  const exportMd = () => {
    const t = `# ${title}\n\n` + qs.map((x, i) => `${i + 1}. ${x.q}\n` + (x.o ? x.o.map((o, j) => `   ${'ABCD'[j]}. ${o}`).join('\n') + '\n' : '') + `   **Answer:** ${answerText(x)}${x.e ? ` — ${x.e}` : ''}\n`).join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/markdown' })); a.download = title.replace(/[^\w .-]/g, '') + '.md'; a.click()
  }
  const addFiles = async (fl: FileList | File[]) => { const got = await Promise.all(Array.from(fl).map(extract)); setFiles(f => [...f, ...got]) }

  const typeLabel: Record<QType, string> = { mc: 'Multiple choice', tf: 'True / False', fill: 'Fill in the blank', short: 'Short answer' }

  return (
    <div className="qz" role="dialog" aria-label="Quiz mode">
      <header className="qz-top">
        <button className="icon" onClick={() => { if (screen === 'play' && !confirm('Leave this quiz? Your progress will be lost.')) return; screen === 'setup' ? onClose() : setScreen('setup') }} title={screen === 'setup' ? 'Close' : 'Back'}>{screen === 'setup' ? <X size={20} /> : <ArrowLeft size={20} />}</button>
        <div className="qz-brand"><Sparkles size={16} /> {screen === 'setup' ? 'Quiz' : title}</div>
        {screen === 'play' && <div className="qz-time"><Clock size={15} /> {limit ? fmt(Math.max(0, limit - secs)) : fmt(secs)}</div>}
        {screen === 'setup' && <span />}
      </header>

      {screen === 'setup' && (
        <div className="qz-body">
          <h1>Make a quiz</h1>
          <p className="qz-sub">From your notes, a file, pasted text or just a topic. Practice with instant feedback, or sit it as a timed exam.</p>
          {!ready && <div className="err">Add an AI key to generate quizzes. <button className="link" onClick={() => { onClose(); openSettings() }}>Open settings</button></div>}
          <div className="qz-card">
            <div className="qz-tabs">{([['note', 'This note'], ['pick', 'Pick notes'], ['dates', 'By date'], ['file', 'Upload file'], ['paste', 'Paste text'], ['topic', 'Topic only']] as const).map(([k, l]) => <button key={k} className={src === k ? 'on' : ''} onClick={() => setSrc(k)}>{l}</button>)}</div>
            {src === 'note' && <p className="qz-hint">Quiz on “{note.title || 'Untitled'}”{noteText(note).trim().length <= 20 && ' (add some text to it first)'}.</p>}
            {src === 'pick' && <div className="qz-pick">{notes.filter(n => !n.aiDraft || true).map(n => <label key={n.id} className="check"><input type="checkbox" checked={picked.includes(n.id)} onChange={e => setPicked(p => e.target.checked ? [...p, n.id] : p.filter(x => x !== n.id))} /> {n.title || 'Untitled'}</label>)}</div>}
            {src === 'dates' && <div className="qz-pick">
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}><button className="btn" onClick={() => preset(1)}>Today</button><button className="btn" onClick={() => preset(7)}>Last 7 days</button><button className="btn" onClick={() => preset(30)}>Last 30 days</button></div>
              <div className="row" style={{ gap: 8, margin: '8px 0' }}><label className="field inline"><span>From</span><input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} /></label><label className="field inline"><span>To</span><input type="date" value={to} min={from} onChange={e => setTo(e.target.value)} /></label></div>
              <p className="qz-hint">{dated.length ? `${dated.length} note${dated.length > 1 ? 's' : ''} created or edited in this range: ` + dated.slice(0, 8).map(n => n.title || 'Untitled').join(', ') + (dated.length > 8 ? '…' : '') : 'No notes were created or edited in this range.'}</p></div>}
            {src === 'file' && <>
              <div className="qz-drop" onClick={() => fileIn.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); addFiles(e.dataTransfer.files) }}>
                <FileUp size={26} /><b>Drop PDFs, Word files, images or text here</b><small>or click to choose</small>
                <input ref={fileIn} type="file" hidden multiple accept="image/*,.pdf,.docx,.txt,.md,.csv,.json,text/*" onChange={e => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} /></div>
              {files.map(f => <div key={f.id} className="qz-file">{f.name}{f.kind === 'unsupported' && <span className="bad"> can’t read this type</span>}<button className="icon" onClick={() => setFiles(x => x.filter(y => y.id !== f.id))}><X size={14} /></button></div>)}</>}
            {src === 'paste' && <textarea rows={7} placeholder="Paste notes, an article or textbook text…" value={paste} onChange={e => setPaste(e.target.value)} />}
            {src === 'topic' && <input autoFocus placeholder="e.g. Transistors as switches, VCE Systems Engineering" value={topic} onChange={e => setTopic(e.target.value)} />}
          </div>
          <div className="qz-card qz-opts">
            <div><label>Questions</label><div className="seg">{[5, 10, 15, 20, 30].map(n => <button key={n} className={count === n ? 'on' : ''} onClick={() => setCount(n)}>{n}</button>)}</div></div>
            <div><label>Difficulty</label><div className="seg">{['easy', 'mixed', 'hard'].map(d => <button key={d} className={diff === d ? 'on' : ''} onClick={() => setDiff(d)}>{d}</button>)}</div></div>
            <div><label>Mode</label><div className="seg"><button className={mode === 'practice' ? 'on' : ''} onClick={() => setMode('practice')}>Practice</button><button className={mode === 'exam' ? 'on' : ''} onClick={() => setMode('exam')}>Timed exam</button></div></div>
            <div className="wide"><label>Question types</label><div className="seg">{(Object.keys(typeLabel) as QType[]).map(t => <button key={t} className={types.includes(t) ? 'on' : ''} onClick={() => setTypes(x => x.includes(t) ? x.filter(y => y !== t) : [...x, t])}>{typeLabel[t]}</button>)}</div></div>
          </div>
          {err && <p className="bad">{err}</p>}
          <button className="primary qz-go" disabled={!canGo || busy} onClick={generate}>{busy ? <><Loader2 size={17} className="spin" /> Writing your quiz…</> : <><Play size={17} /> Start quiz</>}</button>
          {saved.length > 0 && <>
            <h2>Your quizzes</h2>
            <div className="qz-list">{saved.map(s => <div key={s.id} className="qz-saved">
              <div><b>{s.title}</b><small>{s.qs.length} questions · played {s.plays}× {s.best >= 0 && `· best ${s.best}%`}</small></div>
              <button onClick={() => start(s.qs.map(x => x.t === 'mc' ? x : x), s.title, s.id)}><Play size={14} /> Play</button>
              <button className="icon" title="Delete" onClick={() => { const n = saved.filter(x => x.id !== s.id); setSaved(n); store(n) }}><Trash2 size={15} /></button></div>)}</div></>}
        </div>
      )}

      {screen === 'play' && q && (
        <div className="qz-body">
          <div className="qz-bar"><i style={{ width: `${((idx + (checked[idx] ? 1 : 0)) / qs.length) * 100}%` }} /></div>
          <div className="qz-meta"><span>Question {idx + 1} of {qs.length}</span><span className="qz-type">{typeLabel[q.t]}</span>
            {mode === 'exam' && <button className={'qz-flag ' + (flags[idx] ? 'on' : '')} onClick={() => setFlags(f => f.map((x, i) => i === idx ? !x : x))}><Flag size={14} /> {flags[idx] ? 'Flagged' : 'Flag'}</button>}</div>
          <div className="qz-card qz-q">
            <div className="qz-qtext"><Md text={q.q} /></div>
            {q.o && <div className="qz-options">{q.o.map((o, i) => {
              const done = mode === 'practice' && checked[idx], sel = ans[idx] === i
              const cls = done ? (i === q.a ? 'right' : sel ? 'wrong' : 'dim') : sel ? 'sel' : ''
              return <button key={i} className={'qz-opt ' + cls} onClick={() => pickMc(i)}><span className="qz-key">{q.t === 'tf' ? (i ? 'F' : 'T') : 'ABCD'[i]}</span><span className="qz-ot"><Md text={o} /></span>{done && i === q.a && <Check size={18} />}{done && sel && i !== q.a && <X size={18} />}</button>
            })}</div>}
            {(q.t === 'fill' || q.t === 'short') && <>
              {q.t === 'fill'
                ? <input className="qz-in" autoFocus placeholder="Type your answer" value={String(ans[idx] ?? '')} disabled={mode === 'practice' && checked[idx]} onChange={e => setA(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { if (mode === 'practice' && !checked[idx]) check(); else next() } }} />
                : <textarea className="qz-in" rows={4} placeholder="Write your answer…" value={String(ans[idx] ?? '')} disabled={mode === 'practice' && checked[idx]} onChange={e => setA(e.target.value)} />}
              {mode === 'practice' && !checked[idx] && <button className="primary" onClick={() => check()}>{q.t === 'short' ? 'Show model answer' : 'Check'}</button>}
            </>}
            {mode === 'practice' && checked[idx] && (
              <div className={'qz-fb ' + (marks[idx] === true ? 'ok' : marks[idx] === false ? 'no' : '')}>
                <b>{marks[idx] === true ? 'Correct!' : marks[idx] === false ? 'Not quite.' : 'Compare with the model answer'}</b>
                {q.t !== 'mc' && q.t !== 'tf' && <p><b>Answer:</b> <Md text={String(q.a)} /></p>}
                {q.e && <div className="qz-exp"><Md text={q.e} /></div>}
                {q.t === 'short' && marks[idx] === null && <div className="rate"><button onClick={() => setMarks(m => m.map((x, i) => i === idx ? true : x))}><Check size={14} /> I got it</button><button onClick={() => setMarks(m => m.map((x, i) => i === idx ? false : x))}><X size={14} /> I missed it</button></div>}
              </div>)}
          </div>
          <div className="qz-nav">
            <button disabled={idx === 0} onClick={() => setIdx(idx - 1)}><ArrowLeft size={16} /> Back</button>
            {mode === 'exam' && <div className="qz-dots">{qs.map((_, i) => <button key={i} className={(i === idx ? 'cur ' : '') + (ans[i] !== undefined && ans[i] !== '' ? 'done ' : '') + (flags[i] ? 'flag' : '')} onClick={() => setIdx(i)}>{i + 1}</button>)}</div>}
            {mode === 'exam' || checked[idx]
              ? <button className="primary" disabled={mode === 'practice' && q.t === 'short' && marks[idx] === null} onClick={next}>{idx === qs.length - 1 ? 'Finish' : 'Next'} <ArrowRight size={16} /></button>
              : <button onClick={() => { if (confirm('Skip this question?')) { setChecked(c => c.map((x, i) => i === idx ? true : x)); setMarks(m => m.map((x, i) => i === idx ? false : x)) } }}>Skip</button>}
          </div>
        </div>
      )}

      {screen === 'result' && (
        <div className="qz-body">
          <div className="qz-card qz-score">
            <svg viewBox="0 0 120 120" width="150" height="150"><circle cx="60" cy="60" r="52" className="qz-ring bg" /><circle cx="60" cy="60" r="52" className="qz-ring" strokeDasharray={`${(pct / 100) * 327} 327`} transform="rotate(-90 60 60)" style={{ stroke: pct >= 80 ? 'var(--ok, #4fd1a5)' : pct >= 50 ? '#f5a65b' : '#f06c9b' }} /><text x="60" y="68" textAnchor="middle" className="qz-pct">{pct}%</text></svg>
            <div><h2>{pct >= 90 ? 'Outstanding!' : pct >= 75 ? 'Great work' : pct >= 50 ? 'Getting there' : 'Keep practising'}</h2>
              <p>{score} of {qs.length} correct · {fmt(took)}</p>
              <div className="rate">
                <button className="primary" onClick={() => start(shuffle(qs), title, sid)}><RotateCcw size={14} /> Retake</button>
                {missed.length > 0 && <button onClick={() => start(missed.map(m => m.x), title + ' (missed)', sid)}>Retry {missed.length} missed</button>}
                <button onClick={() => { toCards(); alert('Added to this note’s flashcards.') }}><Layers size={14} /> {missed.length ? 'Missed → flashcards' : 'All → flashcards'}</button>
                <button onClick={exportMd}><Download size={14} /> Export</button>
                <button onClick={() => setScreen('setup')}>New quiz</button></div></div>
          </div>
          <h2>Review</h2>
          {qs.map((x, i) => <details key={i} className={'qz-card qz-rev ' + (marks[i] ? 'ok' : marks[i] === false ? 'no' : '')} open={!marks[i]}>
            <summary><span className="qz-dot">{marks[i] ? <Check size={14} /> : marks[i] === false ? <X size={14} /> : '?'}</span><span className="qz-rt"><Md text={`${i + 1}. ${x.q}`} /></span><ChevronDown size={16} /></summary>
            <p><b>Your answer:</b> {ans[i] === undefined || ans[i] === '' ? <i>no answer</i> : x.o ? x.o[ans[i] as number] : String(ans[i])}</p>
            <p><b>Correct answer:</b> <Md text={answerText(x)} /></p>
            {x.e && <div className="qz-exp"><Md text={x.e} /></div>}
            {x.t === 'short' && marks[i] === null && <div className="rate"><button onClick={() => setMarks(m => m.map((v, j) => j === i ? true : v))}>I got it</button><button onClick={() => setMarks(m => m.map((v, j) => j === i ? false : v))}>I missed it</button></div>}
          </details>)}
        </div>
      )}
    </div>
  )
}
