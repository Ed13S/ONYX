# ONYX handoff

State as of the v2 rewrite. Everything listed under "Working" was exercised in a headless-Chrome smoke test (equation insert, slash menu, map drag/branch/create page, settings, palette); AI calls and Google Drive were **not** tested against live services.

## Architecture
- `src/store.ts` data model helpers, localStorage persistence, version history, seed notes, markdown conversion.
- `src/types.ts` Note/Block/MindMap/Settings types.
- `src/Editor.tsx` block editor (slash menu, context menu, link/file/toggle/equation blocks).
- `src/Equation.tsx` MathLive wrapper + template palette. Fonts copied to `public/mathlive-fonts`.
- `src/MindMap.tsx` SVG canvas (pan/zoom, drag, bendable edges via quadratic control offset `bx,by`).
- `src/ai.ts` provider calls (OpenAI-compatible, Anthropic, Gemini), failover chain, usage hooks, local fallback tutor.
- `src/drive.ts` Google Identity Services token flow + Drive REST sync of `onyx-vault.json`, merge logic.
- `src/Studio.tsx` tutor chat, flashcards, summaries, audio overview. `src/Settings.tsx`, `src/Setup.tsx`, `src/Dialogs.tsx`, `src/App.tsx`.

## Added in v2.1
Inline math (`$latex$` stored, chips in editor, popover editor, Ctrl/Cmd+M), `/` menu never writes the slash, h3 headings, markdown-aware chat (headings, bold, equations, SVG), file uploads to the tutor (PDF, DOCX, text, images), AI diagrams (illustration / flowchart / mind map), multiple separate mind maps with arrows and edge labels, clear chat (undo), chat download behind a notification button, outside-AI inbox via Drive `ai-drafts` folder (+ `AGENTS.md`), PWA manifest, touch long-press menus, pinch zoom on maps. Mock-AI browser tests passed; real providers and Google still untested.

## Known gaps / next priorities
1. **Test with real keys**: each provider's request shape, Test connection, and the fallback chain. Default model ids may need updating.
2. **Test Google sign-in/sync** with a real Client ID. Token expires after ~1h and silent re-auth needs a popup, so the status pill shows "Reconnect" and the user clicks it. Consider a refresh approach.
3. **Attachments are not synced** to Drive (they live in IndexedDB only). Plan: upload to `/attachments/` in the Drive folder with resumable uploads.
4. **Sync format**: one JSON file, not the `/notes/*.md` + frontmatter vault layout from the original brief. Local-folder (File System Access) and Hybrid modes are not implemented. `.history/` is kept in localStorage (last 15 versions per note), not in files.
5. **Conflict view** is a line-level highlight, not a true hunk-by-hunk merge.
6. **Auto-select model** currently just follows the fallback order; it does not route by task type. No per-preset nicknames / "show in chat menu" manager, no OpenRouter OAuth, no Gemini Deep Research.
7. **Inline equations**: equations are their own blocks; no inline math inside paragraph text.
8. **Importers**: only `.md`/`.txt`. No Notion/Obsidian zip, ENEX, Roam/Logseq.
9. **Not built**: `/mcp-server` (only a contract README), desktop packaging (Tauri/Electron + workflow), ads slot, export-chat-with-files zip / "continue in external AI", AI-draft diff/merge staging (drafts currently become ordinary notes tagged `ai-draft`), PDF/DOCX/XLSX viewers (images, audio, video, PDF, text previews work).
10. Mind-map edges are straight until bent; no undo/redo anywhere yet.
