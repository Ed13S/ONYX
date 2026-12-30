import { useEffect, useRef, useState } from 'react'
import { BookOpen, Check, ChevronDown, Download, FileText, GraduationCap, Headphones, Layers, Loader2, Network, Paperclip, Play, RotateCcw, Send, Settings as Cog, Sparkles, Square, Trash2, X } from 'lucide-react'
import type { Block, Card, Note, Settings, Vault } from './types'
import { AGENT_PROMPT, applyRun, describe, runAgent, toggleRun, vaultIndex, type AgentInfo } from './agent'
import { aiReady, APP_HELP, localTutor, NOTE_WRITER, parseJSON, TUTOR, usableProviders, type AIResult, type Msg } from './ai'
import { noteText, textToBlocks, firstHeading, uid } from './store'
import { Modal } from './ui'
import { Md } from './Md'
import { attachmentPrompt, extract, type Attachment } from './extract'
import { extractSims, extractSvg } from './diagram'
import type { SimItem } from './store'

export type Ask = (system: string, msgs: Msg[]) => Promise<AIResult>
export type Notify = (text: string, action?: { label: string; run: () => void }) => void
interface Props {
  note: Note; notes: Note[]; settings: Settings; ask: Ask; notify: Notify
  onSettings: (s: Settings) => void; openSettings: () => void
  onCards: (cards: Card[]) => void
  onAppend: (blocks: Block[]) => void
  onDraft: (title: string, blocks: Block[]) => void
  onSvg: (svg: string, name: string) => void
  onAIDiagram: () => void
  onQuiz: () => void
  onAutomation: (request: string) => Promise<string>
  onSim: (html: SimItem | SimItem[]) => void
  onBuild: (request: string, ctx?: string) => Promise<{ title: string; pages: number }>
  openMap: () => void
  getVault: () => Vault; setVault: (v: Vault) => void
  tab: 'chat' | 'study'; setTab: (t: 'chat' | 'study') => void
}
type Chat = { role: 'user' | 'assistant'; content: string; display?: string; files?: string[]; images?: { mime: string; data: string }[]; meta?: string; pivot?: boolean; agent?: AgentInfo & { undone?: boolean } }

export function Studio(p: Props) {
  return (
    <div className="studio">
      <div className="studio-tabs">
        <button className={p.tab === 'chat' ? 'on' : ''} onClick={() => p.setTab('chat')}><Sparkles size={15} /> Tutor</button>
        <button className={p.tab === 'study' ? 'on' : ''} onClick={() => p.setTab('study')}><GraduationCap size={15} /> Study tools</button>
      </div>
      {p.tab === 'chat' ? <ChatPane {...p} /> : <StudyPane {...p} />}
    </div>
  )
}

