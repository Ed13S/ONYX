import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ExternalLink, Loader2, Trash2 } from 'lucide-react'
import { AutomationsPanel } from './AutomationsUI'
import type { Automation, Provider, ProviderKind, Settings, Usage } from './types'
import { newProvider, PROVIDER_PRESETS } from './store'
import { testProvider } from './ai'
import { Modal, keyLabel } from './ui'
import { driveConnected, signIn, signOut } from './drive'

// Public by design (a web OAuth client ID is not a secret); the env var can still override it.
export const DEFAULT_CLIENT_ID = '175245789534-lcka6ecvthk8ieluc1fjl9tiirmd47ra.apps.googleusercontent.com'
export const ENV_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || DEFAULT_CLIENT_ID
export const fmt = (n: number) => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n)

export function ProviderCard({ p, onChange, onRemove }: { p: Provider; onChange: (p: Provider) => void; onRemove?: () => void }) {
  const [state, setState] = useState<{ busy?: boolean; ok?: boolean; msg?: string }>({})
  const pre = PROVIDER_PRESETS[p.kind]
  const test = async () => { setState({ busy: true }); const r = await testProvider(p); setState({ ok: r.ok, msg: r.ok ? 'Connected' : r.message }) }
  return (
    <div className={'prov ' + (p.enabled ? '' : 'off')}>
      <div className="prov-head">
        <b>{p.name}</b><small>{pre.hint}</small>
        <label className="switch"><input type="checkbox" checked={p.enabled} onChange={e => onChange({ ...p, enabled: e.target.checked })} /><span /></label>
        {onRemove && <button className="icon" title="Remove" onClick={onRemove}><Trash2 size={15} /></button>}
      </div>
      {p.kind === 'custom' && <label className="field"><span>Name</span><input value={p.name} onChange={e => onChange({ ...p, name: e.target.value })} /></label>}
      <label className="field"><span>API key {pre.keyUrl && <a href={pre.keyUrl} target="_blank" rel="noreferrer">Get a key <ExternalLink size={11} /></a>}</span>
        <input type="password" autoComplete="off" placeholder={p.kind === 'custom' ? 'Optional' : 'Paste your key'} value={p.apiKey} onChange={e => { onChange({ ...p, apiKey: e.target.value.trim() }); setState({}) }} /></label>
      <div className="two">
        <label className="field"><span>Model</span><input value={p.model} placeholder="model id" onChange={e => onChange({ ...p, model: e.target.value.trim() })} /></label>
        {p.kind === 'custom' && <label className="field"><span>Base URL</span><input value={p.baseUrl} onChange={e => onChange({ ...p, baseUrl: e.target.value.trim() })} /></label>}
      </div>
      <div className="prov-foot">
        <button className="btn" onClick={test} disabled={state.busy || (!p.apiKey && p.kind !== 'custom')}>{state.busy ? <Loader2 size={14} className="spin" /> : null} Test connection</button>
        {state.msg && <span className={state.ok ? 'ok' : 'bad'}>{state.ok && <Check size={14} />} {state.msg}</span>}
      </div>
    </div>
  )
}

