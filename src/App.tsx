import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronRight, CircleHelp, Cloud, CloudOff, Copy, FilePlus2, FileText, FolderInput, Loader2, MoreHorizontal, Network, PanelLeft, PanelRight,
  Pencil, Plus, Search, Settings as Cog, Share2, Trash2, Check, ArrowUpToLine, Sigma,
} from 'lucide-react'
import type { Block, Card, MindMap, Note, Settings, Vault } from './types'
import { block, loadSettings, loadVault, markSetupDone, noteText, pushHistory, saveSettings, saveVault, seedMap, setupDone, textToBlocks, uid } from './store'
import { addUsage, ask as askProviders, aiReady, parseJSON, type Msg } from './ai'
import { driveConnected, merge, signIn, syncVault, type Conflict } from './drive'
import { Editor, type Placement } from './Editor'
import { MapCanvas } from './MindMap'
import { Studio } from './Studio'
import { ENV_CLIENT_ID, SettingsModal } from './Settings'
import { SetupWizard } from './Setup'
import { ConflictDialog, HelpDialog, Palette, ShareDialog } from './Dialogs'
import { ContextMenu, timeAgo, type MenuItem } from './ui'

export default function App() {
  const [vault, setVault] = useState<Vault>(loadVault)
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const [activeId, setActive] = useState(() => vault.notes[0].id)
  const [view, setView] = useState<'note' | 'map'>('note')
  const [sidebar, setSidebar] = useState(() => innerWidth > 900)
  const [drawer, setDrawer] = useState(() => innerWidth > 1100)
  const [drawerTab, setDrawerTab] = useState<'chat' | 'study'>('chat')
  const [modal, setModal] = useState<null | 'settings' | 'share' | 'help'>(null)
  const [setup, setSetup] = useState(() => !setupDone())
  const [palette, setPalette] = useState<null | 'cmd' | 'switch'>(null)
  const [conflicts, setConflicts] = useState<Conflict[]>([])
  const [status, setStatus] = useState('Saved')
  const [toast, setToast] = useState<{ text: string; action?: { label: string; run: () => void } } | null>(null)
  const [ctx, setCtx] = useState<{ x: number; y: number; id: string } | null>(null)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [query, setQuery] = useState('')
  const [dragId, setDragId] = useState<string | null>(null)
  const importRef = useRef<HTMLInputElement>(null)

  const vaultRef = useRef(vault); vaultRef.current = vault
  const settingsRef = useRef(settings); settingsRef.current = settings
  const lastSync = useRef(0)
  const syncing = useRef(false)
  const snap = useRef<Record<string, number>>({})

  const note = vault.notes.find(n => n.id === activeId) || vault.notes[0]
  const map = vault.maps.find(m => m.id === note.mapId)

  // ---- persistence
  useEffect(() => { const t = setTimeout(() => saveVault(vault), 400); return () => clearTimeout(t) }, [vault])
  useEffect(() => saveSettings(settings), [settings])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t) }, [toast])

  // ---- helpers
  const patchNote = useCallback((id: string, f: (n: Note) => Partial<Note>, touch = true) => {
    setVault(v => ({
      ...v, notes: v.notes.map(n => {
        if (n.id !== id) return n
        const d = f(n)
        if (touch && Date.now() - (snap.current[id] || 0) > 60000) { snap.current[id] = Date.now(); pushHistory(n) }
        return { ...n, ...d, ...(touch ? { updatedAt: Date.now() } : {}) }
      }),
    }))
  }, [])
  const patchMap = (m: MindMap) => setVault(v => ({ ...v, maps: v.maps.map(x => x.id === m.id ? m : x) }))

  const askAI = useCallback((system: string, msgs: Msg[]) => askProviders(settingsRef.current, system, msgs, (i, o) =>
    setSettings(s => ({ ...s, usagePeriod: addUsage(s.usagePeriod, i, o), usageLifetime: addUsage(s.usageLifetime, i, o) }))), [])
  useEffect(() => {
    if (settings.usageWarn > 0 && settings.usagePeriod.requests === settings.usageWarn) setToast({ text: `You’ve reached ${settings.usageWarn} AI requests this period.`, action: { label: 'Usage', run: () => setModal('settings') } })
  }, [settings.usagePeriod.requests])

  const open = (id: string) => { setActive(id); setView('note'); if (innerWidth < 900) setSidebar(false) }

  const suggestParent = async (title: string, hint: string): Promise<string | null> => {
    const ns = vaultRef.current.notes
    if (aiReady(settingsRef.current) && ns.length) {
      try {
        const list = ns.slice(0, 60).map(n => `${n.id} | ${n.title} | ${noteText(n).slice(0, 80).replace(/\n/g, ' ')}`).join('\n')
        const r = await askAI('You organise a student\'s notes. Decide whether a NEW note belongs inside an existing note (as an extension/sub-topic) or stands alone. Reply with ONLY JSON: {"parent":"<note id or null>"}.', [{ role: 'user', content: `New note title: "${title}"\nThe user is currently in note id: ${hint}\nExisting notes (id | title | start):\n${list}` }])
        const j = parseJSON<{ parent: string | null }>(r.text)
        if (j && (j.parent === null || ns.some(n => n.id === j.parent))) return j.parent
      } catch { /* fall through */ }
    }
    const words = title.toLowerCase().split(/\W+/).filter(w => w.length > 3)
    let best: { id: string; s: number } | null = null
    for (const n of ns) { const t = (n.title + ' ' + noteText(n)).toLowerCase(); const s = words.filter(w => t.includes(w)).length + (n.id === hint ? 0.5 : 0); if (s >= 1 && (!best || s > best.s)) best = { id: n.id, s } }
    return best?.id ?? null
  }

  const createNote = useCallback(async (title: string, placement: Placement, parentId: string): Promise<Note> => {
    const parent = placement === 'child' ? parentId : placement === 'auto' ? await suggestParent(title, parentId) : null
    const n: Note = { id: uid('n'), title, parentId: parent, blocks: [block('p')], tags: [], createdAt: Date.now(), updatedAt: Date.now(), cards: [] }
    setVault(v => ({ ...v, notes: [...v.notes, n] }))
    if (parent) setCollapsed(c => ({ ...c, [parent]: false }))
    return n
  }, [])

  const newNote = async (parent: string | null = null) => { const n = await createNote('', parent ? 'child' : 'independent', parent || ''); open(n.id); setTimeout(() => document.querySelector<HTMLInputElement>('.doc-title')?.focus(), 50) }
  const deleteNote = (id: string) => {
    const n = vault.notes.find(x => x.id === id)!
    if (vault.notes.length === 1) return setToast({ text: 'You need at least one note.' })
    if (!confirm(`Delete “${n.title || 'Untitled'}”? Notes inside it move up one level.`)) return
    pushHistory(n)
    setVault(v => ({ ...v, notes: v.notes.filter(x => x.id !== id).map(x => x.parentId === id ? { ...x, parentId: n.parentId } : x) }))
    if (activeId === id) setActive(vault.notes.find(x => x.id !== id)!.id)
  }
  const duplicate = (id: string) => { const n = vault.notes.find(x => x.id === id)!; const c: Note = { ...n, id: uid('n'), title: n.title + ' copy', blocks: n.blocks.map(b => ({ ...b, id: uid('b') })), mapId: undefined, createdAt: Date.now(), updatedAt: Date.now() }; setVault(v => ({ ...v, notes: [...v.notes, c] })); open(c.id) }
  const reparent = (id: string, parent: string | null) => {
    let p = parent; while (p) { if (p === id) return; p = vault.notes.find(n => n.id === p)?.parentId ?? null }
    patchNote(id, () => ({ parentId: parent }))
  }

  const showMap = () => {
    if (!note.mapId) {
      const m = seedMap(note, vault.notes)
      setVault(v => ({ ...v, maps: [...v.maps, m], notes: v.notes.map(n => n.id === note.id ? { ...n, mapId: m.id } : n) }))
    }
    setView('map')
  }
  const rebuildMap = async () => {
    if (!map) return
    let fresh = seedMap(note, vault.notes)
    if (aiReady(settings)) {
      try {
        const r = await askAI('You build mind maps. Reply with ONLY JSON: {"branches":[{"label":"…","children":["…","…"]}]}. 4 to 7 branches, each with 2 to 5 short children (1-4 words each).', [{ role: 'user', content: `Mind map for the note "${note.title}":\n${noteText(note).slice(0, 10000)}` }])
        const j = parseJSON<{ branches: { label: string; children?: string[] }[] }>(r.text)
        if (j?.branches?.length) {
          const nodes: MindMap['nodes'] = [{ id: 'root', label: note.title, x: 0, y: 0, noteId: note.id }], edges: MindMap['edges'] = []
          j.branches.slice(0, 8).forEach((b, i, arr) => {
            const a = (i / arr.length) * Math.PI * 2 - Math.PI / 2, id = uid('n'); nodes.push({ id, label: b.label, x: Math.round(Math.cos(a) * 230), y: Math.round(Math.sin(a) * 190) })
            edges.push({ id: uid('e'), from: 'root', to: id, bx: 0, by: 0 })
            const kids = (b.children || []).slice(0, 5)
            kids.forEach((c, k) => { const aa = a + (k - (kids.length - 1) / 2) * 0.42, cid = uid('n'); nodes.push({ id: cid, label: c, x: Math.round(Math.cos(a) * 230 + Math.cos(aa) * 170), y: Math.round(Math.sin(a) * 190 + Math.sin(aa) * 140) }); edges.push({ id: uid('e'), from: id, to: cid, bx: 0, by: 0 }) })
          })
          fresh = { ...fresh, nodes, edges }
        }
      } catch (e) { setToast({ text: 'AI map failed, used your headings instead.' }) }
    }
    fresh.nodes = fresh.nodes.map(n => { if (n.noteId) return n; const m = vault.notes.find(x => x.title.toLowerCase() === n.label.toLowerCase() && x.id !== note.id); return m ? { ...n, noteId: m.id } : n })
    patchMap({ ...fresh, id: map.id })
  }
  const expandNode = async (label: string, context: string) => {
    const r = await askAI('Reply with ONLY a JSON array of 4 to 6 short sub-topic labels (1-4 words each).', [{ role: 'user', content: `Mind map path: ${context}\nSuggest sub-topics of "${label}" for a student.` }])
    return (parseJSON<string[]>(r.text) || []).map(String).filter(Boolean)
  }

  // ---- AI draft + append
  const draft = (title: string, blocks: Block[]) => {
    const n: Note = { id: uid('n'), title, parentId: null, blocks, tags: ['ai-draft'], createdAt: Date.now(), updatedAt: Date.now(), cards: [], aiDraft: true }
    setVault(v => ({ ...v, notes: [...v.notes, n] }))
    setToast({ text: 'Saved to your vault as a draft.', action: { label: 'Open', run: () => open(n.id) } })
  }

  // ---- import
  const importFiles = async (files: FileList) => {
    const added: Note[] = []
    for (const f of Array.from(files)) {
      if (!/\.(md|markdown|txt)$/i.test(f.name)) continue
      let text = await f.text(); text = text.replace(/^---[\s\S]*?---\n/, '')
      const blocks = textToBlocks(text.replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, '$1'))
      added.push({ id: uid('n'), title: f.name.replace(/\.[^.]+$/, ''), parentId: null, blocks, tags: [], createdAt: Date.now(), updatedAt: Date.now(), cards: [] })
    }
    if (!added.length) return setToast({ text: 'Choose Markdown (.md) or text files.' })
    setVault(v => ({ ...v, notes: [...v.notes, ...added] })); open(added[0].id); setToast({ text: `Imported ${added.length} note${added.length > 1 ? 's' : ''}.` })
  }

  // ---- sync
  const runSync = useCallback(async (interactive = false) => {
    const s = settingsRef.current; if (s.syncMode !== 'drive' || syncing.current) return
    const cid = ENV_CLIENT_ID || s.googleClientId; if (!cid) return setStatus('Setup needed')
    syncing.current = true; setStatus('Syncing')
    try {
      if (!driveConnected()) { if (!interactive) { setStatus('Reconnect'); return } await signIn(cid) }
      const r = await syncVault(vaultRef.current, s.driveFolder, s.conflict, lastSync.current, cid)
      lastSync.current = Date.now()
      if (r.changed) setVault(merge(vaultRef.current, r.vault, 'latest', 0).vault)
      if (r.conflicts.length) setConflicts(r.conflicts)
      setStatus('Synced')
    } catch { setStatus(navigator.onLine ? 'Sync error' : 'Offline') } finally { syncing.current = false }
  }, [])
  useEffect(() => {
    if (settings.syncMode !== 'drive') { setStatus('Saved'); return }
    const t = setTimeout(() => runSync(false), 2500)
    return () => clearTimeout(t)
  }, [vault, settings.syncMode])
  useEffect(() => {
    if (settings.syncMode !== 'drive' || !settings.syncInterval) return
    const t = setInterval(() => runSync(false), settings.syncInterval * 1000)
    return () => clearInterval(t)
  }, [settings.syncMode, settings.syncInterval])
  useEffect(() => { const f = () => setStatus(s => s === 'Offline' ? 'Reconnect' : s); addEventListener('online', f); addEventListener('offline', () => setStatus('Offline')); return () => removeEventListener('online', f) }, [])

  // ---- shortcuts
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === 'k') { e.preventDefault(); setPalette(p => p === 'cmd' ? null : 'cmd') }
      else if (key === 'p') { e.preventDefault(); setPalette(p => p === 'switch' ? null : 'switch') }
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [])

  const commands = useMemo(() => [
    { group: 'Create', label: 'New note', run: () => newNote(null) },
    { group: 'Create', label: 'New note inside this one', run: () => newNote(note.id) },
    { group: 'Create', label: 'Add equation to this note', run: () => { setView('note'); patchNote(note.id, n => ({ blocks: [...n.blocks, block('equation')] })) } },
    { group: 'Create', label: 'Add dropdown to this note', run: () => { setView('note'); patchNote(note.id, n => ({ blocks: [...n.blocks, block('toggle', '', { open: true, body: '' })] })) } },
    { group: 'View', label: 'Open mind map', run: showMap },
    { group: 'View', label: 'Back to note', run: () => setView('note') },
    { group: 'View', label: 'Toggle sidebar', run: () => setSidebar(s => !s) },
    { group: 'View', label: 'Toggle tutor panel', run: () => setDrawer(d => !d) },
    { group: 'Vault', label: 'Share or export this note', run: () => setModal('share') },
    { group: 'Vault', label: 'Import Markdown files', run: () => importRef.current?.click() },
    { group: 'Vault', label: 'Sync now', run: () => runSync(true) },
    { group: 'App', label: 'Settings', run: () => setModal('settings') },
    { group: 'App', label: 'AI keys and models', run: () => setModal('settings') },
    { group: 'App', label: 'Run setup again', run: () => setSetup(true) },
    { group: 'App', label: 'How ONYX works', run: () => setModal('help') },
  ], [note.id, vault])

  // ---- sidebar tree
  const children = (pid: string | null) => vault.notes.filter(n => (n.parentId ?? null) === pid && (pid !== null || !n.parentId || !vault.notes.some(x => x.id === n.parentId)))
  const Item = ({ n, depth }: { n: Note; depth: number }) => {
    const kids = vault.notes.filter(x => x.parentId === n.id), shut = collapsed[n.id]
    return <>
      <div className={'tree-item ' + (n.id === activeId ? 'sel' : '')} style={{ paddingLeft: 8 + depth * 14 }} draggable
        onDragStart={() => setDragId(n.id)} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (dragId && dragId !== n.id) reparent(dragId, n.id); setDragId(null) }}
        onClick={() => open(n.id)} onContextMenu={e => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY, id: n.id }) }}>
        <button className={'chev ' + (kids.length ? '' : 'none')} onClick={e => { e.stopPropagation(); setCollapsed(c => ({ ...c, [n.id]: !c[n.id] })) }}><ChevronRight size={13} style={{ transform: shut ? 'none' : 'rotate(90deg)' }} /></button>
        <FileText size={14} /><span className="t">{n.title || 'Untitled'}</span>{n.aiDraft && <i className="draft">draft</i>}
        <button className="more" onClick={e => { e.stopPropagation(); setCtx({ x: e.clientX, y: e.clientY, id: n.id }) }}><MoreHorizontal size={14} /></button>
      </div>
      {!shut && kids.map(k => <Item key={k.id} n={k} depth={depth + 1} />)}
    </>
  }
  const ctxItems = (id: string): MenuItem[] => [
    { label: 'Open', icon: <FileText size={15} />, onClick: () => open(id) },
    { label: 'New note inside', icon: <FilePlus2 size={15} />, onClick: () => newNote(id) },
    { label: 'Rename', icon: <Pencil size={15} />, onClick: () => { open(id); setTimeout(() => document.querySelector<HTMLInputElement>('.doc-title')?.select(), 60) } },
    { label: 'Duplicate', icon: <Copy size={15} />, onClick: () => duplicate(id) },
    { label: 'Move to top level', icon: <ArrowUpToLine size={15} />, onClick: () => reparent(id, null) },
    { divider: true, label: '' },
    { label: 'Delete', icon: <Trash2 size={15} />, danger: true, onClick: () => deleteNote(id) },
  ]
  const crumbs: Note[] = []; { let c: Note | undefined = note; const seen = new Set<string>(); while (c && !seen.has(c.id)) { seen.add(c.id); crumbs.unshift(c); c = vault.notes.find(x => x.id === c!.parentId) } }
  const filtered = query ? vault.notes.filter(n => n.title.toLowerCase().includes(query.toLowerCase())) : null
  const online = status === 'Synced' || status === 'Saved'

  return (
    <div className="app">
      <header>
        <button className="icon" onClick={() => setSidebar(s => !s)} title="Sidebar"><PanelLeft size={18} /></button>
        <div className="crumbs">{crumbs.map((c, i) => <span key={c.id}>{i > 0 && <ChevronRight size={12} />}<button onClick={() => open(c.id)}>{c.title || 'Untitled'}</button></span>)}</div>
        <div className="viewtabs"><button className={view === 'note' ? 'on' : ''} onClick={() => setView('note')}><FileText size={14} /> Note</button><button className={view === 'map' ? 'on' : ''} onClick={showMap}><Network size={14} /> Mind map</button></div>
        <div className="spacer" />
        <button className="pill" onClick={() => settings.syncMode === 'drive' ? runSync(true) : setModal('settings')} title={settings.syncMode === 'drive' ? 'Click to sync now' : 'Saved on this device'}>
          {status === 'Syncing' ? <Loader2 size={13} className="spin" /> : online ? <Cloud size={13} /> : <CloudOff size={13} />} {settings.syncMode === 'drive' ? status : 'Saved on device'}
        </button>
        <button className="icon" onClick={() => setPalette('cmd')} title="Search and commands (⌘K)"><Search size={17} /></button>
        <button className="icon" onClick={() => setModal('share')} title="Share or export"><Share2 size={17} /></button>
        <button className="icon" onClick={() => setModal('help')} title="Help"><CircleHelp size={17} /></button>
        <button className="icon" onClick={() => setModal('settings')} title="Settings"><Cog size={17} /></button>
        <button className="icon" onClick={() => setDrawer(d => !d)} title="Tutor and study tools"><PanelRight size={18} /></button>
      </header>
      <div className="body">
        {sidebar && (
          <aside className="sidebar">
            <div className="side-top"><div className="search"><Search size={13} /><input placeholder="Search notes" value={query} onChange={e => setQuery(e.target.value)} /></div>
              <button className="icon" title="New note" onClick={() => newNote(null)}><Plus size={17} /></button></div>
            <div className="tree" onDragOver={e => e.preventDefault()} onDrop={() => { if (dragId) reparent(dragId, null); setDragId(null) }}>
              {filtered ? filtered.map(n => <div key={n.id} className={'tree-item ' + (n.id === activeId ? 'sel' : '')} onClick={() => open(n.id)} onContextMenu={e => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY, id: n.id }) }}><FileText size={14} /><span className="t">{n.title || 'Untitled'}</span></div>)
                : children(null).map(n => <Item key={n.id} n={n} depth={0} />)}
              {!vault.notes.length && <div className="empty">No notes</div>}
            </div>
            <div className="side-bot"><button onClick={() => importRef.current?.click()}><FolderInput size={14} /> Import Markdown</button><button onClick={() => newNote(null)}><Plus size={14} /> New note</button></div>
            <input ref={importRef} type="file" accept=".md,.markdown,.txt" multiple hidden onChange={e => { if (e.target.files) importFiles(e.target.files); e.target.value = '' }} />
          </aside>
        )}
        <main>
          {view === 'note' || !map
            ? <div className="scroll"><div className="page">
              <Editor key={note.id} note={note} notes={vault.notes}
                onChange={blocks => patchNote(note.id, () => ({ blocks }))}
                onTitle={title => patchNote(note.id, () => ({ title }))}
                onOpenNote={open} onCreateNote={createNote} onOpenMap={showMap} />
              <div className="meta">Edited {timeAgo(note.updatedAt)} · {note.blocks.reduce((s, b) => s + (b.text.trim() ? b.text.trim().split(/\s+/).length : 0), 0)} words</div>
            </div></div>
            : <MapCanvas key={map.id} map={map} notes={vault.notes} ownerId={note.id} aiOn={aiReady(settings)} onChange={patchMap} onOpenNote={open}
              onCreateNote={(t, parent) => createNote(t, 'child', parent)} onExpand={expandNode} onRegenerate={rebuildMap} />}
        </main>
        {drawer && (
          <aside className="drawer">
            <Studio note={note} notes={vault.notes} settings={settings} ask={askAI} onSettings={setSettings} openSettings={() => setModal('settings')}
              tab={drawerTab} setTab={setDrawerTab} openMap={showMap}
              onCards={(cards: Card[]) => patchNote(note.id, () => ({ cards }), false)}
              onAppend={blocks => { setView('note'); patchNote(note.id, n => ({ blocks: [...n.blocks.filter((b, i) => i < n.blocks.length - 1 || b.text || b.type !== 'p'), ...blocks] })) }}
              onDraft={draft} />
          </aside>
        )}
      </div>

      {ctx && <ContextMenu x={ctx.x} y={ctx.y} items={ctxItems(ctx.id)} close={() => setCtx(null)} />}
      {modal === 'settings' && <SettingsModal s={settings} onChange={setSettings} status={status} onClose={() => setModal(null)} onSetup={() => { setModal(null); setSetup(true) }} onSync={() => runSync(true)}
        onResetPeriod={() => setSettings(s => ({ ...s, usagePeriod: { input: 0, output: 0, requests: 0, cost: 0 } }))} />}
      {modal === 'share' && <ShareDialog note={note} vault={vault} onClose={() => setModal(null)} />}
      {modal === 'help' && <HelpDialog onClose={() => setModal(null)} />}
      {palette && <Palette mode={palette} notes={vault.notes} commands={commands} onOpen={open} onClose={() => setPalette(null)} />}
      {conflicts.length > 0 && <ConflictDialog conflicts={conflicts} onClose={() => setConflicts([])}
        onResolve={(id, blocks, title) => { patchNote(id, () => ({ blocks, title })); setConflicts(c => c.filter(x => x.id !== id)) }} />}
      {setup && <SetupWizard s={settings} onChange={setSettings} onDone={() => { markSetupDone(); setSetup(false); if (settings.syncMode === 'drive') runSync(true) }} />}
      {toast && <div className="toast">{toast.text}{toast.action && <button onClick={() => { toast.action!.run(); setToast(null) }}>{toast.action.label}</button>}</div>}
    </div>
  )
}
void Check; void Sigma