function ChatPane({ note, settings, ask, notify, onSettings, openSettings, onAppend, onDraft, onSvg, onBuild, onSim, onAutomation, getVault, setVault }: Props) {
  const store = useRef<Record<string, Chat[]>>({})
  const [, force] = useState(0)
  const [q, setQ] = useState(''), [busy, setBusy] = useState(false), [menu, setMenu] = useState(false)
  const [atts, setAtts] = useState<Attachment[]>([]), [reading, setReading] = useState(false)
  const end = useRef<HTMLDivElement>(null), pick = useRef<HTMLInputElement>(null)
  const msgs = store.current[note.id] || []
  const ready = aiReady(settings)
  const provs = usableProviders(settings)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length, busy, note.id])

  const addFiles = async (files: FileList | File[]) => {
    setReading(true)
    const got = await Promise.all(Array.from(files).map(extract))
    setAtts(a => [...a, ...got]); setReading(false)
    const bad = got.filter(g => g.kind === 'unsupported'); if (bad.length) notify(`Can’t read ${bad.map(b => b.name).join(', ')}. PDF, Word, text and images work.`)
  }

  const agentMode = settings.agent ?? 'auto'
  const cycleAgent = () => { const n = agentMode === 'auto' ? 'ask' : agentMode === 'ask' ? 'off' : 'auto'; onSettings({ ...settings, agent: n }); notify(n === 'auto' ? 'Agent: I make safe changes myself and you can undo them.' : n === 'ask' ? 'Agent: I show you what I would do and wait for your OK.' : 'Agent off: I only answer, I never change your notes.') }
  const patchMsg = (i: number, f: (m: Chat) => Chat) => { store.current[note.id] = (store.current[note.id] || []).map((m, k) => k === i ? f(m) : m); force(x => x + 1) }
  const approve = (i: number) => { const m = msgs[i]; if (!m.agent?.pending) return; const r = applyRun(getVault, setVault, m.agent.pending, note.id, 'approved plan'); patchMsg(i, x => ({ ...x, agent: { items: [...(x.agent?.items || []), ...r.items], runId: r.runId || x.agent?.runId } })); if (r.runId) notify('Done. You can undo it any time.', { label: 'Undo', run: () => { toggleRun(getVault, setVault, r.runId!); notify('Undone.') } }) }
  const undo = (i: number) => { const id = msgs[i].agent?.runId; if (!id) return; const run = toggleRun(getVault, setVault, id); if (run) patchMsg(i, x => ({ ...x, agent: { ...x.agent!, undone: !!run.undone } })) }
  const send = async (text: string) => {
    if ((!text.trim() && !atts.length) || busy) return
    const usable = atts.filter(a => a.kind !== 'unsupported')
    const content = text.trim() + attachmentPrompt(usable)
    const images = usable.filter(a => a.kind === 'image').map(a => ({ mime: a.mime, data: a.data! }))
    const hist: Chat[] = [...msgs, { role: 'user', content: content || 'Please look at the attached file.', display: text.trim(), files: usable.map(a => a.name), images }]
    store.current[note.id] = hist; setQ(''); setAtts([]); force(x => x + 1)
    if (!ready) { store.current[note.id] = [...hist, { role: 'assistant', content: localTutor(noteText(note), text) }]; force(x => x + 1); return }
    setBusy(true)
    const auto = settings.autoApply !== false
    if (/\b(every (day|night|morning|evening|week|weekday|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|each (day|week)|daily|weekly|automat(e|ion)|on a schedule|remind me)\b/i.test(text) && !/mind ?map/i.test(text)) {
      let reply: string
      try { reply = await onAutomation(text.trim()) } catch (e) { reply = 'Couldn’t set that up: ' + (e as Error).message.replace('NO_PROVIDER', 'no AI set up.') }
      store.current[note.id] = [...hist, { role: 'assistant', content: reply }]; setBusy(false); force(x => x + 1); return
    }
    // autonomous: "make a mind map of X" builds the map and every linked page straight away
    if (auto && /\b(mind ?map|concept map|topic map)\b/i.test(text) && /\b(make|create|build|generate|write|draw|produce|do|give)\b/i.test(text)) {
      try {
        const r = await onBuild(text.trim(), usable.length ? attachmentPrompt(usable) : noteText(note).slice(0, 4000))
        store.current[note.id] = [...hist, { role: 'assistant', content: `Done. I built **${r.title}** as a mind map with ${r.pages} linked pages . I’m writing the full pages in the background (overview, key ideas, formulas, a worked example, common mistakes and a quick check for each). Click a node’s ↗ badge to open its page.` }]
      } catch (e) { store.current[note.id] = [...hist, { role: 'assistant', content: 'Couldn’t build that: ' + (e as Error).message.replace('NO_PROVIDER', 'no AI set up.') }] }
      setBusy(false); force(x => x + 1); return
    }
    try {
      const aboutApp = /\b(onyx|how (do|can|should) i|how to|where (is|are|do|can)|what does .* (button|do)|can'?t (find|see)|not working|doesn'?t work|help me (use|with the app)|settings?|sync|mcp|install)\b/i.test(text) && !/\b(explain|teach|derive|solve|calculate)\b/i.test(text)
      const sys = TUTOR + (aboutApp ? '\n\n' + APP_HELP : '') + (usable.length ? '\n\n' + NOTE_WRITER : '') + `\n\nThe student's open note, "${note.title}":\n"""\n${noteText(note).slice(0, usable.length ? 6000 : 12000)}\n"""`
      const api: Msg[] = hist.slice(-10).map((m, i, arr) => ({ role: m.role, content: m.content, ...(m.images?.length && i >= arr.length - 2 ? { images: m.images } : {}) }))
      let r: AIResult, agentInfo: AgentInfo | undefined, agentText: string | undefined
      if (agentMode !== 'off') {
        const ar = await runAgent({ askFn: m => ask(sys + '\n\n' + AGENT_PROMPT + vaultIndex(getVault(), note.id), m), history: api, get: getVault, set: setVault, activeId: note.id, mode: agentMode, request: text })
        r = ar.result; agentInfo = ar.info; agentText = ar.text
        if (agentInfo.runId) notify(`AI changed ${agentInfo.items.filter(i => !i.startsWith('Skipped')).length} thing(s) in your notes`, { label: 'Undo', run: () => { toggleRun(getVault, setVault, agentInfo!.runId!); notify('Undone.') } })
      } else r = await ask(sys, api)
      if (agentText !== undefined) r = { ...r, text: agentText }
      let extra = ''
      if (auto && !agentInfo?.items.length) {
        const svg = extractSvg(r.text), htmls = !svg && /```html/i.test(r.text) ? extractSims(r.text) : []
        if (htmls.length) { onSim(htmls); extra = htmls.length > 1 ? `\n\n*${htmls.length} simulations added to your note.*` : '\n\n*Simulation added to your note.*' }
        else if (svg) { onSvg(svg, 'diagram'); extra = '\n\n*Diagram added to your note.*' }
        else if (/\b(write|make|create|generate|turn)\b[^.?]*\bnotes?\b/i.test(text) && r.text.length > 300) { onDraft(firstHeading(r.text) || note.title + ' notes', textToBlocks(r.text)); extra = '\n\n*Saved to your vault as a draft.*' }
      }
      store.current[note.id] = [...hist, { role: 'assistant', content: r.text + extra, meta: `${r.provider} · ${r.model}`, pivot: r.pivoted, agent: agentInfo && (agentInfo.items.length || agentInfo.pending) ? agentInfo : undefined }]
    } catch (e) {
      store.current[note.id] = [...hist, { role: 'assistant', content: 'Couldn’t reach an AI provider. ' + (e as Error).message.replace('NO_PROVIDER', 'None is set up.') }]
    }
    setBusy(false); force(x => x + 1)
  }

  const clear = () => {
    const old = store.current[note.id]; store.current[note.id] = []; setAtts([]); force(x => x + 1)
    notify('Chat cleared', { label: 'Undo', run: () => { store.current[note.id] = old; force(x => x + 1) } })
  }
  const exportChat = () => {
    const t = `# Chat: ${note.title}\n\n` + msgs.map(m => `**${m.role === 'user' ? 'You' : 'ONYX'}:** ${m.display ?? m.content}`).join('\n\n') + '\n\n---\n\n## Note\n\n' + noteText(note)
    const name = (note.title || 'chat').replace(/[^\w .-]/g, '') + '-chat.md'
    notify(`“${name}” is ready`, { label: 'Download', run: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/markdown' })); a.download = name; a.click() } })
  }
  const chips = atts.length
    ? ['Write well-structured notes from this file', 'Summarise this file', 'Make a quiz from this file']
    : ['Teach me this topic step by step', 'Give me a worked example', 'Quiz me', 'Draw a diagram of this']

  return (
    <div className="chat" onDragOver={e => e.preventDefault()} onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files) } }}>
      <div className="msgs">
        {!msgs.length && (
          <div className="intro"><div className="orb">✦</div><h3>Learn from “{note.title || 'this note'}”</h3>
            <p>Ask anything, attach a PDF, Word file or photo, and I’ll teach you or turn it into structured notes.</p>
            {!ready && <button className="banner" onClick={openSettings}><Cog size={14} /> Add an AI key for full answers</button>}</div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={'msg ' + m.role}>
            <div className="bubble">
              {m.files?.map(f => <span key={f} className="fchip"><FileText size={12} /> {f}</span>)}
              {m.role === 'user' ? (m.display ?? m.content) : <Md text={m.content} onSvg={svg => onSvg(svg, 'diagram')} onSim={onSim} />}
            </div>
            {m.agent && <div className="agentcard">
              {m.agent.items.length > 0 && <><b>{m.agent.undone ? 'Undone' : 'Done'}</b><ul>{m.agent.items.map((t, k) => <li key={k} className={t.startsWith('Skipped') ? 'skip' : ''}>{t}</li>)}</ul>
                {m.agent.runId && <button className="btn" onClick={() => undo(i)}>{m.agent.undone ? 'Redo these changes' : 'Undo all of this'}</button>}</>}
              {m.agent.pending && <><b>{m.agent.items.length ? 'Needs your OK' : 'Here is what I would do'}</b><ul>{m.agent.pending.map((a, k) => <li key={k}>{describe(a)}</li>)}</ul>
                <button className="btn primary" onClick={() => approve(i)}>Do it</button> <button className="btn" onClick={() => patchMsg(i, x => ({ ...x, agent: x.agent?.items.length ? { ...x.agent, pending: undefined } : undefined }))}>Skip</button></>}
            </div>}
            {m.role === 'assistant' && i > 0 && <div className="msg-foot">
              {m.pivot && <span className="pivot" title="Primary provider failed">via {m.meta}</span>}
              <button onClick={() => onAppend(textToBlocks(m.content))}>Add to note</button>
              <button onClick={() => onDraft(firstHeading(m.content) || 'AI notes', textToBlocks(m.content))}>Save as new note</button>
            </div>}
          </div>
        ))}
        {busy && <div className="msg assistant"><div className="bubble typing"><Loader2 size={14} className="spin" /> Thinking…</div></div>}
        <div ref={end} />
      </div>
      <div className="chips row">{chips.map(c => <button key={c} onClick={() => send(c)}>{c}</button>)}</div>
      <div className="composer">
        {(atts.length > 0 || reading) && <div className="atts">{atts.map(a => <span key={a.id} className={'fchip ' + (a.kind === 'unsupported' ? 'bad' : '')}><FileText size={12} /> {a.name}<button onClick={() => setAtts(x => x.filter(y => y.id !== a.id))}><X size={11} /></button></span>)}{reading && <Loader2 size={14} className="spin" />}</div>}
        <textarea rows={2} placeholder={atts.length ? 'What should I do with the file?' : 'Ask, or say “quiz me”…'} value={q} onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(q) } }}
          onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files) } }} />
        <div className="comp-foot">
          <input ref={pick} type="file" hidden multiple accept="image/*,.pdf,.docx,.txt,.md,.csv,.json,.html,.py,.js,.ts,.tex,text/*" onChange={e => { if (e.target.files) addFiles(e.target.files); e.target.value = '' }} />
          <button className="ghost" title="Attach files" onClick={() => pick.current?.click()}><Paperclip size={16} /></button>
          <button className="ghost" title="Download chat" onClick={exportChat} disabled={!msgs.length}><Download size={16} /></button>
          <button className={'agentpill ' + agentMode} title="Agent: can the AI change your notes? Click to switch" onClick={cycleAgent}>Agent: {agentMode === 'auto' ? 'Auto' : agentMode === 'ask' ? 'Ask first' : 'Off'}</button>
          <button className="ghost" title="Clear chat" onClick={clear} disabled={!msgs.length}><Trash2 size={16} /></button>
          <div className="spacer" />
          <div className="model-wrap">
            <button className="model" onClick={() => setMenu(!menu)}>{ready ? (settings.autoSelect ? 'Auto' : provs[0].name) : 'No AI'} <ChevronDown size={13} /></button>
            {menu && (
              <div className="model-menu" onMouseLeave={() => setMenu(false)}>
                <label className="check"><input type="checkbox" checked={settings.autoSelect} onChange={e => onSettings({ ...settings, autoSelect: e.target.checked })} /> Auto-select model</label>
                {provs.map((pr, i) => <button key={pr.id} className={i === 0 && !settings.autoSelect ? 'sel' : ''} onClick={() => { onSettings({ ...settings, autoSelect: false, chain: [pr.id, ...settings.providers.map(x => x.id).filter(x => x !== pr.id)] }); setMenu(false) }}>
                  <b>{pr.name}</b><small>{pr.model}</small>{i === 0 && <Check size={13} />}</button>)}
                <button onClick={() => { setMenu(false); openSettings() }}><Cog size={13} /> Manage models & keys</button>
              </div>)}
          </div>
          <button className="send" onClick={() => send(q)} disabled={(!q.trim() && !atts.length) || busy}><Send size={15} /></button>
        </div>
      </div>
    </div>
  )
}

