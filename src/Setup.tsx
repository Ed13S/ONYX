import { useState } from 'react'
import { Check, Cloud, Copy, HardDrive, Loader2, Sparkles } from 'lucide-react'
import type { Settings } from './types'
import { driveConnected, signIn } from './drive'
import { ENV_CLIENT_ID, ProviderCard } from './Settings'
import { PROVIDER_PRESETS, newProvider } from './store'

export function SetupWizard({ s, onChange, onDone }: { s: Settings; onChange: (s: Settings) => void; onDone: () => void }) {
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [pk, setPk] = useState<'openrouter' | 'gemini' | 'openai' | 'anthropic'>('openrouter')
  const clientId = ENV_CLIENT_ID || s.googleClientId
  const prov = s.providers.find(p => p.kind === pk) || newProvider(pk)
  const setProv = (p: typeof prov) => onChange({ ...s, providers: s.providers.some(x => x.id === p.id) ? s.providers.map(x => x.id === p.id ? p : x) : [...s.providers, p] })
  const total = s.syncMode === 'drive' ? 4 : 3
  const stepNo = step === 0 ? 1 : step === 1 ? 2 : s.syncMode === 'drive' ? step === 2 ? 3 : 4 : step === 2 ? 2 : 3

  const connect = async () => {
    setBusy(true); setErr('')
    try { await signIn(clientId, true, s.externalAI); setStep(2) } catch (e) { const m = (e as Error).message; setErr(m === 'access_denied' || m === 'popup_closed' ? 'Sign-in didn’t finish. If Google said “Error 403: access_denied”, see the fix below.' : 'Google sign-in failed. Check the Client ID and authorised origin.') }
    setBusy(false)
  }

  return (
    <div className="overlay setup">
      <div className="wizard">
        <div className="wiz-top"><span className="logo"><img src="icon.svg" alt="" width="26" height="26" style={{ verticalAlign: 'middle', marginRight: 8, borderRadius: 7 }} />ONYX</span><span className="muted">Step {stepNo} of {total}</span></div>
        {step === 0 && <>
          <h1>Where should your notes live?</h1>
          <p className="muted">You can change this at any time in Settings.</p>
          <button className={'tile ' + (s.syncMode === 'local' ? 'sel' : '')} onClick={() => onChange({ ...s, syncMode: 'local' })}><HardDrive size={22} /><div><b>On this device</b><small>Private, instant, works offline. Nothing to set up.</small></div>{s.syncMode === 'local' && <Check size={18} />}</button>
          <button className={'tile ' + (s.syncMode === 'drive' ? 'sel' : '')} onClick={() => onChange({ ...s, syncMode: 'drive' })}><Cloud size={22} /><div><b>Sync with Google Drive</b><small>Same notes on every device. Uses your free Google account.</small></div>{s.syncMode === 'drive' && <Check size={18} />}</button>
          <div className="wiz-actions"><button className="primary" onClick={() => setStep(s.syncMode === 'drive' ? 1 : 2)}>Continue</button></div>
        </>}
        {step === 1 && <>
          <h1>Sign in with Google</h1>
          <p className="muted">ONYX saves a single file called <b>onyx-vault.json</b> inside a Drive folder you choose. It can’t see any of your other files.</p>
          <label className="field"><span>Drive folder name</span><input value={s.driveFolder} onChange={e => onChange({ ...s, driveFolder: e.target.value })} /></label>
          {!ENV_CLIENT_ID && <>
            <label className="field"><span>Google OAuth Client ID</span><input value={s.googleClientId} placeholder="1234-abc.apps.googleusercontent.com" onChange={e => onChange({ ...s, googleClientId: e.target.value.trim() })} /></label>
            <details className="guide"><summary>Where do I get a Client ID? (2 minutes, free)</summary>
              <ol>
                <li>Open <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Google Cloud Console → Credentials</a> and create a project (no billing needed).</li>
                <li>Enable the <b>Google Drive API</b>, then configure the OAuth consent screen (External, add yourself as a test user).</li>
                <li>Create credentials → <b>OAuth client ID</b> → Web application.</li>
                <li>Under <b>Authorised JavaScript origins</b> add: <button className="copy" onClick={() => navigator.clipboard.writeText(location.origin)}><code>{location.origin}</code> <Copy size={12} /></button></li>
                <li>Paste the Client ID above. The site owner can also bake it in once so visitors only click “Sign in”.</li>
              </ol></details>
          </>}
          {err && <p className="bad">{err}</p>}
          <details className="guide" open={!!err}><summary>Seeing “Error 403: access_denied”?</summary>
            <p className="muted">Your Google Cloud app is still in <b>Testing</b>, and only approved accounts can sign in. In <a href="https://console.cloud.google.com/auth/audience" target="_blank" rel="noreferrer">Google Cloud → Auth Platform → Audience</a>, add the exact Google address you’re signing in with under <b>Test users</b> (or press <b>Publish app</b>), save, and try again. Also check that the Google Drive API is enabled.</p></details>
          <div className="wiz-actions"><button onClick={() => { onChange({ ...s, syncMode: 'local' }); setStep(2) }}>Skip, use this device for now</button>
            <button className="primary" disabled={!clientId || busy} onClick={connect}>{busy ? <Loader2 size={15} className="spin" /> : null} Sign in with Google</button></div>
        </>}
        {step === 2 && <>
          <h1>Add an AI (optional)</h1>
          <p className="muted">Powers teaching, flashcards, diagrams and summaries. Pick one and paste a key. Both OpenRouter and Gemini have free tiers.</p>
          <div className="seg wrap">{(['openrouter', 'gemini', 'openai', 'anthropic'] as const).map(k => <button key={k} className={pk === k ? 'on' : ''} onClick={() => setPk(k)}>{PROVIDER_PRESETS[k].name}</button>)}</div>
          <ProviderCard p={prov} onChange={setProv} />
          <div className="wiz-actions"><button onClick={() => setStep(3)}>Skip for now</button><button className="primary" onClick={() => setStep(3)}>Continue</button></div>
        </>}
        {step === 3 && <>
          <div className="done-ic"><Sparkles size={28} /></div>
          <h1>You’re all set</h1>
          <p className="muted">{s.syncMode === 'drive' && driveConnected() ? 'Google Drive is connected.' : 'Your vault is ready.'} A “Start here” note shows how everything works.</p>
          <ul className="tips"><li>Press <kbd>/</kbd> on an empty line to add equations, dropdowns, links and files.</li><li>Open the <b>Mind map</b> tab to see and edit a note as a diagram.</li><li>Right-click anything for options. Press <kbd>⌘K</kbd> to search or run any action.</li></ul>
          <div className="wiz-actions"><button className="primary" onClick={onDone}>Open my vault</button></div>
        </>}
      </div>
    </div>
  )
}
