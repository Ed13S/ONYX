import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronRight, CircleHelp, History, Cloud, CloudOff, Copy, FilePlus2, FileText, Folder, FolderInput, FolderPlus, LayoutGrid, Palette as PaletteIcon, Loader2, MoreHorizontal, Network, PanelLeft, PanelRight,
  Pencil, Plus, Search, Settings as Cog, Share2, Trash2, ArrowUpToLine, X, MoreVertical, GraduationCap, CheckSquare, Contrast, Sparkles,
} from 'lucide-react'
import type { Block, Card, MindMap, Note, Settings, Vault } from './types'
import { block, firstHeading, loadSettings, loadVault, markSetupDone, noteText, pushHistory, saveSettings, saveVault, seedMap, setupDone, textToBlocks, uid } from './store'
import { addUsage, ask as askProviders, aiReady, parseJSON, type Msg } from './ai'
import { driveConnected, reviveToken, setDriveRelay, merge, sendEmail, signIn, syncVault, type Conflict, type InboxItem } from './drive'
import { Editor, type Placement } from './Editor'
import { MapCanvas } from './MindMap'
import { QuizMode } from './Quiz'
import { Studio } from './Studio'
import { ENV_CLIENT_ID, SettingsModal } from './Settings'
import { SetupWizard } from './Setup'
import { HistoryDialog } from './History'
import { PhotoNotes } from './PhotoNotes'
import { AgentDialog } from './AgentUI'
import { parseInvite, seedJoined, syncOnce } from './collab'
import { readImages } from './vision'
import { WritingFixDialog } from './WritingFix'
import { snapshot, versionsOf } from './versions'
import { ConflictDialog, HelpDialog, ManualDialog, Palette, ShareDialog } from './Dialogs'
import { DiagramDialog, NewMapDialog } from './DiagramDialog'
import { placeBlocks, type SimItem } from './store'
import { genMindmap, genTopic, genIcon, genSim, genSvg, tweakSim, writePage, type PageJob } from './diagram'
import { putFile } from './attachments'
import { readInbox } from './inbox'
import { ImportAI } from './ImportAI'
import { Outline } from './Outline'
import { symbolize } from './symbols'
import { Gallery } from './Gallery'
import { NoteIcon, StyleDialog, bySort } from './look'
import { seedMapTree } from './store'
import { buildOnyx, downloadOnyx, materialize, parseOnyx } from './share'
import { ackRelay, pullRelay, normRelay, validRelay } from './relay'
import { PACK_MARK, parsePack } from './pack'
import { draftAutomation, isDue, runAutomation } from './automations'
import { ApproveAutomation } from './AutomationsUI'
import type { Automation } from './types'
import { ContextMenu, Modal, timeAgo, useLongPress, type MenuItem } from './ui'

const useMedia = (q: string) => {
  const [m, setM] = useState(() => matchMedia(q).matches)
  useEffect(() => { const mq = matchMedia(q), f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f) }, [q])
  return m
}
const BLANK_MAP = (title: string, noteId?: string): MindMap => ({ id: uid('m'), title, nodes: [{ id: 'root', label: title, x: 0, y: 0, ...(noteId ? { noteId } : {}) }], edges: [], updatedAt: Date.now(), ...(noteId ? { noteId } : {}) })