function localCards(note: Note): Card[] {
  const out: Card[] = []
  note.blocks.forEach(b => {
    if (b.type === 'toggle' && b.text && b.body) out.push({ id: uid('c'), front: b.text, back: b.body, box: 0, due: 0 })
    const m = b.text.match(/^(.{2,60}?)\s*[:–—-]\s+(.{6,})$/); if (m && b.type !== 'h1' && b.type !== 'h2') out.push({ id: uid('c'), front: 'What is ' + m[1] + '?', back: m[2], box: 0, due: 0 })
    if (b.type === 'equation' && b.latex) out.push({ id: uid('c'), front: 'Write the equation from “' + note.title + '”', back: '$$' + b.latex + '$$', box: 0, due: 0 })
  })
  return out
}

function StudyPane({ note, notes, settings, ask, onCards, onDraft, openMap, setTab, onAIDiagram, onQuiz }: Props) {
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [review, setReview] = useState(false)
  const [audio, setAudio] = useState<string | null>(null)
  const ready = aiReady(settings)
  const due = note.cards.filter(c => c.due <= Date.now())
  const run = async (k: string, fn: () => Promise<void>) => { setBusy(k); setErr(''); try { await fn() } catch (e) { setErr((e as Error).message.replace('NO_PROVIDER', 'Add an AI key in Settings first.')) } setBusy(null) }

  const flash = () => run('cards', async () => {
    let cards: Card[] = []
    if (ready) {
      const r = await ask('You create study flashcards. Reply with ONLY a JSON array like [{"front":"…","back":"…"}]. 8 to 14 cards, covering the most testable facts. Plain text; write maths as $...$.', [{ role: 'user', content: `Make flashcards from this note:\n${noteText(note).slice(0, 12000)}` }])
      cards = (parseJSON<{ front: string; back: string }[]>(r.text) || []).filter(c => c.front && c.back).map(c => ({ id: uid('c'), front: String(c.front), back: String(c.back), box: 0, due: 0 }))
    }
    if (!cards.length) cards = localCards(note)
    if (!cards.length) throw new Error('Not enough content yet. Add some facts or dropdowns, or connect an AI.')
    onCards([...note.cards, ...cards])
  })
  const summary = (kind: string, prompt: string) => run(kind, async () => {
    const r = await ask(TUTOR, [{ role: 'user', content: `${prompt}\n\nSource note:\n${noteText(note).slice(0, 12000)}` }])
    onDraft(`${kind}: ${note.title}`, textToBlocks(r.text))
  })
  const podcast = () => run('audio', async () => {
    const r = await ask('You write lively, natural two-host study podcast scripts for spoken audio. Format every line as "ALEX: …" or "SAM: …". About 16 to 24 lines. The hosts react to each other ("Right!", "Hang on, why is that?"), use analogies, ask questions and vary sentence length. Write ONLY words to be spoken aloud: no markdown, no HTML, no dollar signs, no LaTeX, no symbols. Say equations in words, e.g. "V equals I times R" or "x equals negative b plus or minus the square root of b squared minus four a c, all over two a". No stage directions.', [{ role: 'user', content: `Make a study podcast about this note:\n${noteText(note).slice(0, 12000)}` }])
    setAudio(r.text)
  })

  const tools: { k: string; icon: React.ReactNode; title: string; sub: string; ai: boolean; go: () => void }[] = [
    { k: 'map', icon: <Network size={18} />, title: 'Mind map', sub: 'Open this note as an editable diagram', ai: false, go: openMap },
    { k: 'diagram', icon: <Sparkles size={18} />, title: 'AI diagram', sub: 'Mind map, flowchart or illustration', ai: true, go: onAIDiagram },
    { k: 'cards', icon: <Layers size={18} />, title: 'Make flashcards', sub: ready ? 'AI builds a deck from this note' : 'Built from your dropdowns and definitions', ai: false, go: flash },
    { k: 'Cornell notes', icon: <FileText size={18} />, title: 'Cornell notes', sub: 'Cues, notes and summary', ai: true, go: () => summary('Cornell notes', 'Rewrite this as Cornell notes: a "## Cues" list, a "## Notes" section with subsections, and a "## Summary".') },
    { k: 'Cheat sheet', icon: <BookOpen size={18} />, title: 'Exam cheat sheet', sub: 'Formulas and must-know facts', ai: true, go: () => summary('Cheat sheet', 'Make a one-page exam cheat sheet with key formulas and must-know facts only.') },
    { k: 'Summary', icon: <FileText size={18} />, title: 'Topic summary', sub: 'Short revision summary', ai: true, go: () => summary('Summary', 'Write a concise revision summary with headings and bullet points.') },
    { k: 'quiz', icon: <GraduationCap size={18} />, title: 'Quiz mode', sub: 'Practice or timed exam from this note, a file or a topic', ai: true, go: onQuiz },
    { k: 'audio', icon: <Headphones size={18} />, title: 'Audio overview', sub: 'Two-host study podcast you can listen to', ai: true, go: podcast },
  ]
  return (
    <div className="study">
      {err && <div className="err">{err}</div>}
      {note.cards.length > 0 && (
        <button className="deck" onClick={() => setReview(true)}><Layers size={18} /><div><b>Review flashcards</b><small>{due.length} due · {note.cards.length} total</small></div><Play size={15} /></button>
      )}
      {tools.map(t => (
        <button key={t.k} className="tool" disabled={!!busy || (t.ai && !ready)} onClick={t.go}>
          <span className="ic">{busy === t.k ? <Loader2 size={18} className="spin" /> : t.icon}</span><div><b>{t.title}</b><small>{t.ai && !ready ? 'Needs an AI key' : t.sub}</small></div>
        </button>
      ))}
      <button className="tool" onClick={() => setTab('chat')}><span className="ic"><Sparkles size={18} /></span><div><b>Quiz me or teach me</b><small>Open the tutor</small></div></button>
      {review && <Review note={note} onClose={() => setReview(false)} onCards={onCards} />}
      {audio && <Podcast script={audio} title={note.title} onClose={() => setAudio(null)} />}
      <p className="muted small">{notes.length} notes in your vault</p>
    </div>
  )
}

