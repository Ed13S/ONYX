import { useMemo, useState } from 'react'
import type { Block, Note } from './types'
import { blocksToText } from './store'
import { versionsOf } from './versions'
import { Modal } from './ui'

export function HistoryDialog({ note, onRestore, onClose }: { note: Note; onRestore: (title: string, blocks: Block[]) => void; onClose: () => void }) {
  const list = useMemo(() => [...versionsOf(note.id)].reverse(), [note.id]), [i, setI] = useState(0)
  const v = list[i], cur = new Set(blocksToText(note.blocks).split('\n'))
  const words = (b: Block[]) => blocksToText(b).split(/\s+/).filter(Boolean).length
  return <Modal title={`History: ${note.title || 'Untitled'}`} onClose={onClose} wide>
    {!list.length ? <p className="muted">No earlier versions yet. ONYX saves a version about every 5 minutes while you edit, and keeps the last 25 on this device.</p> :
      <div className="hist">
        <div className="hist-list">{list.map((x, n) => <button key={x.t} className={n === i ? 'on' : ''} onClick={() => setI(n)}><b>{new Date(x.t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</b><small>{words(x.blocks)} words</small></button>)}</div>
        <div className="hist-view">
          <div className="row-between"><span className="muted small">Green lines are not in your current note.</span>
            <button className="btn primary" onClick={() => { onRestore(v.title, v.blocks); onClose() }}>Restore this version</button></div>
          <div className="hist-text">{blocksToText(v.blocks).split('\n').map((l, k) => <div key={k} className={l.trim() && !cur.has(l) ? 'new' : ''}>{l || '\u00a0'}</div>)}</div>
        </div>
      </div>}
  </Modal>
}
