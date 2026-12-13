# ONYX

A study vault that lives in your browser: block-based notes, a visual equation editor, linked mind maps, an AI tutor and flashcards, with optional Google Drive sync. No account and nothing to install.

**Open it here: <https://ed13s.github.io/ONYX/>**

You can install it like an app: on iPad or iPhone use Share → Add to Home Screen, on Android, Windows and Mac use the Install button in your browser.

## What you can do

- **Write notes in blocks.** Click and type. Type `/` on an empty line to add equations, dropdowns, note links, files or mind maps. Shortcuts: `# `, `## `, `- `, `[] `, `> `. Right-click any block for options, and drag or paste files in.
- **Write equations without LaTeX.** A visual editor with templates (fractions, powers, roots, sums, integrals, matrices, Greek letters) and a touch keyboard. Inline maths works too (`Ctrl/Cmd+M`).
- **Organise notes.** Nest notes in the sidebar and drag to rearrange. A link block finds an existing note or makes a new one.
- **Draw mind maps.** Pan and zoom, drag nodes, bend lines, and press Tab or Enter to add branches. Turn any node into its own page, or link it to a note.
- **Study with the AI tutor.** It reads the note you have open. Ask questions, make flashcards with spaced review, and generate Cornell notes, cheat sheets and summaries. You can attach PDFs, Word files, text and images.
- **Quick navigation.** Command palette `Ctrl/Cmd+K`, quick switcher `Ctrl/Cmd+P`.
- **Share and back up.** Export as Markdown, print or save as PDF, or back up the whole vault. You can also import Markdown files.

## Setting up the AI tutor (optional)

Open **Settings → AI** and add a key for any provider you like: OpenRouter, Gemini, OpenAI, Anthropic, or an OpenAI-compatible service such as Ollama, LM Studio or Groq. Press **Test connection** to check it. You can set a backup order so another provider takes over if one fails, and a "free only" mode. Without a key the tutor gives simple local answers.

Your key is stored only in your browser and is sent only to the provider you chose.

## Google Drive sync (optional)

In **Settings**, press **Sign in with Google**. ONYX saves one file, `onyx-vault.json`, in a Drive folder you name, and only has access to files it creates itself. Pick how often it syncs, or sync by hand. If the same note changed in two places, you choose which version to keep, or keep both.

If Settings asks for a **Client ID**, Drive sync has not been switched on for this site yet, and you can still use everything else.

## Your data and privacy

Notes are stored in your browser (attachments in its database). Nothing is sent to a server unless you turn on Drive sync or the AI tutor. Clearing your browser data erases your vault, so back it up regularly. Read the [privacy policy](https://ed13s.github.io/ONYX/privacy.html).

## Known limits

- Attachments are not synced to Drive yet.
- There is no undo or redo yet.
- You can import `.md` and `.txt` files only.
- AI and Drive features depend on your own keys and sign-in, and can fail if a provider changes.

<!-- more-tools:start -->
## More free tools

Everything below runs in your browser with nothing to install. My main site is <https://ed13s.github.io/>.

| Tool | What it does |
|---|---|
| [MakeSpec](https://ed13s.github.io/MakeSpec/) | Turn a project idea into a build plan, 3D model, circuit and code |
| [WireFrame](https://ed13s.github.io/WireFrame/) | Circuit editor with a breadboard view and simulator |
| [ONYX](https://ed13s.github.io/ONYX/) | Study vault with notes, equations, mind maps and an AI tutor |
| [CAS-OS](https://ed13s.github.io/cas-os/) | TI-Nspire-style calculator in the browser |
| [Parts Generator](https://ed13s.github.io/Parts-Generator/) | Make Fritzing and KiCad parts from a description |
| [Part Doctor](https://ed13s.github.io/doc/) | Check and repair Fritzing parts |
| [Enclosure Generator](https://ed13s.github.io/Enclosure-Generator/) | AI-made 3D-printable cases |
| [Exam Timer](https://ed13s.github.io/Exam-Timer/) | Reading and writing time countdown |
<!-- more-tools:end -->

## Licence

All rights reserved. You may use ONYX through the link above, or open an unmodified copy on your own device for personal use. You may not copy, modify, host or redistribute it. Suggestions are welcome: [open an issue](https://github.com/Ed13S/ONYX/issues). Full terms in [LICENSE](LICENSE).

## Install on iPad / iPhone (free, no Xcode)
Open the site in **Safari**, tap **Share → Add to Home Screen**. ONYX then launches full screen like an app, keeps working offline, and uses the same Google sign-in. (Safari is required on iOS; Chrome on iPad can't install web apps.)

## Desktop apps (Mac / Windows)
Run **Actions → Desktop apps → Run workflow** (or push a `v*` tag). Download the `.dmg` / `.exe` from the run's artifacts or the release. The apps are unsigned. On Mac, after dragging ONYX into Applications, run this once in Terminal, then open it normally:

```
xattr -cr /Applications/ONYX.app
```

(If it still refuses, right-click → Open.) Add `http://localhost:47321` to your Google OAuth client's *Authorized JavaScript origins* so sign-in works in the desktop app.

## Connect outside AI tools (MCP, free)
Download `onyx-mcp.mjs` (Settings → Outside AI), point your MCP-capable AI app at it, and choose the same inbox folder in ONYX. See Settings → Outside AI for the config snippet.

## Cloud AIs writing straight into ONYX (Claude.ai, ChatGPT)
`relay/` is a free Cloudflare Worker that speaks MCP over HTTPS. Deploy it from the Cloudflare dashboard (Workers & Pages → Import a repository → `Ed13S/ONYX`, root directory `relay`), add an `ONYX_SECRET` variable, then paste `https://…workers.dev/mcp/<secret>` into ONYX (Settings → Outside AI) and into your AI's custom connector. Notes arrive as drafts while ONYX is open.