function Review({ note, onClose, onCards }: { note: Note; onClose: () => void; onCards: (c: Card[]) => void }) {
  const [queue] = useState(() => { const d = note.cards.filter(c => c.due <= Date.now()); return d.length ? d : note.cards })
  const [i, setI] = useState(0), [flip, setFlip] = useState(false)
  const c = queue[i]
  const rate = (r: 0 | 1 | 2) => {
    const box = r === 0 ? 0 : Math.min(5, c.box + r), days = [0, 1, 2, 4, 8, 16][box]
    onCards(note.cards.map(x => x.id === c.id ? { ...x, box, due: r === 0 ? Date.now() + 60000 : Date.now() + days * 86400000 } : x))
    setFlip(false); setI(i + 1)
  }
  return (
    <Modal title={c ? `Card ${i + 1} of ${queue.length}` : 'Done'} onClose={onClose} className="small">
      {c ? <>
        <div className="flip" onClick={() => setFlip(!flip)}><small>{flip ? 'Answer' : 'Question'}</small><div><Md text={flip ? c.back : c.front} /></div>{!flip && <em>Tap to reveal</em>}</div>
        {flip ? <div className="rate"><button onClick={() => rate(0)}>Again</button><button onClick={() => rate(1)}>Good</button><button onClick={() => rate(2)}>Easy</button></div>
          : <div className="rate"><button className="primary" onClick={() => setFlip(true)}>Show answer</button></div>}
      </> : <><p>Nice work, that’s this deck for now.</p><div className="rate"><button onClick={() => setI(0)}><RotateCcw size={14} /> Go again</button><button className="primary" onClick={onClose}>Close</button></div></>}
    </Modal>
  )
}

