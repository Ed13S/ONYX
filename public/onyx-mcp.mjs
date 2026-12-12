#!/usr/bin/env node
// ONYX MCP server: lets Claude, ChatGPT, Cursor and other MCP apps write notes into ONYX.
// Zero dependencies, Node 18+. It saves Markdown files into an "AI inbox" folder that ONYX watches.
//   ONYX_INBOX=/path/to/ai-drafts node onyx-mcp.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'

const expand = p => p.replace(/^~(?=$|[\\/])/, os.homedir())
const INBOX = path.resolve(expand(process.env.ONYX_INBOX || path.join(os.homedir(), 'ONYX', 'ai-drafts')))
fs.mkdirSync(INBOX, { recursive: true })

const GUIDE = `# ONYX: instructions for AI assistants

Notes you save appear in the student's ONYX notebook as drafts they can review and keep.

Writing style
- Structure with "# " (title), "## " sections, "### " subsections, "- " bullets and "1. " numbered steps.
- Maths: LaTeX between dollar signs, $V = I R$ inline and $$ ... $$ for a displayed equation.
- No HTML. Short paragraphs. Include a worked example and a quick check where it helps learning.

Tools
- onyx_create_note: one note. Optional parent (the title of an existing or same-batch note) nests it.
- onyx_create_topic: an overview note plus several linked sub-pages in one call (best for "make notes on X").
- onyx_append_to_note: add material to a note that already exists (matched by title).
`
try { if (!fs.existsSync(path.join(INBOX, 'AGENTS.md'))) fs.writeFileSync(path.join(INBOX, 'AGENTS.md'), GUIDE) } catch {}

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'note'
const q = s => `"${String(s).replace(/"/g, "'").replace(/\n/g, ' ')}"`
let seq = 0
function write({ title, markdown, parent, tags, append }) {
  const fm = ['---', `title: ${q(title)}`, parent ? `parent: ${q(parent)}` : '', tags?.length ? `tags: [${tags.join(', ')}]` : '', append ? 'append: true' : '', 'source: mcp', '---', ''].filter(l => l !== '')
  const name = `${Date.now()}-${String(seq++).padStart(3, '0')}-${slug(title)}.md`
  fs.writeFileSync(path.join(INBOX, name), fm.join('\n') + '\n\n' + String(markdown || '').trim() + '\n')
  return name
}

const str = { type: 'string' }
const TOOLS = [
  { name: 'onyx_create_note', description: 'Create one study note in the user\'s ONYX notebook. Write the body as Markdown (# ## ### headings, - bullets, $LaTeX$ maths).', inputSchema: { type: 'object', properties: { title: str, markdown: { ...str, description: 'Full note body in Markdown' }, parent: { ...str, description: 'Optional: title of a note to nest this one inside' }, tags: { type: 'array', items: str } }, required: ['title', 'markdown'] } },
  { name: 'onyx_create_topic', description: 'Create a whole topic: an overview note plus several linked sub-pages, nested under it. Use for "make notes on X".', inputSchema: { type: 'object', properties: { title: str, overview: { ...str, description: 'Markdown overview of the topic' }, pages: { type: 'array', items: { type: 'object', properties: { title: str, markdown: str, parent: { ...str, description: 'Optional: title of another page in this topic to nest under (defaults to the overview)' } }, required: ['title', 'markdown'] } }, tags: { type: 'array', items: str } }, required: ['title', 'pages'] } },
  { name: 'onyx_append_to_note', description: 'Add Markdown to the end of an existing ONYX note, matched by its exact title. Creates it if missing.', inputSchema: { type: 'object', properties: { title: str, markdown: str }, required: ['title', 'markdown'] } },
  { name: 'onyx_format_guide', description: 'How to format notes so they import cleanly into ONYX.', inputSchema: { type: 'object', properties: {} } },
  { name: 'onyx_list_inbox', description: 'List files waiting in the ONYX inbox that ONYX has not imported yet.', inputSchema: { type: 'object', properties: {} } },
]

function call(name, a = {}) {
  if (name === 'onyx_create_note') { write(a); return `Saved “${a.title}” to the ONYX inbox. It will appear as a draft in ONYX within seconds.` }
  if (name === 'onyx_create_topic') {
    write({ title: a.title, markdown: a.overview || '', tags: a.tags })
    for (const p of a.pages || []) write({ title: p.title, markdown: p.markdown, parent: p.parent || a.title, tags: a.tags })
    return `Saved the topic “${a.title}” with ${(a.pages || []).length} linked pages to the ONYX inbox.`
  }
  if (name === 'onyx_append_to_note') { write({ ...a, append: true }); return `Queued an addition to “${a.title}”.` }
  if (name === 'onyx_format_guide') return GUIDE
  if (name === 'onyx_list_inbox') { const f = fs.readdirSync(INBOX).filter(x => x.endsWith('.md') && x !== 'AGENTS.md'); return f.length ? f.join('\n') : 'The inbox is empty.' }
  throw new Error('Unknown tool: ' + name)
}

const send = o => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n')
readline.createInterface({ input: process.stdin }).on('line', line => {
  let m; try { m = JSON.parse(line) } catch { return }
  const { id, method, params } = m
  if (id === undefined) return // notifications
  try {
    if (method === 'initialize') send({ id, result: { protocolVersion: params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'onyx', version: '1.0.0' }, instructions: 'Use these tools to write study notes into the user\'s ONYX notebook. Call onyx_format_guide for formatting.' } })
    else if (method === 'tools/list') send({ id, result: { tools: TOOLS } })
    else if (method === 'tools/call') { try { send({ id, result: { content: [{ type: 'text', text: call(params.name, params.arguments) }] } }) } catch (e) { send({ id, result: { isError: true, content: [{ type: 'text', text: String(e.message || e) }] } }) } }
    else if (method === 'ping') send({ id, result: {} })
    else send({ id, error: { code: -32601, message: 'Method not found' } })
  } catch (e) { send({ id, error: { code: -32603, message: String(e.message || e) } }) }
})