function parseDraft(i: InboxItem): { title: string; tags: string[]; blocks: Block[]; parent: string; append: boolean } {
  let text = i.text.replace(/^﻿/, ''), title = '', parent = '', append = false, tags: string[] = []
  const fm = text.match(/^---\n([\s\S]*?)\n---\n?/)
  if (fm) {
    text = text.slice(fm[0].length)
    title = fm[1].match(/^title:\s*(.+)$/m)?.[1]?.replace(/^["']|["']$/g, '').trim() || ''
    parent = fm[1].match(/^parent:\s*(.+)$/m)?.[1]?.replace(/^["']|["']$/g, '').trim() || ''
    append = /^append:\s*true/mi.test(fm[1])
    tags = (fm[1].match(/^tags:\s*\[?(.*?)\]?$/m)?.[1] || '').split(',').map(t => t.trim()).filter(Boolean)
  }
  title ||= firstHeading(text) || i.name.replace(/\.[^.]+$/, '')
  return { title, tags, blocks: textToBlocks(text), parent, append }
}

export default function App() {
  const [vault, setVault] = useState<Vault>(loadVault)
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const [activeId, setActive] = useState(() => vault.notes[0].id)
  const [moveId, setMoveId] = useState<string | null>(null), [overId] = useState<string | null>(null)
  const [activeMapId, setActiveMapId] = useState<string | null>(null)
  const [view, setView] = useState<'note' | 'map'>('note')
  const narrow = useMedia('(max-width: 720px)'), compact = useMedia('(max-width: 900px)')
  const [sidebar, setSidebar] = useState(() => innerWidth > 900)
  const [drawer, setDrawer] = useState(() => innerWidth > 1100)
  const [drawerTab, setDrawerTab] = useState<'chat' | 'study'>('chat')
  const [modal, setModal] = useState<null | 'settings' | 'share' | 'help' | 'diagram' | 'newmap' | 'quiz' | 'outline' | 'history' | 'writefix' | 'manual' | 'agent'>(null)
  const [fixBlock, setFixBlock] = useState<string | undefined>()
  const [setup, setSetup] = useState(() => !setupDone())
  const [palette, setPalette] = useState<null | 'cmd' | 'switch'>(null)
  const [conflicts, setConflicts] = useState<Conflict[]>([])
  const [status, setStatus] = useState('Saved')
  const [toast, setToast] = useState<{ text: string; action?: { label: string; run: () => void } } | null>(null)
  const [ctx, setCtx] = useState<{ x: number; y: number; kind: 'note' | 'map' | 'more'; id: string } | null>(null)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [query, setQuery] = useState('')
  const dragRef = useRef<string | null>(null), posRef = useRef<'before' | 'in' | 'after'>('in')
  const [gallery, setGallery] = useState<null | { parent: string | null }>(null), [styleId, setStyleId] = useState<string | null>(null)
  const [sideW, setSideW] = useState(() => { try { return Math.min(560, Math.max(200, Number(localStorage.getItem('onyx.sideW')) || 264)) } catch { return 264 } })
  const importRef = useRef<HTMLInputElement>(null)

  const vaultRef = useRef(vault); vaultRef.current = vault
  const undoFn = useRef<(r: boolean) => void>(() => {})
  const activeIdRef = useRef('')
  const settingsRef = useRef(settings); settingsRef.current = settings
  useEffect(() => {
    const t = settings.theme || 'dark'; document.documentElement.dataset.theme = t
    const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#161617' : '#fbfbfa')
  }, [settings.theme])
  const lastSync = useRef(0)
  const syncing = useRef(false)
  const snap = useRef<Record<string, number>>({})

  const note = vault.notes.find(n => n.id === activeId) || vault.notes[0]
  activeIdRef.current = note.id
  const map = vault.maps.find(m => m.id === activeMapId) || null
  const inMap = view === 'map' && !!map

  // ---- persistence
  useEffect(() => { const t = setTimeout(() => saveVault(vault), 400); return () => clearTimeout(t) }, [vault])
  useEffect(() => saveSettings(settings), [settings])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.action ? 14000 : 5000); return () => clearTimeout(t) }, [toast])
  const notify = useCallback((text: string, action?: { label: string; run: () => void }) => setToast({ text, action }), [])

  // ---- helpers
  // block-level undo/redo per note (bursts of typing within 700ms collapse into one step)
  const hist = useRef<Record<string, { u: Block[][]; r: Block[][]; t: number }>>({})
  const skipHist = useRef(false)
  const [, tick] = useState(0)
  const patchNote = useCallback((id: string, f: (n: Note) => Partial<Note>, touch = true) => {
    const cur = vaultRef.current.notes.find(n => n.id === id)
    if (cur && !skipHist.current) {
      const d = f(cur)
      if (d.blocks && d.blocks !== cur.blocks) {
        const h = (hist.current[id] ||= { u: [], r: [], t: 0 }), now = Date.now()
        if (now - h.t > 700 || !h.u.length) { h.u.push(cur.blocks); if (h.u.length > 100) h.u.shift() }
        h.t = now; h.r = []
      }
    }
    setVault(v => ({
      ...v, notes: v.notes.map(n => {
        if (n.id !== id) return n
        const d = f(n)
        if (touch && Date.now() - (snap.current[id] || 0) > 60000) { snap.current[id] = Date.now(); pushHistory(n) }
        return { ...n, ...d, ...(touch ? { updatedAt: Date.now() } : {}) }
      }),
    }))
  }, [])
  const undoRedo = (redo: boolean) => {
    const id = activeIdRef.current, h = hist.current[id], cur = vaultRef.current.notes.find(n => n.id === id)
    const from = redo ? h?.r : h?.u, to = redo ? h?.u : h?.r
    if (!h || !cur || !from?.length) return notify(redo ? 'Nothing to redo.' : 'Nothing to undo.')
    to!.push(cur.blocks); const blocks = from.pop()!
    skipHist.current = true; patchNote(id, () => ({ blocks })); skipHist.current = false; h.t = 0; tick(x => x + 1)
  }
  undoFn.current = undoRedo
  const patchMap = (m: MindMap) => setVault(v => ({ ...v, maps: v.maps.map(x => x.id === m.id ? m : x) }))

  const askAI = useCallback((system: string, msgs: Msg[]) => askProviders(settingsRef.current, system, msgs, (i, o) =>
    setSettings(s => ({ ...s, usagePeriod: addUsage(s.usagePeriod, i, o), usageLifetime: addUsage(s.usageLifetime, i, o) }))), [])
  useEffect(() => {
    if (settings.usageWarn > 0 && settings.usagePeriod.requests === settings.usageWarn) notify(`You’ve reached ${settings.usageWarn} AI requests this period.`, { label: 'Usage', run: () => setModal('settings') })
  }, [settings.usagePeriod.requests])

  const open = (id: string) => { if (!vaultRef.current.notes.some(n => n.id === id)) return; setGallery(null); setActive(id); setView('note'); if (innerWidth < 900) setSidebar(false) }
  const openMapId = (id: string) => { setGallery(null); setActiveMapId(id); setView('map'); if (innerWidth < 900) setSidebar(false) }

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
    const parent = placement === 'child' ? (parentId || null) : placement === 'auto' ? await suggestParent(title, parentId) : null
    const n: Note = { id: uid('n'), title, parentId: parent, blocks: [block('p')], tags: [], createdAt: Date.now(), updatedAt: Date.now(), cards: [] }
    setVault(v => ({ ...v, notes: [...v.notes, n] }))
    if (parent) setCollapsed(c => ({ ...c, [parent]: false }))
    return n
  }, [])

  const newNote = async (parent: string | null = null) => { const n = await createNote('', parent ? 'child' : 'independent', parent || ''); open(n.id); setTimeout(() => document.querySelector<HTMLInputElement>('.doc-title')?.focus(), 50) }
  // deleting a note also deletes everything inside it; Undo brings it all back
  const [sel, setSel] = useState<string[] | null>(null)
  const withInside = (ids: string[]) => {
    const out = new Set(ids)
    for (let grew = true; grew;) { grew = false; for (const n of vaultRef.current.notes) if (n.parentId && out.has(n.parentId) && !out.has(n.id)) { out.add(n.id); grew = true } }
    return out
  }
  const deleteMany = (ids: string[]) => {
    const gone = withInside(ids), all = vaultRef.current.notes, victims = all.filter(n => gone.has(n.id)); if (!victims.length) return
    const inside = victims.length - ids.length
    const first = victims[0]
    const msg = victims.length === 1 ? `Delete “${first.title || 'Untitled'}”?` : `Delete ${ids.length} ${ids.length === 1 ? 'note' : 'notes'}${inside > 0 ? ` and the ${inside} inside ${ids.length === 1 ? 'it' : 'them'}` : ''} (${victims.length} total)?`
    if (!confirm(msg + ' You can undo this right after.')) return
    const prevActive = activeIdRef.current; victims.forEach(pushHistory)
    let keep = all.filter(n => !gone.has(n.id)), placeholder = ''
    if (!keep.length) { const t = Date.now(); placeholder = uid('n'); keep = [{ id: placeholder, title: 'Untitled', parentId: null, tags: [], createdAt: t, updatedAt: t, cards: [], blocks: [block('p', '')] } as Note] }
    const now = Date.now()
    setVault(v => ({ ...v, notes: keep, deleted: { ...v.deleted, ...Object.fromEntries([...gone, ...(placeholder ? [] : [])].map(i => [i, now])) } }))
    if (gone.has(prevActive)) { setActive(keep[0].id); setView('note') }
    setSel(null)
    notify(`Deleted ${victims.length} ${victims.length === 1 ? 'note' : 'notes'}.`, { label: 'Undo', run: () => { setVault(v => { const d = { ...v.deleted }; victims.forEach(x => delete d[x.id]); if (placeholder) d[placeholder] = Date.now() + 1; return { ...v, deleted: d, notes: [...v.notes.filter(n => n.id !== placeholder), ...victims.map(x => ({ ...x, updatedAt: Date.now() }))] } }); setActive(prevActive) } })
  }
  const deleteNote = (id: string) => deleteMany([id])
  const toggleSel = (id: string) => setSel(cur => {
    const group = withInside([id]), c = cur || [], on = !c.includes(id)
    return on ? [...new Set([...c, ...group])] : c.filter(x => !group.has(x))
  })
  const duplicate = (id: string) => { const n = vault.notes.find(x => x.id === id)!; const c: Note = { ...n, id: uid('n'), title: n.title + ' copy', blocks: n.blocks.map(b => ({ ...b, id: uid('b') })), mapId: undefined, createdAt: Date.now(), updatedAt: Date.now() }; setVault(v => ({ ...v, notes: [...v.notes, c] })); open(c.id) }
  /** Drop `id` before/after `target` (same parent as target) and renumber that sibling list. */
  const placeNear = (id: string, targetId: string, pos: 'before' | 'after') => {
    const all = vaultRef.current.notes, t = all.find(n => n.id === targetId); if (!t || id === targetId) return
    let p = t.parentId ?? null; while (p) { if (p === id) return; p = all.find(n => n.id === p)?.parentId ?? null }
    const parent = t.parentId ?? null
    const sibs = all.filter(n => (n.parentId ?? null) === parent && n.id !== id).sort(bySort), at = sibs.findIndex(n => n.id === targetId) + (pos === 'after' ? 1 : 0)
    const dragged = all.find(n => n.id === id)!; sibs.splice(at, 0, dragged)
    const order = new Map(sibs.map((n, i) => [n.id, i * 10]))
    setVault(v => ({ ...v, notes: v.notes.map(n => order.has(n.id) ? { ...n, order: order.get(n.id), parentId: n.id === id ? parent : n.parentId, updatedAt: n.id === id ? Date.now() : n.updatedAt } : n) }))
  }
  const reparent = (id: string, parent: string | null) => {
    let p = parent; while (p) { if (p === id) return; p = vault.notes.find(n => n.id === p)?.parentId ?? null }
    patchNote(id, () => ({ parentId: parent }))
  }

  // ---- maps (first-class, many per vault)
  const addMap = (m: MindMap, goto = true) => { setVault(v => ({ ...v, maps: [...v.maps, m] })); if (goto) openMapId(m.id); return m }
  const setAllCollapsed = (shut: boolean) => setCollapsed(shut ? {} : Object.fromEntries(vaultRef.current.notes.filter(n => vaultRef.current.notes.some(c => c.parentId === n.id)).map(n => [n.id, false])))
  const keepDraft = (id: string, withKids = false) => {
    const ids = new Set([id]); if (withKids) { let g = true; while (g) { g = false; for (const n of vaultRef.current.notes) if (n.parentId && ids.has(n.parentId) && !ids.has(n.id)) { ids.add(n.id); g = true } } }
    setVault(v => ({ ...v, notes: v.notes.map(n => ids.has(n.id) && n.aiDraft ? { ...n, aiDraft: false, tags: n.tags.filter(t => t !== 'ai-draft'), updatedAt: Date.now() } : n) }))
    notify(ids.size > 1 ? 'Kept the note and its sub-notes.' : 'Kept as a final note.')
  }
  const keepAllDrafts = () => { const c = vaultRef.current.notes.filter(n => n.aiDraft).length; setVault(v => ({ ...v, notes: v.notes.map(n => n.aiDraft ? { ...n, aiDraft: false, tags: n.tags.filter(t => t !== 'ai-draft'), updatedAt: Date.now() } : n) })); notify(c ? `Kept ${c} draft${c > 1 ? 's' : ''}.` : 'No drafts to keep.') }
  const showMap = () => {
    const existing = (note.mapId && vault.maps.find(m => m.id === note.mapId)) || vault.maps.find(m => m.noteId === note.id && !m.parentMapId) || vault.maps.find(m => m.noteId === note.id)
    if (existing) return openMapId(existing.id)
    const deep = vault.notes.some(c => c.parentId === note.id && vault.notes.some(g => g.parentId === c.id))
    const list = deep ? seedMapTree(note, vault.notes) : [seedMap(note, vault.notes)], m = list[0]
    setVault(v => ({ ...v, maps: [...v.maps, ...list], notes: v.notes.map(n => n.id === note.id ? { ...n, mapId: m.id } : n) })); openMapId(m.id)
    if (list.length > 1) notify(`Made a main map and ${list.length - 1} sub-map${list.length > 2 ? 's' : ''}. Click a node to open its map.`)
  }
  const deleteMap = (id: string) => {
    const m = vault.maps.find(x => x.id === id); if (!m || !confirm(`Delete the mind map “${m.title}”? Your notes stay.`)) return
    setVault(v => ({ ...v, deleted: { ...v.deleted, [id]: Date.now() }, maps: v.maps.filter(x => x.id !== id), notes: v.notes.map(n => n.mapId === id ? { ...n, mapId: undefined } : n) }))
    if (activeMapId === id) { setActiveMapId(null); setView('note') }
  }
  const rebuildMap = async () => {
    if (!map?.noteId) return
    const src = vault.notes.find(n => n.id === map.noteId); if (!src) return
    let fresh = seedMap(src, vault.notes)
    if (aiReady(settings)) { try { fresh = await genMindmap(askAI, src.title, noteText(src), src.id) } catch { notify('AI map failed, used your headings instead.') } }
    fresh.nodes = fresh.nodes.map(n => { if (n.noteId) return n; const m = vault.notes.find(x => x.title.toLowerCase() === n.label.toLowerCase() && x.id !== src.id); return m ? { ...n, noteId: m.id } : n })
    patchMap({ ...fresh, id: map.id, title: map.title })
  }
  const expandNode = async (label: string, context: string) => {
    const r = await askAI('Reply with ONLY a JSON array of 4 to 6 short sub-topic labels (1-4 words each).', [{ role: 'user', content: `Mind map path: ${context}\nSuggest sub-topics of "${label}" for a student.` }])
    return (parseJSON<string[]>(r.text) || []).map(String).filter(Boolean)
  }

  // write full study pages for a list of notes, two at a time, filling them in as they arrive
  const fillPages = async (jobs: PageJob[], context = '') => {
    let done = 0, failed = 0, i = 0
    const worker = async () => {
      while (i < jobs.length) {
        const j = jobs[i++]
        try {
          const existing = vaultRef.current.notes.find(n => n.id === j.noteId)
          const prior = existing && j.links.length === 0 && noteText(existing).split(/\s+/).length > 40 ? noteText(existing) : ''
          const md = await writePage(askAI, { path: j.path, label: j.label, summary: j.summary, context, existing: prior || undefined, deep: j.deep })
          const blocks = [...textToBlocks(md), ...j.links]
          patchNote(j.noteId, () => ({ blocks }))
        } catch { failed++ }
        done++
      }
    }
    await Promise.all([worker(), worker()])
    notify(failed ? `Wrote ${jobs.length - failed} of ${jobs.length} pages. ${failed} failed; use “Improve this note” on those.` : `All ${jobs.length} pages are written.`)
  }

  // one request -> map + linked pages, no clicking needed
  const buildTopic = async (request: string, ctx = '') => {
    const { notes, map: m, jobs } = await genTopic(askAI, request, ctx)
    setVault(v => ({ ...v, notes: [...v.notes, ...notes], maps: [...v.maps, m] }))
    openMapId(m.id)
    notify(`Built “${m.title}” with ${notes.length} linked pages. Writing the full pages now…`, { label: 'Open overview', run: () => open(notes[0].id) })
    fillPages(jobs, ctx)
    return { title: m.title, pages: notes.length, rootId: notes[0].id }
  }

  // rewrite one thin note into full structured study notes
  const improveNote = async (id = activeIdRef.current) => {
    const n = vaultRef.current.notes.find(x => x.id === id); if (!n) return
    if (!aiReady(settingsRef.current)) return notify('Add an AI key in Settings to improve notes.')
    notify(`Improving “${n.title || 'Untitled'}”…`)
    try {
      const md = await writePage(askAI, { path: n.title, label: n.title, existing: noteText(n) })
      const keep = n.blocks.filter(b => ['link', 'file', 'map'].includes(b.type))
      patchNote(id, () => ({ blocks: [...textToBlocks(md), ...keep] }))
      notify('Note improved.', { label: 'Undo', run: () => undoFn.current(false) })
    } catch (e) { notify('Couldn’t improve it: ' + (e as Error).message.replace('NO_PROVIDER', 'no AI set up.')) }
  }
  // write out every thin page that the open mind map links to
  const writeMapPages = async () => {
    if (!map) return notify('Open a mind map first.')
    if (!aiReady(settingsRef.current)) return notify('Add an AI key in Settings first.')
    const jobs: PageJob[] = map.nodes.filter(n => n.noteId).map(n => vaultRef.current.notes.find(x => x.id === n.noteId)!).filter(Boolean)
      .filter(n => noteText(n).split(/\s+/).filter(Boolean).length < 120)
      .map(n => ({ noteId: n.id, label: n.title, path: `${map.title} > ${n.title}`, summary: '', links: n.blocks.filter(b => b.type === 'link' || (b.type === 'h3' && b.text === 'Sub-topics')) }))
    if (!jobs.length) return notify('Every page in this map already has real content.')
    notify(`Writing ${jobs.length} thin pages…`); fillPages(jobs)
  }

  // ---- AI content landing in the vault
  const draft = (title: string, blocks: Block[]) => {
    const n: Note = { id: uid('n'), title, parentId: null, blocks, tags: ['ai-draft'], createdAt: Date.now(), updatedAt: Date.now(), cards: [], aiDraft: true }
    setVault(v => ({ ...v, notes: [...v.notes, n] }))
    notify('Saved to your vault as a draft.', { label: 'Open', run: () => open(n.id) })
  }
  const insertSvg = async (svg: string, name: string) => {
    const fid = uid('f'), blob = new Blob([svg], { type: 'image/svg+xml' }), fname = name.replace(/[^\w .-]/g, '').slice(0, 40) + '.svg'
    await putFile(fid, blob)
    patchNote(note.id, n => ({ blocks: [...n.blocks.filter((b, i) => i < n.blocks.length - 1 || b.text || b.type !== 'p'), block('file', fname, { file: { id: fid, name: fname, mime: 'image/svg+xml', size: blob.size } }), block('p')] }))
    setView('note'); notify('Diagram added to your note.')
  }

  const insertSim = (html: SimItem | SimItem[], noteId = activeIdRef.current) => {
    const list = (Array.isArray(html) ? html : [html]).map(h => typeof h === 'string' ? { html: h, after: undefined as string | undefined } : h)
    patchNote(noteId, n => ({ blocks: placeBlocks(n.blocks, list.map(h => ({ block: block('sim', h.html), after: h.after }))) }))
    setView('note'); notify(list.length > 1 ? `${list.length} simulations added to your note.` : 'Simulation added to your note.')
  }
  const [diagKind, setDiagKind] = useState<'sim' | undefined>()
  // one visual of each kind, chosen by the AI to fit this note
  const addVisuals = async (id = activeIdRef.current, quiet = false) => {
    const n = vaultRef.current.notes.find(x => x.id === id); if (!n) return
    if (!aiReady(settingsRef.current)) return notify('Add an AI key in Settings first.')
    const txt = noteText(n); if (txt.split(/\s+/).length < 30) return quiet ? undefined : notify('Write or generate some of the note first.')
    if (!quiet) notify(`Making a diagram and a simulation for “${n.title || 'Untitled'}”…`)
    const ask = `the single most helpful visual for “${n.title}”`
    try {
      const svg = await genSvg(askAI, ask, txt); const fid = uid('f'), blob = new Blob([svg], { type: 'image/svg+xml' }); await putFile(fid, blob)
      patchNote(id, x => ({ blocks: [...x.blocks, block('file', 'diagram.svg', { file: { id: fid, name: 'diagram.svg', mime: 'image/svg+xml', size: blob.size } })] }))
    } catch { /* keep going: the simulation may still work */ }
    try { const html = await genSim(askAI, `the key idea of “${n.title}” so a student can play with it`, txt); patchNote(id, x => ({ blocks: [...x.blocks, block('sim', html)] })) }
    catch (e) { if (!quiet) notify('Couldn’t build the simulation: ' + (e as Error).message) }
  }
  const addMapVisuals = async () => {
    if (!map) return notify('Open a mind map first.')
    const ids = map.nodes.map(n => n.noteId).filter((x): x is string => !!x)
    if (!ids.length) return notify('This map has no linked pages.')
    if (!confirm(`Add an AI diagram and simulation to ${ids.length} pages? This makes up to ${ids.length * 2} AI requests and runs in the background.`)) return
    notify('Adding visuals in the background…')
    let i = 0; const w = async () => { while (i < ids.length) await addVisuals(ids[i++], true) }
    await Promise.all([w(), w()]); notify('Visuals added to the map’s pages.')
  }

  // ---- automations: run due recipes while ONYX is open, then tell the user
  const [pendingAuto, setPendingAuto] = useState<Automation | null>(null)
  const running = useRef(false)
  const tellUser = async (a: Automation, lines: string[]) => {
    const body = lines.join('\n')
    notify(`${a.name}: ${lines[0] || 'done'}${lines.length > 1 ? ` (+${lines.length - 1} more)` : ''}`)
    try { if (a.notifyApp !== false && typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification('ONYX: ' + a.name, { body, icon: 'icon-192.png' }) } catch { /* unsupported */ }
    const np = settingsRef.current.notifyPrefs
    if (a.notifyEmail && np?.email && np.address) { try { await sendEmail(np.address, 'ONYX: ' + a.name, body + '\n\nOpen ONYX: ' + location.origin + location.pathname) } catch (e) { notify('Couldn’t send the email: ' + (e as Error).message) } }
  }
  const runAuto = async (a: Automation) => {
    if (running.current) return notify('Another automation is still running. Try again in a moment.')
    if (!aiReady(settingsRef.current) && a.acts.some(x => x.do !== 'remind')) return notify('Automations need an AI key (Settings → AI).')
    running.current = true
    try {
      const lines = await runAutomation(a, { ask: askAI, notes: vaultRef.current.notes, addNotes: ns => setVault(v => ({ ...v, notes: [...v.notes, ...ns] })) })
      setSettings(s => ({ ...s, automations: (s.automations || []).map(x => x.id === a.id ? { ...x, lastRun: Date.now() } : x) }))
      await tellUser(a, lines)
    } finally { running.current = false }
  }
  const runAutoRef = useRef(runAuto); runAutoRef.current = runAuto
  useEffect(() => {
    const tick = () => { const due = (settingsRef.current.automations || []).find(a => isDue(a)); if (due && !running.current) runAutoRef.current(due) }
    const t = setInterval(tick, 60000), f = setTimeout(tick, 5000); return () => { clearInterval(t); clearTimeout(f) }
  }, [])
  const proposeAuto = async (request: string): Promise<string> => {
    const r = await draftAutomation(askAI, request)
    if (!r.ok) return r.reason
    setPendingAuto(r.a); return `I’ve drafted **${r.a.name}**. Check the box that just opened and press **Approve** to save it. Nothing runs until you do.`
  }
  const enableEmail = async () => { const cid = ENV_CLIENT_ID || settingsRef.current.googleClientId; if (!cid) throw new Error('Set up Google first (Settings → Storage & sync)'); await signIn(cid, true, settingsRef.current.externalAI, true) }

  // ---- AI spelling & grammar (whole note or one block), with undo
  const fixText = async (blockId?: string) => {
    if (!aiReady(settingsRef.current)) return notify('Add an AI key in Settings to use AI spelling fixes.')
    const before = note.blocks
    const items: { id: string; f: 'text' | 'body'; v: string }[] = []
    for (const b of before) {
      if (blockId && b.id !== blockId) continue
      if (['p', 'h1', 'h2', 'h3', 'bullet', 'todo', 'callout', 'toggle'].includes(b.type) && b.text.trim()) items.push({ id: b.id, f: 'text', v: b.text })
      if (b.type === 'toggle' && b.body?.trim()) items.push({ id: b.id, f: 'body', v: b.body })
    }
    const batch = items.slice(0, 150); if (!batch.length) return notify('Nothing to check yet.')
    notify('Checking spelling and grammar…')
    try {
      const r = await askAI('You are a careful proofreader. Fix spelling, punctuation and grammar only. Keep meaning, tone, language, line breaks and any text between dollar signs ($...$) exactly as is. Reply with ONLY a JSON array of strings, the same length and order as the input.', [{ role: 'user', content: JSON.stringify(batch.map(i => i.v)) }])
      const out = parseJSON<string[]>(r.text)
      if (!out || out.length !== batch.length) throw new Error('Unexpected reply')
      const map = new Map<string, string>(); let changed = 0
      batch.forEach((it, i) => { const nv = String(out[i]); if (nv !== it.v && (nv.match(/\$/g) || []).length === (it.v.match(/\$/g) || []).length) { map.set(it.id + it.f, nv); changed++ } })
      if (!changed) return notify('No mistakes found.')
      patchNote(note.id, n => ({ blocks: n.blocks.map(b => ({ ...b, ...(map.has(b.id + 'text') ? { text: map.get(b.id + 'text')! } : {}), ...(map.has(b.id + 'body') ? { body: map.get(b.id + 'body')! } : {}) })) }))
      notify(`Fixed ${changed} ${changed === 1 ? 'passage' : 'passages'}.`, { label: 'Undo', run: () => patchNote(note.id, () => ({ blocks: before })) })
    } catch (e) { notify('Couldn’t check spelling: ' + (e as Error).message.replace('NO_PROVIDER', 'no AI set up.')) }
  }

  // ---- import
  const importOnyx = async (text: string) => {
    const f = parseOnyx(text); if (!f) return notify('That is not a valid .onyx file.')
    const { notes, maps } = await materialize(f)
    setVault(v => ({ ...v, notes: [...v.notes, ...notes], maps: [...v.maps, ...maps] }))
    const first = notes.find(n => !n.parentId) || notes[0]; if (first) open(first.id)
    notify(`Imported “${f.title}”: ${notes.length} note${notes.length === 1 ? '' : 's'}${maps.length ? ` and ${maps.length} mind map${maps.length === 1 ? '' : 's'}` : ''}. Find them tagged “imported”.`)
  }
  useEffect(() => {
    const h = (e: Event) => { const d = (e as CustomEvent<{ name: string; text: string }>).detail; if (d?.text) importOnyx(d.text) }
    addEventListener('onyx-open-file', h); return () => removeEventListener('onyx-open-file', h)
  }, [])
  const exportOnyx = async (rootId?: string) => {
    const root = rootId ? vaultRef.current.notes.find(n => n.id === rootId) : undefined
    const { file, bytes } = await buildOnyx(vaultRef.current, root ? root.title || 'Untitled' : 'ONYX notebook', rootId ? [rootId] : undefined)
    downloadOnyx(file); notify(`Exported ${file.notes.length} note${file.notes.length === 1 ? '' : 's'} as a .onyx file${bytes > 20e6 ? ' (large: it includes attached files)' : ''}. Send it to anyone: they open it with Import.`)
  }
  const newFolder = async (parent: string | null = null) => {
    const n = await createNote('New folder', parent ? 'child' : 'independent', parent || '')
    setVault(v => ({ ...v, notes: v.notes.map(x => x.id === n.id ? { ...x, folder: true } : x) })); open(n.id)
    setTimeout(() => document.querySelector<HTMLInputElement>('.doc-title')?.select(), 80)
  }
  const importFiles = async (files: FileList) => {
    const added: Note[] = []
    for (const f of Array.from(files)) {
      const text = await f.text()
      if (parseOnyx(text)) { await importOnyx(text); continue }   // judged by what is inside, so .onyx.json or a renamed file still works
      if (!/\.(md|markdown|txt)$/i.test(f.name) && !/^\s*(---|#|@@ONYX)/.test(text)) continue
      const d = parseDraft({ id: f.name, name: f.name, text })
      added.push({ id: uid('n'), title: d.title, parentId: null, blocks: d.blocks, tags: d.tags, createdAt: Date.now(), updatedAt: Date.now(), cards: [] })
    }
    if (!added.length) return
    setVault(v => ({ ...v, notes: [...v.notes, ...added] })); open(added[0].id); notify(`Imported ${added.length} note${added.length > 1 ? 's' : ''}.`)
  }

  // ---- sync (+ outside-AI inbox)
  const takeInbox = (items: InboxItem[]) => {
    if (!items.length) return
    const now = Date.now(), made: Note[] = [], appended = new Map<string, Block[]>()
    const find = (t: string) => { const k = t.trim().toLowerCase(); return made.find(n => n.title.toLowerCase() === k) || vaultRef.current.notes.find(n => n.title.toLowerCase() === k) }
    for (const i of items) {
      const d = parseDraft(i), target = find(d.title)
      if (d.append && target) { appended.set(target.id, [...(appended.get(target.id) || []), ...d.blocks.filter((b, k) => !(k === 0 && b.type === 'h1' && b.text.trim().toLowerCase() === d.title.toLowerCase()))]); continue }
      made.push({ id: uid('n'), title: d.title, parentId: d.parent ? (find(d.parent)?.id ?? null) : null, blocks: d.blocks, tags: [...new Set([...d.tags, 'ai-draft'])], createdAt: now, updatedAt: now, cards: [], aiDraft: true, ...(d.parent ? { _p: d.parent } : {}) } as Note)
    }
    // a page can name a parent that arrives later in the same batch
    made.forEach(n => { const p = (n as Note & { _p?: string })._p; if (p && !n.parentId) n.parentId = find(p)?.id ?? null; delete (n as Note & { _p?: string })._p })
    setVault(v => ({ ...v, notes: [...v.notes.map(n => appended.has(n.id) ? { ...n, blocks: [...n.blocks, ...appended.get(n.id)!], updatedAt: now } : n), ...made] }))
    setSettings(s => ({ ...s, inboxSeen: [...s.inboxSeen, ...items.map(i => i.id)].slice(-1000) }))
    notify(`${made.length ? `${made.length} new note${made.length > 1 ? 's' : ''}` : ''}${made.length && appended.size ? ' and ' : ''}${appended.size ? `${appended.size} addition${appended.size > 1 ? 's' : ''}` : ''} from an outside AI.`, made.length ? { label: 'Open', run: () => open(made[0].id) } : undefined)
  }
  const [importOpen, setImportOpen] = useState<string | null>(null)
  const importText = (text: string) => { const items = parsePack(text); if (items.length) takeInbox(items); else notify('Nothing to import.') }
  // pasting an "ONYX pack" anywhere imports it straight away
  useEffect(() => {
    const h = (e: ClipboardEvent) => { const t = e.clipboardData?.getData('text/plain') || ''; if (t.includes(PACK_MARK)) { e.preventDefault(); e.stopPropagation(); importText(t) } }
    addEventListener('paste', h, true); return () => removeEventListener('paste', h, true)
  }, [])
  // local AI-inbox folder (written by the ONYX MCP server or anything else that saves .md files)
  const checkFolder = useCallback(async (ask = false) => { try { takeInbox(await readInbox(settingsRef.current.inboxSeen, ask)) } catch { /* folder gone */ } }, [])
  useEffect(() => { const t = setInterval(() => checkFolder(false), 15000); const f = setTimeout(() => checkFolder(false), 1500); return () => { clearInterval(t); clearTimeout(f) } }, [])
  // notes sent by cloud AIs through the ONYX relay (Claude.ai / ChatGPT connectors)
  const checkRelay = useCallback(async () => {
    const u = settingsRef.current.relayUrl; if (!u) return
    try { const items = await pullRelay(u, settingsRef.current.inboxSeen); if (items.length) { takeInbox(items); ackRelay(u, items) } } catch { /* relay offline */ }
  }, [])
  useEffect(() => { const t = setInterval(checkRelay, 15000), f = setTimeout(checkRelay, 2500); return () => { clearInterval(t); clearTimeout(f) } }, [])
  const runSync = useCallback(async (interactive = false) => {
    const s = settingsRef.current; if (s.syncMode !== 'drive' || syncing.current) return
    const cid = ENV_CLIENT_ID || s.googleClientId; if (!cid) return setStatus('Setup needed')
    syncing.current = true; setStatus('Syncing')
    try {
      setDriveRelay(s.relayUrl)
      if (!driveConnected() && !(await reviveToken(cid))) { if (!interactive) { setStatus('Reconnect'); return } await signIn(cid, false, s.externalAI) }
      const r = await syncVault(vaultRef.current, s.driveFolder, s.conflict, lastSync.current, cid, s.externalAI, s.inboxSeen)
      lastSync.current = Date.now()
      if (r.changed) setVault(merge(vaultRef.current, r.vault, 'latest', 0).vault)
      if (r.conflicts.length) setConflicts(r.conflicts)
      takeInbox(r.inbox)
      setStatus('Synced')
    } catch { setStatus(navigator.onLine ? 'Sync error' : 'Offline') } finally { collabBusy.current = false }
  }, [])
  // an expired Google token reconnects on your next click (browsers only allow the popup after a click)
  const statusRef = useRef(status); statusRef.current = status
  useEffect(() => {
    const h = () => { if (statusRef.current === 'Reconnect' && settingsRef.current.syncMode === 'drive') runSync(true) }
    addEventListener('pointerdown', h, true); return () => removeEventListener('pointerdown', h, true)
  }, [])
  useEffect(() => {
    if (settings.syncMode !== 'drive') { setStatus('Saved'); return }
    const t = setTimeout(() => runSync(false), 1200)
    return () => clearTimeout(t)
  }, [vault, settings.syncMode])
  useEffect(() => { const f = () => { if (!document.hidden && settingsRef.current.syncMode === 'drive') runSync(false) }; document.addEventListener('visibilitychange', f); addEventListener('focus', f); return () => { document.removeEventListener('visibilitychange', f); removeEventListener('focus', f) } }, [])
  useEffect(() => {
    if (settings.syncMode !== 'drive' || !settings.syncInterval) return
    const t = setInterval(() => runSync(false), settings.syncInterval * 1000)
    return () => clearInterval(t)
  }, [settings.syncMode, settings.syncInterval])
  useEffect(() => { const f = () => setStatus(s => s === 'Offline' ? 'Reconnect' : s), g = () => setStatus('Offline'); addEventListener('online', f); addEventListener('offline', g); return () => { removeEventListener('online', f); removeEventListener('offline', g) } }, [])

  // iPad / iPhone: the free way to "install" ONYX is Safari's Add to Home Screen (it then runs full screen, offline-capable)
  useEffect(() => {
    try {
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
      const standalone = (navigator as unknown as { standalone?: boolean }).standalone || matchMedia('(display-mode: standalone)').matches
      if (ios && !standalone && !localStorage.getItem('onyx.iosHint')) { localStorage.setItem('onyx.iosHint', '1'); setTimeout(() => notify('Install ONYX: tap the Share button in Safari, then “Add to Home Screen”.'), 4000) }
    } catch { /* private mode */ }
  }, [])

  // ---- shortcuts
  useEffect(() => {
    const inField = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input,textarea,math-field,.cm-editor')
    const k = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      const key = e.key.toLowerCase()
      if ((key === 'z' || key === 'y') && !inField(e.target) && !document.querySelector('.qz,.modal')) { e.preventDefault(); undoFn.current(key === 'y' || e.shiftKey); return }
      if (e.shiftKey) return
      if (key === 'k') { e.preventDefault(); setPalette(p => p === 'cmd' ? null : 'cmd') }
      else if (key === 'p') { e.preventDefault(); setPalette(p => p === 'switch' ? null : 'switch') }
    }
    const bi = (e: Event) => { const t = (e as InputEvent).inputType; if ((t === 'historyUndo' || t === 'historyRedo') && !inField(e.target)) { e.preventDefault(); undoFn.current(t === 'historyRedo') } }
    addEventListener('keydown', k); addEventListener('beforeinput', bi, true); return () => { removeEventListener('keydown', k); removeEventListener('beforeinput', bi, true) }
  }, [])

  const [photo, setPhoto] = useState<null | 'new' | 'insert'>(null)
  // ---- live shared notes: everyone with the invite link edits the same note
  const [peers, setPeers] = useState(0), lastKey = useRef(0), collabBusy = useRef(false), warned = useRef(new Set<string>())
  useEffect(() => { const k = () => { lastKey.current = Date.now() }; addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true) }, [])
  const collabTick = useCallback(async (onlyActive: boolean) => {
    if (collabBusy.current || document.hidden) return; collabBusy.current = true
    try {
      for (const n of vaultRef.current.notes) {
        if (!n.collab || (onlyActive && n.id !== activeIdRef.current)) continue
        const busy = (id: string) => Date.now() - lastKey.current < 1800 && !!document.activeElement?.closest(`[data-block="${id}"]`)
        try {
          const r = await syncOnce(n, n.collab, busy)
          if (r) {
            const cur = vaultRef.current.notes.find(x => x.id === n.id)
            const changed = r.title !== undefined || JSON.stringify(r.blocks) !== JSON.stringify(cur?.blocks)
            if (changed || r.info.rev !== n.collab.rev) patchNote(n.id, () => ({ blocks: r.blocks, collab: r.info, ...(r.title !== undefined ? { title: r.title } : {}) }), changed)
            if (n.id === activeIdRef.current) setPeers(r.peers)
          }
        } catch (e) {
          const msg = (e as Error).message
          if (/stopped/.test(msg)) { patchNote(n.id, () => ({ collab: undefined }), false); notify(msg) }
          else if (!warned.current.has(n.id)) { warned.current.add(n.id); notify(`Can't reach the shared note “${n.title}”: ${msg.replace('Failed to fetch', 'check your internet connection')}`) }
        }
      }
    } finally { collabBusy.current = false }
  }, [])
  useEffect(() => { const a = setInterval(() => collabTick(true), 2500), b = setInterval(() => collabTick(false), 20000); return () => { clearInterval(a); clearInterval(b) } }, [])
  useEffect(() => { setPeers(0) }, [activeId])
  // opening an invite link (…/#join=…) adds the shared note to this device
  useEffect(() => {
    const inv = parseInvite(location.hash); if (!inv) return; history.replaceState(null, '', location.pathname + location.search)
    const have = vaultRef.current.notes.find(n => n.collab?.doc === inv.doc); if (have) { setTimeout(() => open(have.id), 400); return }
    const n: Note = { id: uid('n'), title: 'Shared note', parentId: null, blocks: [block('p')], tags: [], createdAt: Date.now(), updatedAt: Date.now(), cards: [], collab: inv }
    seedJoined(n); setVault(v => ({ ...v, notes: [...v.notes, n] })); setTimeout(() => { open(n.id); collabTick(false) }, 400); notify('Joining the shared note…')
  }, [])
  // a setup link (…/#relay=<address>) fills in the relay on a new device
  useEffect(() => {
    const m = location.hash.match(/^#relay=(.+)$/); if (!m) return
    const u = normRelay(decodeURIComponent(m[1])); history.replaceState(null, '', location.pathname + location.search)
    if (validRelay(u)) { setSettings(s => ({ ...s, relayUrl: u })); notify('Relay set up on this device.') }
  }, [])
  useEffect(() => {
    const ids: string[] = []; for (let c = vaultRef.current.notes.find(n => n.id === activeId), k = 0; c?.parentId && k < 30; c = vaultRef.current.notes.find(n => n.id === c!.parentId), k++) ids.push(c.parentId)
    if (ids.length) setCollapsed(c => ids.some(i => c[i] !== false) ? { ...c, ...Object.fromEntries(ids.map(i => [i, false])) } : c)
  }, [activeId])
  const seenNotes = useRef<Map<string, Note> | null>(null)
  useEffect(() => {
    const t = setTimeout(() => {
      const prev = seenNotes.current, now = new Map(vault.notes.map(n => [n.id, n]))
      if (prev) for (const n of vault.notes) {
        const o = prev.get(n.id); if (!o || o.updatedAt === n.updatedAt || n.folder) continue
        if (!versionsOf(n.id).length) snapshot(o, true)
        snapshot(n)
      }
      seenNotes.current = now
    }, 15000)
    return () => clearTimeout(t)
  }, [vault.notes])
  const commands = useMemo(() => [
    { group: 'Create', label: 'New note', run: () => newNote(null) },
    { group: 'Create', label: 'New note inside this one', run: () => newNote(note.id) },
    { group: 'Create', label: 'New folder', run: () => newFolder(null) },
    { group: 'Create', label: 'New mind map', run: () => setModal('newmap') },
    { group: 'View', label: 'Show gallery of notes', run: () => setGallery({ parent: null }) },
    { group: 'Create', label: 'Set icon and colour for this note', run: () => setStyleId(note.id) },
    { group: 'View', label: 'Collapse all notes in the sidebar', run: () => setAllCollapsed(true) },
    { group: 'View', label: 'Expand all notes in the sidebar', run: () => setAllCollapsed(false) },
    { group: 'Edit', label: 'Turn LaTeX in this note into symbols and equations', run: () => { patchNote(note.id, n => ({ blocks: n.blocks.map(b => ({ ...b, text: symbolize(b.text || ''), ...(b.body ? { body: symbolize(b.body) } : {}) })) })); notify('Converted \\alpha, \\frac{…}{…}, ≤ style shortcuts and \\( \\) maths in this note.') } },
    { group: 'App', label: 'Keep all AI drafts as final notes', run: keepAllDrafts },
    { group: 'App', label: 'Show notebook outline (folders, notes, dates)', run: () => setModal('outline') },
    { group: 'App', label: 'Export everything as a .onyx file', run: () => exportOnyx() },
    { group: 'App', label: 'Export this note and its sub-notes as a .onyx file', run: () => exportOnyx(note.id) },
    { group: 'App', label: 'Import a .onyx or Markdown file', run: () => importRef.current?.click() },
    { group: 'Create', label: 'Photos to notes: handwriting, a book page or a whiteboard', run: () => setPhoto('new') },
    { group: 'App', label: 'Import notes from an AI (paste or drop)', run: () => setImportOpen('') },
    { group: 'App', label: 'Check the AI inbox folder now', run: () => checkFolder(true) },
    { group: 'Create', label: 'Improve this note with AI (expand into full notes)', run: () => improveNote() },
    { group: 'Create', label: 'Write out all thin pages in this map (AI)', run: writeMapPages },
    { group: 'Study', label: 'Quiz me (quiz mode)', run: () => setModal('quiz') },
    { group: 'Create', label: 'AI simulation or animation', run: () => { setDiagKind('sim'); setModal('diagram') } },
    { group: 'Create', label: 'Add a diagram + simulation to this note (AI)', run: () => addVisuals() },
    { group: 'Create', label: 'Add visuals to every page in this map (AI)', run: addMapVisuals },
    { group: 'Create', label: 'AI diagram', run: () => setModal('diagram') },
    { group: 'Create', label: 'Writing fixer: spelling, grammar, expression (AI)', run: () => { if (!aiReady(settingsRef.current)) return notify('Add an AI key in Settings (or set up your ONYX Cloud AI) first.'); setFixBlock(undefined); setModal('writefix') } },
    { group: 'Vault', label: 'Version history of this note', run: () => setModal('history') },
    { group: 'Create', label: 'Add equation block to this note', run: () => { setView('note'); patchNote(note.id, n => ({ blocks: [...n.blocks, block('equation')] })) } },
    { group: 'Create', label: 'Add dropdown to this note', run: () => { setView('note'); patchNote(note.id, n => ({ blocks: [...n.blocks, block('toggle', '', { open: true, body: '' })] })) } },
    { group: 'View', label: 'Open this note’s mind map', run: showMap },
    { group: 'View', label: 'Back to note', run: () => setView('note') },
    { group: 'View', label: 'Toggle sidebar', run: () => setSidebar(s => !s) },
    { group: 'View', label: 'Toggle tutor panel', run: () => setDrawer(d => !d) },
    { group: 'Vault', label: 'Share or export this note', run: () => setModal('share') },
    { group: 'Vault', label: 'Import Markdown files', run: () => importRef.current?.click() },
    { group: 'Vault', label: 'Sync now', run: () => runSync(true) },
    ...vault.maps.map(m => ({ group: 'Maps', label: 'Map: ' + m.title, run: () => openMapId(m.id) })),
    { group: 'App', label: 'Settings', run: () => setModal('settings') },
    { group: 'App', label: 'AI keys and models', run: () => setModal('settings') },
    { group: 'App', label: 'Run setup again', run: () => setSetup(true) },
    { group: 'App', label: 'AI activity: see and undo what the AI changed', run: () => setModal('agent') },
    { group: 'App', label: 'User manual (searchable)', run: () => setModal('manual') },
    { group: 'App', label: 'How ONYX works', run: () => setModal('help') },
  ], [note.id, vault])

  // ---- sidebar tree
  const children = (pid: string | null) => vault.notes.filter(n => (n.parentId ?? null) === pid && (pid !== null || !n.parentId || !vault.notes.some(x => x.id === n.parentId))).sort(bySort)
  const mapIcon = (n: Note) => { const m = vault.maps.find(x => x.id === n.mapId) || vault.maps.find(x => x.noteId === n.id); const r = m && (m.nodes.find(x => x.id === 'root') || m.nodes[0]); return r?.icon }
  const TreeRow = ({ n, depth }: { n: Note; depth: number }) => {
    const kids = vault.notes.filter(x => x.parentId === n.id).sort(bySort), shut = collapsed[n.id] !== false
    const lp = useLongPress((x, y) => setCtx({ x, y, kind: 'note', id: n.id }))
    return <>
      <div className={'tree-item ' + (n.id === activeId && view === 'note' ? 'sel ' : '') + ''} style={{ paddingLeft: 8 + depth * 14, ...(n.color ? { boxShadow: `inset 3px 0 0 ${n.color}` } : {}) }} draggable {...lp}
        onDragStart={e => { dragRef.current = n.id; e.dataTransfer.setData('text/plain', n.id); e.dataTransfer.effectAllowed = 'move' }}
        onDragOver={e => { e.preventDefault(); const d = dragRef.current; if (d && d !== n.id) { const el = e.currentTarget, r = el.getBoundingClientRect(), f = (e.clientY - r.top) / r.height; posRef.current = f < 0.28 ? 'before' : f > 0.72 ? 'after' : 'in'; el.classList.remove('over', 'over-before', 'over-after'); el.classList.add(posRef.current === 'in' ? 'over' : 'over-' + posRef.current) } }}
        onDragLeave={e => e.currentTarget.classList.remove('over', 'over-before', 'over-after')}
        onDragEnd={() => { dragRef.current = null; document.querySelectorAll('.over,.over-before,.over-after').forEach(x => x.classList.remove('over', 'over-before', 'over-after')) }}
        onDrop={e => { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.remove('over', 'over-before', 'over-after'); const d = dragRef.current; dragRef.current = null; if (d && d !== n.id) { if (posRef.current === 'in') reparent(d, n.id); else placeNear(d, n.id, posRef.current) } }}
        onClick={() => sel ? toggleSel(n.id) : open(n.id)} onContextMenu={e => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY, kind: 'note', id: n.id }) }}>
        {sel && <input type="checkbox" className="selbox" checked={sel.includes(n.id)} onClick={e => e.stopPropagation()} onChange={() => toggleSel(n.id)} />}
        <button className={'chev ' + (kids.length ? '' : 'none')} onClick={e => { e.stopPropagation(); setCollapsed(c => ({ ...c, [n.id]: c[n.id] === false })) }}><ChevronRight size={13} style={{ transform: shut ? 'none' : 'rotate(90deg)' }} /></button>
        <NoteIcon n={n} icon={mapIcon(n)} /><span className="t">{n.title || 'Untitled'}</span>{n.aiDraft && <i className="draft">draft</i>}
        <button className="more" onClick={e => { e.stopPropagation(); setCtx({ x: e.clientX, y: e.clientY, kind: 'note', id: n.id }) }}><MoreHorizontal size={14} /></button>
      </div>
      {!shut && kids.map(k => <TreeRow key={k.id} n={k} depth={depth + 1} />)}
    </>
  }
  const ctxItems = (kind: 'note' | 'map' | 'more', id: string): MenuItem[] => kind === 'map' ? [
    { label: 'Open', icon: <Network size={15} />, onClick: () => openMapId(id) },
    { label: 'Rename', icon: <Pencil size={15} />, onClick: () => { const m = vault.maps.find(x => x.id === id)!; const t = prompt('Map name', m.title); if (t?.trim()) patchMap({ ...m, title: t.trim(), updatedAt: Date.now() }) } },
    { label: 'Duplicate', icon: <Copy size={15} />, onClick: () => { const m = vault.maps.find(x => x.id === id)!; addMap({ ...m, id: uid('m'), title: m.title + ' copy', updatedAt: Date.now() }) } },
    { divider: true, label: '' },
    { label: 'Delete', icon: <Trash2 size={15} />, danger: true, onClick: () => deleteMap(id) },
  ] : kind === 'more' ? [
    { label: 'Search and commands', icon: <Search size={15} />, onClick: () => setPalette('cmd') },
    { label: 'Version history', icon: <History size={15} />, onClick: () => setModal('history') },
    { label: 'Share or export', icon: <Share2 size={15} />, onClick: () => setModal('share') },
    { label: 'Help', icon: <CircleHelp size={15} />, onClick: () => setModal('help') },
    { label: 'Settings', icon: <Cog size={15} />, onClick: () => setModal('settings') },
  ] : [
    { label: 'Open', icon: <FileText size={15} />, onClick: () => open(id) },
    { label: 'New note inside', icon: <FilePlus2 size={15} />, onClick: () => newNote(id) },
    ...(vault.notes.find(n => n.id === id)?.aiDraft ? [{ label: 'Keep (no longer a draft)', icon: <CheckSquare size={15} />, onClick: () => keepDraft(id, true) }] : []),
    { label: 'Icon and colour…', icon: <PaletteIcon size={15} />, onClick: () => setStyleId(id) },
    { label: 'Rename', icon: <Pencil size={15} />, onClick: () => { open(id); setTimeout(() => document.querySelector<HTMLInputElement>('.doc-title')?.select(), 60) } },
    { label: 'Improve with AI', icon: <Sparkles size={15} />, onClick: () => improveNote(id) },
    { label: 'New folder inside', icon: <FolderPlus size={15} />, onClick: () => newFolder(id) },
    { label: 'Export as .onyx', icon: <Share2 size={15} />, onClick: () => exportOnyx(id) },
    { label: 'Duplicate', icon: <Copy size={15} />, onClick: () => duplicate(id) },
    { label: 'Move to…', icon: <ArrowUpToLine size={15} />, onClick: () => setMoveId(id) },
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
        <button className="icon" onClick={() => { setSidebar(s => !s); if (compact) setDrawer(false) }} title="Sidebar"><PanelLeft size={18} /></button>
        <div className="crumbs">{inMap ? <span><button onClick={() => setView('note')}>{note.title || 'Untitled'}</button><ChevronRight size={12} /><button>{map!.title}</button></span> : crumbs.map((c, i) => <span key={c.id}>{i > 0 && <ChevronRight size={12} />}<button onClick={() => open(c.id)}>{c.title || 'Untitled'}</button></span>)}</div>
        <div className="viewtabs"><button className={!inMap ? 'on' : ''} onClick={() => setView('note')}><FileText size={14} /> <span>Note</span></button><button className={inMap ? 'on' : ''} onClick={() => inMap ? undefined : showMap()}><Network size={14} /> <span>Map</span></button></div>
        <div className="spacer" />
        {note.collab && <span className="pill live" title="Anyone with the invite link can edit this note">Live{peers > 0 ? ` · ${peers} other${peers > 1 ? 's' : ''}` : ''}</span>}
        <button className="pill" onClick={() => settings.syncMode === 'drive' ? runSync(true) : setModal('settings')} title={settings.syncMode === 'drive' ? 'Click to sync now' : 'Saved on this device'}>
          {status === 'Syncing' ? <Loader2 size={13} className="spin" /> : online ? <Cloud size={13} /> : <CloudOff size={13} />}{!narrow && <> {settings.syncMode === 'drive' ? status : 'Saved on device'}</>}
        </button>
        {narrow
          ? <button className="icon" onClick={e => setCtx({ x: e.clientX - 160, y: e.clientY + 10, kind: 'more', id: '' })}><MoreVertical size={18} /></button>
          : <>
            <button className="icon" onClick={() => setPalette('cmd')} title="Search and commands (⌘K)"><Search size={17} /></button>
            <button className="icon" onClick={() => setModal('share')} title="Share or export"><Share2 size={17} /></button>
            <button className="icon" onClick={() => setModal('help')} title="Help"><CircleHelp size={17} /></button>
            <button className="icon" onClick={() => setModal('settings')} title="Settings"><Cog size={17} /></button></>}
        <button className="icon" title="Theme" onClick={() => setSettings({ ...settings, theme: (settings.theme || 'dark') === 'dark' ? 'light' : (settings.theme || 'dark') === 'light' ? 'auto' : 'dark' })}><Contrast size={17} /></button>
        <button className="icon" onClick={() => { setDrawer(d => !d); if (compact) setSidebar(false) }} title="Tutor and study tools"><PanelRight size={18} /></button>
      </header>
      <div className="body">
        {compact && (sidebar || drawer) && <div className="backdrop" onClick={() => { setSidebar(false); setDrawer(false) }} />}
        {sidebar && (
          <aside className="sidebar" style={{ width: innerWidth >= 900 ? sideW : undefined }}>
            <div className="side-top"><div className="search"><Search size={13} /><input placeholder="Search notes" value={query} onChange={e => setQuery(e.target.value)} /></div>
              <button className={'icon ' + (gallery ? 'on' : '')} title="Gallery view" onClick={() => setGallery(g => g ? null : { parent: null })}><LayoutGrid size={16} /></button>
              <button className={'icon ' + (sel ? 'on' : '')} title="Select notes" onClick={() => setSel(x => x ? null : [])}><CheckSquare size={16} /></button>
              <button className="icon" title="New note" onClick={() => newNote(null)}><Plus size={17} /></button></div>
            <div className="side-fold"><button onClick={() => setAllCollapsed(true)}>Collapse all</button><button onClick={() => setAllCollapsed(false)}>Expand all</button></div>
            {sel && <div className="selbar"><b>{sel.length} selected</b>
              <button onClick={() => setSel(sel.length === vault.notes.length ? [] : vault.notes.map(n => n.id))}>{sel.length === vault.notes.length ? 'Select none' : 'Select all'}</button>
              <button disabled={!sel.length} onClick={() => { sel.forEach(id => duplicate(id)); setSel(null) }}><Copy size={13} /> Copy</button>
              <button className="danger" disabled={!sel.length} onClick={() => deleteMany(sel)}><Trash2 size={13} /> Delete</button>
              <button onClick={() => setSel(null)}>Cancel</button></div>}
            <div className="tree" onDragOver={e => e.preventDefault()} onDrop={() => { const d = dragRef.current; dragRef.current = null; if (d) reparent(d, null) }}>
              <div className="sec">Notes</div>
              {filtered ? filtered.map(n => <div key={n.id} className={'tree-item ' + (n.id === activeId ? 'sel' : '')} onClick={() => sel ? toggleSel(n.id) : open(n.id)} onContextMenu={e => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY, kind: 'note', id: n.id }) }}><FileText size={14} /><span className="t">{n.title || 'Untitled'}</span></div>)
                : children(null).map(n => <TreeRow key={n.id} n={n} depth={0} />)}
              <button className="quiz-side" onClick={() => setModal('quiz')}><GraduationCap size={15} /> Quiz mode</button>
              <div className="sec">Mind maps <button className="icon" title="New mind map" onClick={() => setModal('newmap')}><Plus size={14} /></button></div>
              {vault.maps.filter(m => !query || m.title.toLowerCase().includes(query.toLowerCase())).map(m => (
                <div key={m.id} className={'tree-item ' + (inMap && m.id === activeMapId ? 'sel' : '')} onClick={() => openMapId(m.id)} onContextMenu={e => { e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY, kind: 'map', id: m.id }) }}>
                  <Network size={14} /><span className="t">{m.title || 'Untitled map'}</span>
                  <button className="more" onClick={e => { e.stopPropagation(); setCtx({ x: e.clientX, y: e.clientY, kind: 'map', id: m.id }) }}><MoreHorizontal size={14} /></button>
                </div>))}
              {!vault.maps.length && <div className="empty small">One map per subject. Tap + to start.</div>}
            </div>
            <div className="side-bot"><button onClick={() => importRef.current?.click()}><FolderInput size={14} /> Import (.md, .onyx)</button><button onClick={() => newNote(null)}><Plus size={14} /> New note</button></div>
            <input ref={importRef} type="file" multiple hidden onChange={e => { if (e.target.files) importFiles(e.target.files); e.target.value = '' }} />
          </aside>
        )}
        {sidebar && innerWidth >= 900 && <div className="resizer" title="Drag to resize, double-click to reset" onDoubleClick={() => { setSideW(264); try { localStorage.removeItem('onyx.sideW') } catch { /* ignore */ } }} onPointerDown={e => { e.preventDefault(); const x0 = e.clientX, w0 = sideW; let w = w0; const mv = (ev: PointerEvent) => { w = Math.min(560, Math.max(200, w0 + ev.clientX - x0)); setSideW(w) }; const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); try { localStorage.setItem('onyx.sideW', String(w)) } catch { /* ignore */ } }; addEventListener('pointermove', mv); addEventListener('pointerup', up) }} />}
        <main>
          {gallery ? <Gallery notes={vault.notes} maps={vault.maps} parent={gallery.parent} onParent={p => setGallery({ parent: p })} onOpen={open} />
          : inMap
            ? <>
              <div className="map-head"><input className="map-title" value={map!.title} onChange={e => patchMap({ ...map!, title: e.target.value, updatedAt: Date.now() })} placeholder="Map name" />
                {map!.noteId && vault.notes.some(n => n.id === map!.noteId) && <button className="btn" onClick={() => open(map!.noteId!)}><FileText size={14} /> Open note</button>}</div>
              <MapCanvas key={map!.id} map={map!} notes={vault.notes} ownerId={map!.noteId} aiOn={aiReady(settings)} onChange={patchMap} onOpenNote={open} onOpenMap={openMapId} parentMap={map!.parentMapId ? (() => { const pm = vault.maps.find(x => x.id === map!.parentMapId); return pm ? { id: pm.id, title: pm.title } : undefined })() : undefined} onSubmap={(label, noteId) => { const sm: MindMap = { id: uid('m'), title: label, nodes: [{ id: 'root', label, x: 0, y: 0, ...(noteId ? { noteId } : {}) }], edges: [], updatedAt: Date.now(), parentMapId: map!.id, ...(noteId ? { noteId } : {}) }; setVault(v => ({ ...v, maps: [...v.maps, sm] })); return sm.id }}
                onCreateNote={(t, parent) => createNote(t, 'child', parent)} onExpand={expandNode} onGenIcon={what => genIcon(askAI, what)} onRegenerate={map!.noteId ? rebuildMap : undefined} />
            </>
            : <div className="scroll"><div className="page">
              {note.aiDraft && <div className="draftbar"><Sparkles size={14} /><span>This note was written by an AI. Check it, then keep it.</span><button className="btn" onClick={() => keepDraft(note.id)}>Keep this note</button>{vault.notes.some(n => n.parentId === note.id && n.aiDraft) && <button className="btn" onClick={() => keepDraft(note.id, true)}>Keep it and its sub-notes</button>}</div>}
              <Editor key={note.id} note={note} notes={vault.notes} maps={vault.maps}
                onChange={blocks => patchNote(note.id, () => ({ blocks }))}
                onTitle={title => patchNote(note.id, () => ({ title }))}
                onOpenNote={open} onCreateNote={createNote} onOpenMap={openMapId}
                onNewMap={k => addMap(k === 'note' ? seedMap(note, vault.notes) : BLANK_MAP(note.title ? note.title + ' map' : 'New map', note.id), false)}
                onAIDiagram={k => { setDiagKind(k); setModal('diagram') }} onTweakSim={(html, ins) => tweakSim(askAI, html, ins)} autoCorrect={settings.autoCorrect} onPhoto={() => setPhoto('insert')} onReadInk={async png => readImages(askAI, [{ mime: 'image/png', data: png }], 'handwriting', false)} onFix={id => { if (!aiReady(settingsRef.current)) return notify('Add an AI key in Settings (or set up your ONYX Cloud AI) to use the writing fixer.'); setFixBlock(id); setModal('writefix') }} />
              <div className="meta">Edited {timeAgo(note.updatedAt)} · {note.blocks.reduce((s, b) => s + (b.text.trim() ? b.text.trim().split(/\s+/).length : 0), 0)} words</div>
            </div></div>}
        </main>
        {drawer && (
          <aside className="drawer">
            <Studio getVault={() => vaultRef.current} setVault={v => { vaultRef.current = v; setVault(v) }} note={note} notes={vault.notes} settings={settings} ask={askAI} notify={notify} onSettings={setSettings} openSettings={() => setModal('settings')}
              tab={drawerTab} setTab={setDrawerTab} openMap={showMap} onBuild={buildTopic} onQuiz={() => setModal('quiz')} onAutomation={proposeAuto} onSvg={insertSvg} onSim={h => insertSim(h)} onAIDiagram={() => { setDiagKind(undefined); setModal('diagram') }}
              onCards={(cards: Card[]) => patchNote(note.id, () => ({ cards }), false)}
              onAppend={blocks => { setView('note'); patchNote(note.id, n => ({ blocks: [...n.blocks.filter((b, i) => i < n.blocks.length - 1 || b.text || b.type !== 'p'), ...blocks] })); notify('Added to your note.') }}
              onDraft={draft} />
          </aside>
        )}
      </div>

      {ctx && <ContextMenu x={ctx.x} y={ctx.y} items={ctxItems(ctx.kind, ctx.id)} close={() => setCtx(null)} />}
      {modal === 'settings' && <SettingsModal s={settings} onChange={setSettings} status={status} onClose={() => setModal(null)} onSetup={() => { setModal(null); setSetup(true) }} onSync={() => runSync(true)} onImportAI={() => { setModal(null); setImportOpen('') }} onRunAuto={runAuto} onEmailPermission={enableEmail}
        onResetPeriod={() => setSettings(s => ({ ...s, usagePeriod: { input: 0, output: 0, requests: 0, cost: 0 } }))} />}
      {styleId && vault.notes.find(n => n.id === styleId) && <StyleDialog note={vault.notes.find(n => n.id === styleId)!} onChange={p => patchNote(styleId, () => p, false)} onClose={() => setStyleId(null)} />}
      {modal === 'outline' && <Outline notes={vault.notes} maps={vault.maps} onOpen={open} onExport={exportOnyx} onClose={() => setModal(null)} />}
      {modal === 'share' && <ShareDialog note={note} vault={vault} relayUrl={settings.relayUrl} onCollab={c => patchNote(note.id, () => ({ collab: c }), false)} onShared={id => patchNote(note.id, () => ({ shareId: id }), false)} onClose={() => setModal(null)} />}
      {modal === 'history' && <HistoryDialog note={note} onClose={() => setModal(null)} onRestore={(title, blocks) => { snapshot(note, true); patchNote(note.id, () => ({ title, blocks })); notify('Restored an earlier version. The version you replaced is in History too.') }} />}
      {modal === 'writefix' && <WritingFixDialog blocks={note.blocks} blockId={fixBlock} ask={askAI} onClose={() => setModal(null)} onApply={map => { snapshot(note, true); patchNote(note.id, n => ({ blocks: n.blocks.map(b => ({ ...b, ...(map.has(b.id + 'text') ? { text: map.get(b.id + 'text')! } : {}), ...(map.has(b.id + 'body') ? { body: map.get(b.id + 'body')! } : {}) })) })); notify(`Applied ${map.size} ${map.size === 1 ? 'change' : 'changes'}.`, { label: 'History', run: () => setModal('history') }) }} />}
      {modal === 'help' && <HelpDialog onClose={() => setModal(null)} onManual={() => setModal('manual')} />}
      {modal === 'agent' && <AgentDialog get={() => vaultRef.current} set={v => { vaultRef.current = v; setVault(v) }} onClose={() => setModal(null)} />}
      {modal === 'manual' && <ManualDialog onClose={() => setModal(null)} />}
      {moveId && (() => {
        const mv = vault.notes.find(n => n.id === moveId)!, bad = new Set<string>([moveId])
        for (let ch = true; ch;) { ch = false; for (const n of vault.notes) if (n.parentId && bad.has(n.parentId) && !bad.has(n.id)) { bad.add(n.id); ch = true } }
        const rows: { n: Note; d: number }[] = [], walk = (pid: string | null, d: number) => children(pid).forEach(n => { rows.push({ n, d }); walk(n.id, d + 1) })
        walk(null, 0)
        return <Modal title={`Move “${mv?.title || 'Untitled'}” into…`} onClose={() => setMoveId(null)}>
          <div className="mv-list">
            <button onClick={() => { reparent(moveId, null); setMoveId(null); notify('Moved to top level.') }}><ArrowUpToLine size={14} /> Top level</button>
            {rows.map(({ n, d }) => <button key={n.id} disabled={bad.has(n.id)} style={{ paddingLeft: 12 + d * 18 }} onClick={() => { reparent(moveId, n.id); setCollapsed(c => ({ ...c, [n.id]: false })); setMoveId(null); notify(`Moved into “${n.title || 'Untitled'}”.`) }}><FileText size={14} /> {n.title || 'Untitled'}</button>)}
          </div></Modal>
      })()}
      {pendingAuto && <ApproveAutomation a={pendingAuto} onClose={() => setPendingAuto(null)} onApprove={a => { setSettings(s => ({ ...s, automations: [...(s.automations || []), { ...a, created: Date.now() }] })); setPendingAuto(null); notify(`Saved “${a.name}”.`) }} />}
      {photo && <PhotoNotes ask={askAI} insert={photo === 'insert'} onClose={() => setPhoto(null)} onDone={(title, md) => {
        if (photo === 'insert') patchNote(note.id, n => ({ blocks: [...n.blocks.filter((b, i) => i < n.blocks.length - 1 || b.text || b.type !== 'p'), ...textToBlocks(md), block('p', '')] }))
        else takeInbox([{ id: 'photo:' + Date.now(), name: 'photo-notes.md', text: `---\ntitle: "${title.replace(/"/g, "'")}"\nsource: photo\n---\n\n${md}\n` }])
        notify(photo === 'insert' ? 'Added the text from your photos.' : 'Made a note from your photos. It is a draft you can review and keep.')
      }} />}
      {importOpen !== null && <ImportAI seed={importOpen} onImport={importText} onClose={() => setImportOpen(null)} />}
      {modal === 'quiz' && <QuizMode note={note} notes={vault.notes} settings={settings} ask={askAI} onClose={() => setModal(null)} onCards={(cards: Card[]) => patchNote(note.id, () => ({ cards }), false)} openSettings={() => setModal('settings')} />}
      {modal === 'diagram' && <DiagramDialog note={note} settings={settings} ask={askAI} onClose={() => setModal(null)} onMap={m => addMap(m)} onSvg={insertSvg} onSim={h => insertSim(h)} initial={diagKind} onTopic={async (t, c) => { await buildTopic(t, c) }} openSettings={() => setModal('settings')} />}
      {modal === 'newmap' && <NewMapDialog notes={vault.notes} activeId={note.id} ready={aiReady(settings)} onClose={() => setModal(null)}
        onBlank={t => { addMap(BLANK_MAP(t)); setModal(null) }}
        onFromNote={id => { const n = vault.notes.find(x => x.id === id)!; addMap(seedMap(n, vault.notes)); setModal(null) }}
        onAI={async t => { addMap(await genMindmap(askAI, t, '')); setModal(null) }} />}
      {palette && <Palette mode={palette} notes={vault.notes} commands={commands} onOpen={open} onClose={() => setPalette(null)} />}
      {conflicts.length > 0 && <ConflictDialog conflicts={conflicts} onClose={() => setConflicts([])}
        onResolve={(id, blocks, title) => { patchNote(id, () => ({ blocks, title })); setConflicts(c => c.filter(x => x.id !== id)) }} />}
      {setup && <SetupWizard s={settings} onChange={setSettings} onDone={() => { markSetupDone(); setSetup(false); if (settings.syncMode === 'drive') runSync(true) }} />}
      {toast && <div className="toast"><span>{toast.text}</span>{toast.action && <button className="act" onClick={() => { toast.action!.run(); setToast(null) }}>{toast.action.label}</button>}<button className="x" aria-label="Dismiss" onClick={() => setToast(null)}><X size={14} /></button></div>}
    </div>
  )
}
