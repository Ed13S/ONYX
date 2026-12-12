import { useState } from 'react'
import { Bell, Mail, Play, Trash2 } from 'lucide-react'
import type { Automation, Settings } from './types'
import { Modal } from './ui'
import { describeAct, describeSched } from './automations'

/** Settings tab: list, switch off, run now, delete, and choose how you get told. */
export function AutomationsPanel({ s, onChange, onRun, onEmailPermission }: { s: Settings; onChange: (s: Settings) => void; onRun: (a: Automation) => void; onEmailPermission: () => Promise<void> }) {
  const list = s.automations || [], np = s.notifyPrefs || { email: false, address: '' }
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied'), [msg, setMsg] = useState('')
  const set = (id: string, p: Partial<Automation>) => onChange({ ...s, automations: list.map(a => a.id === id ? { ...a, ...p } : a) })
  return <>
    <p className="muted">Automations do things for you on a schedule using only what ONYX already can: quizzes, flashcards, summaries, notes and reminders. Make one by telling the tutor, for example <i>“every Sunday at 6pm quiz me on this week’s notes”</i>. You approve it before it’s saved.</p>
    <p className="muted small"><b>They run while ONYX is open</b> (a browser tab, the installed app or the desktop app). If ONYX was closed at the time, they run once when you next open it.</p>
    {!list.length && <p className="muted">No automations yet.</p>}
    {list.map(a => <div key={a.id} className="auto-row">
      <label className="check"><input type="checkbox" checked={a.enabled} onChange={e => set(a.id, { enabled: e.target.checked })} /> <b>{a.name}</b></label>
      <small>{describeSched(a.sched)}: {a.acts.map(describeAct).join('; ')}{a.lastRun ? ` · last ran ${new Date(a.lastRun).toLocaleString()}` : ''}</small>
      <div className="rate"><button onClick={() => onRun(a)}><Play size={13} /> Run now</button>
        <label className="check"><input type="checkbox" checked={a.notifyEmail} onChange={e => set(a.id, { notifyEmail: e.target.checked })} /> email me</label>
        <button className="icon" title="Delete" onClick={() => onChange({ ...s, automations: list.filter(x => x.id !== a.id) })}><Trash2 size={14} /></button></div>
    </div>)}
    <div className="guide open"><b><Bell size={14} /> How ONYX tells you</b>
      <p className="muted small">You always get a message inside ONYX. You can also get:</p>
      <label className="check"><input type="checkbox" checked={perm === 'granted'} disabled={perm === 'denied' || typeof Notification === 'undefined'} onChange={async () => { try { setPerm(await Notification.requestPermission()) } catch { /* unsupported */ } }} /> System notifications {perm === 'denied' && '(blocked in your browser settings)'}</label>
      <p className="muted small">These show while ONYX is open in the background (desktop browser, installed app or desktop app). iPhone and iPad can’t show them without a server.</p>
      <label className="check"><Mail size={14} /> <input type="checkbox" checked={np.email} onChange={e => onChange({ ...s, notifyPrefs: { ...np, email: e.target.checked } })} /> Email me (opt in)</label>
      {np.email && <>
        <label className="field"><span>Send to</span><input type="email" value={np.address} placeholder="you@example.com" onChange={e => onChange({ ...s, notifyPrefs: { ...np, address: e.target.value } })} /></label>
        <button className="btn" onClick={async () => { try { setMsg(''); await onEmailPermission(); setMsg('Allowed. Emails are sent from your own Google account.') } catch (e) { setMsg((e as Error).message) } }}>Allow ONYX to send email via Google</button>
        <p className="muted small">{msg || 'One extra Google permission (send-only; ONYX can’t read your email). Enable the Gmail API for your Google Cloud project too. Emails go out when an automation runs while ONYX is open.'}</p></>}
    </div>
  </>
}

/** Shown when the tutor has drafted an automation from chat. Nothing is saved until you approve. */
export function ApproveAutomation({ a, onApprove, onClose }: { a: Automation; onApprove: (a: Automation) => void; onClose: () => void }) {
  const [x, setX] = useState(a)
  return <Modal title="Approve this automation?" onClose={onClose} className="small">
    <p><b>{x.name}</b></p>
    <p className="muted">{describeSched(x.sched)}:</p>
    <ul>{x.acts.map((t, i) => <li key={i}>{describeAct(t)}</li>)}</ul>
    <p className="muted small">It can only use ONYX’s own features, and it can’t send anything to other people or touch anything outside your notebook.</p>
    <label className="check"><input type="checkbox" checked={x.notifyEmail} onChange={e => setX({ ...x, notifyEmail: e.target.checked })} /> Also email me when it runs (needs email set up in Settings → Automations)</label>
    <div className="rate"><button className="primary" onClick={() => onApprove(x)}>Approve and save</button><button onClick={onClose}>Cancel</button></div>
  </Modal>
}
