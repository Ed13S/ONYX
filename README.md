# ONYX

A local-first study vault: block-based notes, a visual equation editor, linked mind maps, an AI tutor, flashcards, and optional Google Drive sync. Static site, so it runs on GitHub Pages with no backend.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # outputs dist/
```

## What works today

- **Block editor.** Click and type. `/` on an empty line inserts equations, dropdowns, note links, files, mind maps. `# `, `## `, `- `, `[] `, `> ` shortcuts. Right-click any block for options. Drag/drop or paste files.
- **Equations.** WYSIWYG via MathLive. A bar of templates (fractions, powers, roots, sums, integrals, matrices, Greek, symbols) and a touch keyboard. No LaTeX needed.
- **Notes and links.** Nested notes in the sidebar (drag to re-parent, right-click menu). A link block searches existing notes or creates one, asking whether it goes inside the current note, on its own, or "let ONYX decide" (AI if configured, otherwise keyword matching).
- **Mind maps.** Pan/zoom canvas; drag nodes; drag the dot on a line to bend it; Tab/Enter add branch/sibling; "Create page" turns a node into a child note; link nodes to existing notes; AI "Expand" and "Rebuild"; tidy layout.
- **AI.** Settings -> AI: OpenRouter, Gemini, OpenAI, Anthropic and any OpenAI-compatible endpoint (Ollama, LM Studio, Groq). Per-provider key/model, Test connection, ordered fallback chain (any provider can fail over to any other), "free only" mode, request/token usage counters (current period and lifetime). Without a key the tutor falls back to simple local answers.
- **Study tools.** Tutor chat that reads the open note; flashcards with spaced review; Cornell notes / cheat sheet / summary saved as drafts; two-host audio overview played with the browser's speech engine.
- **Google Drive sync.** Guided sign-in (Google Identity Services, `drive.file` scope). Syncs one file, `onyx-vault.json`, in a Drive folder you name. Interval 15s/30s/60s/5m/manual, debounced sync after edits, runs in the background. Conflicts: keep latest (old version saved to history) or a side-by-side chooser (keep mine / theirs / both / edit).
- **Command palette** `Ctrl/Cmd+K`, **quick switcher** `Ctrl/Cmd+P`, share/export (Markdown, print/PDF, whole-vault backup), Markdown import.

- **Outside AIs.** Settings -> Outside AI: assistants with Google Drive access save `.md`/Google Docs into `ONYX/ai-drafts`; ONYX imports them as drafts on sync (asks for read-only Drive scope).
- **Install as an app** on iPad/iPhone (Share -> Add to Home Screen), Android, Windows and Mac (browser Install button).

Data is stored in the browser (localStorage for notes, IndexedDB for attachments).

## Google sign-in setup (free, no billing)

1. https://console.cloud.google.com/apis/credentials -> create a project.
2. Enable the Google Drive API and set up the OAuth consent screen (External; add yourself as a test user).
3. Create an OAuth client ID (Web application). Add your site origin, e.g. `https://ed13s.github.io`, under Authorised JavaScript origins.
4. Either paste the Client ID in ONYX's setup, or set the repo variable `GOOGLE_CLIENT_ID` (Settings -> Secrets and variables -> Actions -> Variables) so visitors only press "Sign in with Google".

## Deploy to GitHub Pages

Settings -> Pages -> Source: **GitHub Actions**. Pushing to `main` builds and publishes via `.github/workflows/deploy.yml`.

## Not built yet

See [HANDOFF.md](HANDOFF.md).
