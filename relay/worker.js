// ONYX relay: a tiny free Cloudflare Worker so Claude.ai / ChatGPT (cloud AIs) can write notes into ONYX.
//   AI app  --(remote MCP over HTTPS)-->  this Worker (holds notes in KV)  <--(polls)--  your ONYX app
// Set a long random secret as the ONYX_SECRET variable. Your MCP URL is  https://<worker>/mcp/<ONYX_SECRET>
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' }
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...CORS } })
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

const slug = s => String(s || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'note'
const q = s => `"${String(s).replace(/"/g, "'").replace(/\n/g, ' ')}"`
let seq = 0
const box = env => env.INBOX.get(env.INBOX.idFromName('main'))
const boxCall = (env, path, body) => box(env).fetch('https://box' + path, body ? { method: 'POST', body: JSON.stringify(body) } : undefined).then(r => r.json())
export class Inbox {
  constructor(state) { this.st = state.storage }
  async fetch(req) {
    const p = new URL(req.url).pathname, b = req.method === 'POST' ? await req.json() : null
    if (p === '/put') { await this.st.put(b.id, b.item); return Response.json({ ok: true }) }
    if (p === '/del') { await this.st.delete(b.ids || []); return Response.json({ ok: true }) }
    const m = await this.st.list({ prefix: 'n:', limit: 30 }); return Response.json({ items: [...m].map(([id, v]) => ({ id, ...v })) })
  }
}
async function put(env, { title, markdown, parent, tags, append }) {
  const fm = ['---', `title: ${q(title)}`, parent ? `parent: ${q(parent)}` : '', tags?.length ? `tags: [${tags.join(', ')}]` : '', append ? 'append: true' : '', 'source: relay', '---', ''].filter(l => l !== '')
  const id = `n:${String(Date.now()).padStart(14, '0')}:${String(seq++).padStart(3, '0')}:${Math.random().toString(36).slice(2, 6)}`
  await boxCall(env, '/put', { id, item: { name: `${slug(title)}.md`, text: fm.join('\n') + '\n\n' + String(markdown || '').trim() + '\n' } })
}
const str = { type: 'string' }
const TOOLS = [
  { name: 'onyx_create_note', description: 'Create one study note in the user\'s ONYX notebook. Write the body as Markdown (# ## ### headings, - bullets, $LaTeX$ maths).', inputSchema: { type: 'object', properties: { title: str, markdown: { ...str, description: 'Full note body in Markdown' }, parent: { ...str, description: 'Optional: title of a note to nest this one inside' }, tags: { type: 'array', items: str } }, required: ['title', 'markdown'] } },
  { name: 'onyx_create_topic', description: 'Create a whole topic: an overview note plus several linked sub-pages, nested under it. Use for "make notes on X".', inputSchema: { type: 'object', properties: { title: str, overview: { ...str, description: 'Markdown overview of the topic' }, pages: { type: 'array', items: { type: 'object', properties: { title: str, markdown: str, parent: { ...str, description: 'Optional: title of another page in this topic to nest under (defaults to the overview)' } }, required: ['title', 'markdown'] } }, tags: { type: 'array', items: str } }, required: ['title', 'pages'] } },
  { name: 'onyx_append_to_note', description: 'Add Markdown to the end of an existing ONYX note, matched by its exact title. Creates it if missing.', inputSchema: { type: 'object', properties: { title: str, markdown: str }, required: ['title', 'markdown'] } },
  { name: 'onyx_format_guide', description: 'How to format notes so they import cleanly into ONYX.', inputSchema: { type: 'object', properties: {} } },
  // (inbox listing not needed on the relay)
]

async function call(env, name, a = {}) {
  if (name === 'onyx_create_note') { await put(env, a); return `Saved “${a.title}”. It will appear as a draft in ONYX within about 15 seconds (ONYX must be open).` }
  if (name === 'onyx_create_topic') {
    await put(env, { title: a.title, markdown: a.overview || '', tags: a.tags })
    for (const p of a.pages || []) await put(env, { title: p.title, markdown: p.markdown, parent: p.parent || a.title, tags: a.tags })
    return `Saved the topic “${a.title}” with ${(a.pages || []).length} linked pages. It will appear in ONYX as drafts within about 15 seconds.`
  }
  if (name === 'onyx_append_to_note') { await put(env, { ...a, append: true }); return `Queued an addition to “${a.title}”.` }
  if (name === 'onyx_format_guide') return GUIDE
  throw new Error('Unknown tool: ' + name)
}

async function rpc(env, m) {
  const { id, method, params } = m
  if (id === undefined) return null
  try {
    if (method === 'initialize') return { jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'onyx', version: '1.0.0' }, instructions: 'Use these tools to write study notes into the user\'s ONYX notebook. Call onyx_format_guide first if unsure of the format.' } }
    if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } }
    if (method === 'tools/call') { try { return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: await call(env, params.name, params.arguments) }] } } } catch (e) { return { jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: String(e.message || e) }] } } } }
    if (method === 'ping') return { jsonrpc: '2.0', id, result: {} }
    return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } }
  } catch (e) { return { jsonrpc: '2.0', id, error: { code: -32603, message: String(e.message || e) } } }
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
    const url = new URL(req.url), parts = url.pathname.split('/').filter(Boolean)
    if (!parts.length) return new Response('ONYX relay is running. Your MCP URL is https://' + url.host + '/mcp/<your ONYX_SECRET>', { headers: { 'content-type': 'text/plain' } })
    if (!env.ONYX_SECRET || env.ONYX_SECRET.length < 12) return json({ error: 'Set ONYX_SECRET (12+ characters) in the Worker variables.' }, 500)
    if (parts[1] !== env.ONYX_SECRET) return json({ error: 'Not found' }, 404)
    if (parts[0] === 'mcp') {
      if (req.method === 'GET') return new Response('ONYX MCP endpoint (POST JSON-RPC)', { status: 405, headers: { allow: 'POST', ...CORS } })
      let body; try { body = await req.json() } catch { return json({ error: 'bad json' }, 400) }
      if (Array.isArray(body)) { const out = (await Promise.all(body.map(m => rpc(env, m)))).filter(Boolean); return out.length ? json(out) : new Response(null, { status: 202, headers: CORS }) }
      const out = await rpc(env, body)
      return out ? json(out) : new Response(null, { status: 202, headers: CORS })
    }
    if (parts[0] === 'inbox') {
      if (!env.INBOX) return json({ error: 'Storage is not attached to this Worker.' }, 500)
      if (req.method === 'POST') { const { ids } = await req.json().catch(() => ({ ids: [] })); await boxCall(env, '/del', { ids: (ids || []).filter(i => /^n:/.test(i)) }); return json({ ok: true }) }
      return json(await boxCall(env, '/list'))
    }
    return json({ error: 'Not found' }, 404)
  },
}
