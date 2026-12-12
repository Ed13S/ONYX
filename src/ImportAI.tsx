import { useRef, useState } from 'react'
import { ClipboardPaste, FileUp } from 'lucide-react'
import { Modal } from './ui'
import { PACK_MARK } from './pack'

export function ImportAI({ seed, onImport, onClose }: { seed?: string; onImport: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(seed || ''), fileIn = useRef<HTMLInputElement>(null)
  const readFiles = async (fl: FileList | File[]) => { const parts = await Promise.all(Array.from(fl).filter(f => /\.(md|markdown|txt)$/i.test(f.name) || f.type.startsWith('text/')).map(f => f.text())); if (parts.length) setText(t => [t, ...parts].filter(Boolean).join('\n\n')) }
  const pages = (text.match(new RegExp('^' + PACK_MARK, 'gm')) || []).length
  return <Modal title="Import notes from an AI" onClose={onClose} wide>
    <p className="muted">Paste what your AI wrote, or drop a .md or .txt file. If it used the ONYX skill, every page and its nesting come across at once. Plain notes work too.</p>
    <div className="qz-drop" onClick={() => fileIn.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); readFiles(e.dataTransfer.files) }}>
      <FileUp size={22} /><b>Drop .md / .txt files here</b><small>or click to choose</small>
      <input ref={fileIn} type="file" hidden multiple accept=".md,.markdown,.txt,text/*" onChange={e => { if (e.target.files) readFiles(e.target.files); e.target.value = '' }} /></div>
    <textarea rows={10} style={{ width: '100%', marginTop: 10 }} autoFocus placeholder="…or paste here (Ctrl/Cmd+V)" value={text} onChange={e => setText(e.target.value)} />
    <div className="rate"><button className="primary" disabled={text.trim().length < 20} onClick={() => { onImport(text); onClose() }}><ClipboardPaste size={14} /> Import{pages > 1 ? ` ${pages} pages` : ''}</button>
      <span className="muted small">Tip: you can also just paste an ONYX pack anywhere in ONYX and it imports instantly.</span></div>
  </Modal>
}
