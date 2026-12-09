# ONYX MCP server

Implement this package with `@modelcontextprotocol/server` and Zod against the selected vault root. The public tool surface is:

- `read_vault_readme`
- `list_notes`
- `read_note`
- `search_vault`
- `list_attachments`
- `read_attachment_text`
- `create_draft_note`
- `propose_note_edit`
- `create_mindmap_draft`

Write operations must stage content in `/ai-drafts` and retain existing material in `/.history` before applying approved changes.