// Turn any leftover markup/maths into something a speech engine can read naturally.
function speakable(t: string) {
  const w: [RegExp, string][] = [[/\^\{?2\}?/g, ' squared'], [/\^\{?3\}?/g, ' cubed'], [/\^\{([^{}]*)\}/g, ' to the power $1'], [/\\sqrt\{([^{}]*)\}/g, ' the square root of $1 '], [/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, ' $1 over $2 '], [/(?<![\w}])-(?=\w)/g, ' negative '], [/_\{?([A-Za-z0-9]+)\}?/g, ' $1'], [/\\pm/g, ' plus or minus '], [/\\times|\\cdot/g, ' times '], [/\\Omega/g, ' ohms'], [/\\pi/g, ' pi '], [/\\[a-zA-Z]+/g, ' '], [/=/g, ' equals '], [/\+/g, ' plus '], [/(?<=\w)\s*-\s*(?=\w)/g, ' minus '], [/\//g, ' over ']]
  let o = t.replace(/<[^>]+>/g, ' ').replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>~]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  o = o.replace(/\$\$?([^$]+)\$\$?/g, (_, m: string) => { let x = m; for (let k = 0; k < 3; k++) for (const [r, v] of w.slice(0, 5)) x = x.replace(r, v); for (const [r, v] of w.slice(5)) x = x.replace(r, v); return ' ' + x.replace(/[{}\\]/g, ' ') + ' ' })
  return o.replace(/\$/g, ' dollars ').replace(/\s+/g, ' ').trim()
}

