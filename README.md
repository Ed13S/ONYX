# ONYX

Local-first study vault, designed as a React/Vite web app that also provides a clean foundation for desktop packaging.

## Run

```bash
npm install
npm run dev
```

The prototype persists notes in browser local storage, includes an offline-first workspace, file-import affordance, command palette (`Cmd/Ctrl+K`), settings, sync status, AI composer, and Study Studio. Production storage adapters can use the `/notes`, `/attachments`, `/ai-drafts`, and `/.history` layout described in the brief.

## Suggested integrations

- Google Drive: OAuth 2.0 PKCE and resumable uploads in a `DriveStorageAdapter`.
- Desktop: package this Vite build with Electron or Tauri and implement a native folder adapter.
- AI: route provider requests through an ordered provider chain; save generated note content to `/ai-drafts` before merge.
- MCP: see `mcp-server/README.md` for the intended server contract.

## Deploying GitHub Pages

`vite.config.ts` uses a relative base, so it is safe for project-subpath hosting. Build with `npm run build` and publish `dist/`.