export function SettingsModal({ s, onChange, onClose, onSetup, onSync, status, onResetPeriod, onRunAuto, onEmailPermission, onImportAI }: {
  s: Settings; onChange: (s: Settings) => void; onClose: () => void; onSetup: () => void; onSync: () => void; status: string; onResetPeriod: () => void; onRunAuto: (a: Automation) => void; onEmailPermission: () => Promise<void>; onImportAI: () => void
}) {
  const [tab, setTab] = useState<'sync' | 'ai' | 'ext' | 'auto' | 'usage' | 'keys'>('ai')
  const [add, setAdd] = useState<ProviderKind>('openai')
  const clientId = ENV_CLIENT_ID || s.googleClientId
  const order = [...(s.chain.length ? s.chain : s.providers.map(p => p.id))]
  s.providers.forEach(p => { if (!order.includes(p.id)) order.push(p.id) })
  const setP = (p: Provider) => onChange({ ...s, providers: s.providers.map(x => x.id === p.id ? p : x) })
  const moveChain = (id: string, d: number) => { const i = order.indexOf(id), j = i + d; if (j < 0 || j >= order.length) return; const n = [...order];[n[i], n[j]] = [n[j], n[i]]; onChange({ ...s, chain: n }) }
  const U = ({ u, title, extra }: { u: Usage; title: string; extra?: React.ReactNode }) => (
    <div className="usage"><h4>{title}</h4>
      <div className="stats"><div><b>{u.requests}</b><small>requests</small></div><div><b>{fmt(u.input)}</b><small>input tokens</small></div><div><b>{fmt(u.output)}</b><small>output tokens</small></div></div>{extra}</div>
  )
  return (
    <Modal title="Settings" onClose={onClose} wide>
      <div className="tabs-h">
        {([['ai', 'AI'], ['ext', 'Outside AI'], ['auto', 'Automations'], ['sync', 'Storage & sync'], ['usage', 'Usage'], ['keys', 'Shortcuts']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div className="modal-scroll">
        {tab === 'ai' && <>
          <label className="field"><span>Appearance</span><select value={s.theme || 'dark'} onChange={e => onChange({ ...s, theme: e.target.value as Settings['theme'] })}><option value="dark">Dark</option><option value="light">Light</option><option value="auto">Match my device</option></select></label>
          <label className="check"><input type="checkbox" checked={s.autoCorrect} onChange={e => onChange({ ...s, autoCorrect: e.target.checked })} /> Fix common typos as I type</label>
          <label className="check"><input type="checkbox" checked={s.autoApply !== false} onChange={e => onChange({ ...s, autoApply: e.target.checked })} /> Let the tutor act on its own (build mind maps with pages, add diagrams, save notes)</label>
          <p className="muted">Add a key for any provider. ONYX tries them in the order below and automatically moves to the next if one fails or runs out of quota.</p>
          {s.providers.map(p => <ProviderCard key={p.id} p={p} onChange={setP} onRemove={s.providers.length > 1 ? () => onChange({ ...s, providers: s.providers.filter(x => x.id !== p.id), chain: s.chain.filter(x => x !== p.id) }) : undefined} />)}
          <div className="add-prov">
            <select value={add} onChange={e => setAdd(e.target.value as ProviderKind)}>{Object.entries(PROVIDER_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select>
            <button className="btn" onClick={() => onChange({ ...s, providers: [...s.providers, newProvider(add)] })}>Add provider</button>
          </div>
          <h4>Fallback order</h4>
          <div className="chain">{order.map(id => { const p = s.providers.find(x => x.id === id); if (!p) return null; return (
            <div key={id} className="chain-row"><span>{p.name}</span><small>{p.model}</small><button className="icon" onClick={() => moveChain(id, -1)}><ArrowUp size={14} /></button><button className="icon" onClick={() => moveChain(id, 1)}><ArrowDown size={14} /></button></div>) })}</div>
          <label className="check"><input type="checkbox" checked={s.autoSelect} onChange={e => onChange({ ...s, autoSelect: e.target.checked })} /> Choose the model automatically</label>
          <label className="check"><input type="checkbox" checked={s.freeOnly} onChange={e => onChange({ ...s, freeOnly: e.target.checked })} /> Completely free experience only</label>
        </>}
        {tab === 'sync' && <>
          <div className="row-between"><div><b>Storage</b><p className="muted">{s.syncMode === 'drive' ? 'Local copy + Google Drive' : 'This device only'}</p></div><button className="btn" onClick={onSetup}>Run setup again</button></div>
          <div className="seg">
            <button className={s.syncMode === 'local' ? 'on' : ''} onClick={() => onChange({ ...s, syncMode: 'local' })}>This device</button>
            <button className={s.syncMode === 'drive' ? 'on' : ''} onClick={() => onChange({ ...s, syncMode: 'drive' })}>Google Drive</button>
          </div>
          {s.syncMode === 'drive' && <>
            {!ENV_CLIENT_ID && <label className="field"><span>Google OAuth Client ID</span><input value={s.googleClientId} placeholder="123…apps.googleusercontent.com" onChange={e => onChange({ ...s, googleClientId: e.target.value.trim() })} /></label>}
            <label className="field"><span>Drive folder</span><input value={s.driveFolder} onChange={e => onChange({ ...s, driveFolder: e.target.value })} /></label>
            <div className="row-between"><span className="muted">Status: {status}</span>
              <button className="btn" disabled={!clientId} onClick={async () => { try { await signIn(clientId, true, s.externalAI); onSync() } catch { /* cancelled */ } }}>{driveConnected() ? 'Sync now' : 'Sign in with Google'}</button></div>
            <label className="field"><span>Auto-sync</span>
              <select value={s.syncInterval} onChange={e => onChange({ ...s, syncInterval: +e.target.value })}>
                <option value={15}>Every 15 seconds</option><option value={30}>Every 30 seconds</option><option value={60}>Every minute</option><option value={300}>Every 5 minutes</option><option value={0}>Manual only</option></select></label>
            <label className="field"><span>If a note changed in two places</span>
              <select value={s.conflict} onChange={e => onChange({ ...s, conflict: e.target.value as 'latest' | 'diff' })}>
                <option value="latest">Keep the latest edit (older version saved to history)</option><option value="diff">Show me both and let me choose</option></select></label>
          </>}
        </>}
        {tab === 'auto' && <AutomationsPanel s={s} onChange={onChange} onRun={onRunAuto} onEmailPermission={onEmailPermission} />}
        {tab === 'ext' && <>
          <EasyPanel onImport={onImportAI} />
          <RelayPanel s={s} onChange={onChange} />
          <McpPanel />
          <p className="muted">Let ChatGPT, Claude, Gemini or any AI that can use Google Drive add notes to ONYX. They save a file into a Drive folder, and ONYX imports it as a draft the next time it syncs.</p>
          <label className="check"><input type="checkbox" checked={s.externalAI} onChange={e => { onChange({ ...s, externalAI: e.target.checked, syncMode: e.target.checked ? 'drive' : s.syncMode }); signOut() }} /> Import notes that outside AIs save to Google Drive</label>
          {s.externalAI && <>
            <div className="guide open"><b>Folder to save into</b><p><code>{(s.driveFolder || 'ONYX') + ' / ai-drafts'}</code> in your Google Drive (ONYX creates it on the next sync).</p>
              <b>Tell your AI</b>
              <div className="copybox"><span>Save my notes to Google Drive, in the folder “{s.driveFolder || 'ONYX'}/ai-drafts”, as a Markdown (.md) file or Google Doc. Use # for the title, ## for sections and ### for subsections, and write equations like $x^2$.</span>
                <button className="btn" onClick={() => navigator.clipboard.writeText(`Save my notes to Google Drive, in the folder "${s.driveFolder || 'ONYX'}/ai-drafts", as a Markdown (.md) file or Google Doc. Use # for the title, ## for sections and ### for subsections, and write equations like $x^2$.`)}>Copy</button></div>
              <ol><li>Connect your AI to Google Drive (in Claude: Connectors, Google Drive. In ChatGPT: Apps, Google Drive. Gemini already works with Drive and Docs).</li><li>Paste the message above whenever you want notes written.</li><li>Press the cloud button in ONYX, or wait for the next auto-sync. Drafts appear in the sidebar tagged “draft”.</li></ol>
              <p className="muted small">ONYX also drops an <code>AGENTS.md</code> file in the folder so AIs know the exact format. This asks Google for read-only access to your Drive so it can see files the AI created.</p></div>
            <button className="btn" onClick={() => { signOut(); onSync() }}>Reconnect Google with this permission</button>
          </>}
          {!s.externalAI && <p className="muted small">Off by default. Turning it on switches storage to Google Drive and asks for one extra, read-only Google permission.</p>}
        </>}
        {tab === 'usage' && <>
          <U u={s.usagePeriod} title="Current period" extra={<div className="row-between"><label className="field inline"><span>Warn after</span><input type="number" min={0} value={s.usageWarn} onChange={e => onChange({ ...s, usageWarn: +e.target.value })} /><span>requests</span></label><button className="btn" onClick={onResetPeriod}>Reset period</button></div>} />
          <U u={s.usageLifetime} title="Lifetime" />
        </>}
        {tab === 'keys' && <div className="keys">{[['⌘/Ctrl + K', 'Command palette'], ['⌘/Ctrl + P', 'Quick switcher'], ['/', 'Insert a block (on an empty line)'], ['# ␣  ## ␣  - ␣  [] ␣  > ␣', 'Heading, subheading, bullet, to-do, callout'], ['Tab / Enter (map)', 'New branch / sibling'], ['Double-click (map)', 'Rename a node or add one'], ['Right-click', 'Menu for blocks, notes and the map'], ['Drag across blocks', 'Pick whole blocks (⌘/Ctrl+C copy, X cut, Delete)'], ['⌘/Ctrl + A twice', 'Pick every block'], ...SLASH_LIST().map(([k, v]) => [k + '  (type / first)', v])].map(([k, v]) => <div key={k}><kbd>{keyLabel(k)}</kbd><span>{keyLabel(v)}</span></div>)}</div>}
      </div>
    </Modal>
  )
}

// ---- free direct connection: ONYX's MCP server drops notes into a folder that ONYX watches
import { SKILL_TEXT } from './pack'
import { SLASH_LIST } from './Editor'
import { siteUrl } from './collab'
import { testRelay, normRelay, validRelay, aiUrl, CLOUD_MODEL } from './relay'
import { MCP_APPS, setupCommand, type McpApp } from './mcpSetup'
import { allowInbox, inboxStatus, inboxSupported, pickInbox, unlinkInbox } from './inbox'
function McpPanel() {
  const [st, setSt] = useState<{ name: string; ok: boolean } | null>(null), [msg, setMsg] = useState(''), [app, setApp] = useState<McpApp>('gemini')
  const refresh = () => inboxStatus().then(setSt).catch(() => setSt(null))
  useEffect(() => { refresh() }, [])
  const site = location.origin + location.pathname.replace(/[^/]*$/, '')
  const cmd = setupCommand(app, site), info = MCP_APPS.find(x => x.id === app)!
  return <div className="guide open">
    <b>Connect AI tools directly (free, no copy and paste)</b>
    <p className="muted small">ONYX includes an MCP connector. AI apps that support MCP can then call tools like <code>onyx_create_topic</code>, and the notes appear here as drafts within seconds. Needs Node 18+ (it’s just used to run one small file).</p>
    <ol>
      <li><b>Choose your AI app</b>
        <div className="seg" style={{ marginTop: 6 }}>{MCP_APPS.map(x => <button key={x.id} className={app === x.id ? 'on' : ''} onClick={() => setApp(x.id)}>{x.label}</button>)}</div>
      </li>
      <li><b>Paste this into Terminal</b> (Mac, Linux, or Git Bash on Windows). It downloads the connector to <code>~/ONYX</code> and registers it. It keeps your other settings.
        <pre className="code">{cmd}</pre>
        <button className="btn" onClick={() => { navigator.clipboard.writeText(cmd); setMsg('Copied.') }}>Copy command</button> <span className="muted small">{msg}</span>
        <p className="muted small">{info.note}</p></li>
      <li><b>Tell ONYX where notes arrive:</b> choose the <code>ONYX/ai-drafts</code> folder in your home folder.
        {inboxSupported()
          ? <div className="row" style={{ gap: 8, marginTop: 6 }}>
              <button className="btn" onClick={async () => { try { await pickInbox(); refresh() } catch { /* cancelled */ } }}>{st ? 'Change folder' : 'Choose folder'}</button>
              {st && !st.ok && <button className="btn" onClick={async () => { await allowInbox(); refresh() }}>Allow access again</button>}
              {st && <button className="btn" onClick={async () => { await unlinkInbox(); refresh() }}>Disconnect</button>}
              {st && <span className="muted small">{st.ok ? `Watching “${st.name}”` : `“${st.name}” needs permission (browsers ask again each visit)`}</span>}
            </div>
          : <p className="muted small">This browser can’t watch a folder (Safari, iPad). Use Chrome, Edge or the ONYX desktop app, or the Google Drive option below.</p>}
      </li>
      <li>Ask your AI: “Use ONYX to make a full set of notes on transistors as switches.” {app === 'gemini' && <>In Gemini CLI you can also type <code>/onyx transistors as switches</code>.</>}</li>
    </ol>
    <p className="muted small">Using the Gemini or ChatGPT <i>website</i> instead? They can’t run local connectors, so use the Google Drive option below: ask them to save a Google Doc or .md file into <code>ONYX/ai-drafts</code>.</p>
  </div>
}

// ---- easiest route: a copyable "skill" for any AI website, then paste the result into ONYX
function EasyPanel({ onImport }: { onImport: () => void }) {
  const [done, setDone] = useState(false)
  return <div className="guide open">
    <b>Easiest: use any AI website, then paste into ONYX</b>
    <p className="muted small">Works with Gemini, ChatGPT and Claude on the web, phone and iPad. No install, no terminal.</p>
    <ol>
      <li>Copy the ONYX skill: <button className="btn" onClick={() => { navigator.clipboard.writeText(SKILL_TEXT); setDone(true) }}>{done ? 'Copied' : 'Copy skill'}</button></li>
      <li>Save it once in your AI:
        <ul>
          <li><b>Gemini:</b> gemini.google.com → Gems → New Gem → paste into Instructions → name it “ONYX notes”.</li>
          <li><b>ChatGPT:</b> Explore GPTs → Create (or a Project → Instructions) → paste → name it “ONYX notes”.</li>
          <li><b>Claude:</b> Projects → New project → paste into Instructions (or add it as a Skill).</li>
        </ul></li>
      <li>Ask it for notes (“transistors as switches, with worked examples”). It replies with one code block. Press its <b>Copy</b> button.</li>
      <li>Paste anywhere in ONYX (⌘/Ctrl+V). Every page and its nesting appear as drafts. Or <button className="btn" onClick={onImport}>open the import box</button> to paste or drop a file.</li>
    </ol>
  </div>
}

// ---- cloud AIs (Claude.ai, ChatGPT) writing straight into ONYX through a free Cloudflare relay
function RelayPanel({ s, onChange }: { s: Settings; onChange: (s: Settings) => void }) {
  const [msg, setMsg] = useState('')
  return <div className="guide open">
    <b>Let Claude.ai or ChatGPT write straight into ONYX (no copy and paste)</b>
    <p className="muted small">A free Cloudflare “relay” sits between the AI and ONYX. One-time setup, about 5 minutes, no terminal. Needs a Claude plan or ChatGPT plan that supports custom connectors. Gemini’s website can’t use these; use the skill above for Gemini.</p>
    <ol>
      <li>Sign up free at cloudflare.com. Open <b>Workers &amp; Pages → Create → Import a repository</b> and pick <code>Ed13S/ONYX</code>. Set the <b>root directory</b> to <code>relay</code> and deploy.</li>
      <li>In that Worker: <b>Settings → Variables and secrets → Add</b>: name <code>ONYX_SECRET</code>, value any long random text (20+ characters, letters and digits). Deploy again.</li>
      <li>Your address is <code>https://YOUR-WORKER.workers.dev/mcp/YOUR-SECRET</code>. Paste it here:
        <div className="row" style={{ gap: 8, marginTop: 6 }}><input style={{ flex: 1 }} placeholder="Paste your key, or the whole address" value={s.relayUrl || ''} onChange={e => { onChange({ ...s, relayUrl: normRelay(e.target.value) }); setMsg('') }} />
          <button className="btn" onClick={async () => setMsg(await testRelay(s.relayUrl || ''))}>Test</button>
          <button className="btn" disabled={!validRelay(s.relayUrl || '')} title="Open this link on another device to set it up there in one tap" onClick={() => { navigator.clipboard.writeText(`${siteUrl()}#relay=${encodeURIComponent(s.relayUrl || '')}`); setMsg('Setup link copied. Open it on your other device (send it to yourself in a private message). Keep it private: it contains your key.') }}>Copy setup link</button></div>
        {msg && <p className="muted small">{msg}</p>}</li>
      <li>Optional, <b>your own AI service</b>: the same Worker can answer ONYX’s AI requests using Cloudflare’s free built-in models (no key, no other company).
        <div style={{ marginTop: 6 }}><button className="btn" disabled={!validRelay(s.relayUrl || '')} onClick={() => {
          const url = aiUrl(s.relayUrl || ''), ex = s.providers.find(p => p.kind === 'custom' && p.baseUrl === url)
          if (ex) return setMsg('ONYX Cloud AI is already added.')
          const id = 'p' + Math.random().toString(36).slice(2, 8)
          onChange({ ...s, providers: [{ id, kind: 'custom', name: 'ONYX Cloud AI', apiKey: '', baseUrl: url, model: CLOUD_MODEL, enabled: true }, ...s.providers], chain: [id, ...s.chain] }); setMsg('Added ONYX Cloud AI as your first AI. If you set up the relay before today, redeploy it from GitHub so it gets the AI feature.')
        }}>Use my relay as an AI provider</button></div></li>
      <li>Optional, <b>stay signed in to Google for months</b> (no more “Reconnect”): in Google Cloud Console, <b>APIs &amp; Services → Credentials</b>, open your Web client and copy its <b>Client secret</b>. In the Worker add a secret named <code>GOOGLE_CLIENT_SECRET</code> with that value. Then <b>OAuth consent screen → Publish app</b> (set it to “In production”; otherwise Google signs you out every 7 days). Sign in to Google once more in ONYX afterwards.</li>
      <li>Add the same address in your AI: <b>Claude.ai</b> → Settings → Connectors → Add custom connector. <b>ChatGPT</b> → Settings → Connectors → Developer mode → Add. No sign-in needed.</li>
      <li>Ask: “Use ONYX to make notes on transistors as switches.” Drafts appear here within about 15 seconds while ONYX is open.</li>
    </ol>
    <p className="muted small">Keep the address private: anyone who has it can add draft notes. Change <code>ONYX_SECRET</code> to cut them off.</p>
  </div>
}