function pickVoices() {
  const en = speechSynthesis.getVoices().filter(v => v.lang.startsWith('en'))
  const score = (v: SpeechSynthesisVoice) => (/natural|neural|premium|enhanced|online/i.test(v.name) ? 4 : 0) + (/google|samantha|daniel|karen|moira|serena|ava|zoe|allison/i.test(v.name) ? 2 : 0) + (/en-AU/.test(v.lang) ? 1 : 0) - (v.localService ? 0 : 0)
  const sorted = [...en].sort((a, b) => score(b) - score(a))
  const a = sorted[0], b = sorted.find(v => v !== a && v.name.split(' ')[0] !== a?.name.split(' ')[0]) || sorted[1]
  return [a, b]
}

function Podcast({ script, title, onClose }: { script: string; title: string; onClose: () => void }) {
  const lines = script.split('\n').map(l => l.trim()).filter(l => /^\**(ALEX|SAM)\**:/i.test(l)).map(l => l.replace(/\*/g, ''))
  const [playing, setPlaying] = useState(false), [cur, setCur] = useState(-1)
  const stop = () => { speechSynthesis.cancel(); setPlaying(false); setCur(-1) }
  useEffect(() => stop, [])
  const play = () => {
    stop(); setPlaying(true)
    const vs = pickVoices()
    lines.forEach((l, i) => {
      const who = /^SAM/i.test(l) ? 1 : 0, txt = speakable(l.replace(/^[A-Za-z]+:\s*/, ''))
      // speak sentence by sentence with slight pitch/rate variation so it doesn't drone
      const parts = txt.match(/[^.!?]+[.!?]*/g) || [txt]
      parts.forEach((part, j) => {
        if (!part.trim()) return
        const u = new SpeechSynthesisUtterance(part.trim()), q = /\?\s*$/.test(part), ex = /!\s*$/.test(part)
        if (vs[who]) u.voice = vs[who]!
        u.pitch = (who ? 1.12 : 0.92) + (q ? 0.12 : 0) + (ex ? 0.08 : 0) + ((i + j) % 3) * 0.03
        u.rate = (who ? 1.05 : 0.98) + (ex ? 0.05 : 0) + ((i + j) % 2) * 0.03
        if (j === 0) u.onstart = () => setCur(i)
        if (i === lines.length - 1 && j === parts.length - 1) u.onend = () => { setPlaying(false); setCur(-1) }
        speechSynthesis.speak(u)
      })
    })
  }
  return (
    <Modal title="Audio overview" onClose={() => { stop(); onClose() }}>
      <div className="rate"><button className="primary" onClick={playing ? stop : play}>{playing ? <><Square size={14} /> Stop</> : <><Play size={14} /> Play</>}</button>
        <button onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`# ${title}: audio overview\n\n` + script], { type: 'text/markdown' })); a.download = 'audio-overview.md'; a.click() }}><Download size={14} /> Transcript</button></div>
      <div className="transcript">{lines.map((l, i) => <p key={i} className={i === cur ? 'now' : ''}>{l}</p>)}</div>
    </Modal>
  )
}
