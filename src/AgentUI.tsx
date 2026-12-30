import { useState } from 'react'
import type { Vault } from './types'
import { listRuns, toggleRun } from './agent'
import { Modal } from './ui'

/** Everything the AI changed, newest first, each with one-click undo and redo. */
export function AgentDialog({ get, set, onClose }: { get: () => Vault; set: (v: Vault) => void; onClose: () => void }) {
  const [runs, setRuns] = useState(listRuns())
  return <Modal title="AI activity" onClose={onClose} wide>
    {!runs.length ? <p className="muted">The AI hasn’t changed anything yet. When it creates or edits notes for you (Agent in the Tutor panel), each change shows up here and you can undo it.</p> :
      <div className="wf-list">{runs.map(r => <div key={r.id} className="wf-item" style={{ cursor: 'default', opacity: r.undone ? .6 : 1 }}>
        <div style={{ flex: 1 }}><b>{r.request || 'AI change'}</b> <span className="muted small">{new Date(r.t).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}{r.undone ? ' · undone' : ''}</span>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{r.items.map((t, k) => <li key={k}>{t}</li>)}</ul></div>
        <button className="btn" onClick={() => { toggleRun(get, set, r.id); setRuns(listRuns()) }}>{r.undone ? 'Redo' : 'Undo'}</button></div>)}</div>}
  </Modal>
}
