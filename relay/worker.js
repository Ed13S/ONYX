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
    if (p === '/sput') { await this.st.put('s:' + b.id, b.item); return Response.json({ ok: true }) }
    if (p === '/sget') return Response.json({ item: (await this.st.get('s:' + b.id)) || null })
    if (p === '/sdel') { await this.st.delete('s:' + b.id); return Response.json({ ok: true }) }
    if (p === '/gget') return Response.json({ v: (await this.st.get('g:rt')) || null })
    if (p === '/gput') { await this.st.put('g:rt', b.v); return Response.json({ ok: true }) }
    if (p === '/cnew') {
      const meta = { token: b.token, title: b.title, order: [], rev: 0, tomb: {}, seen: {} }
      for (const blk of b.blocks) { meta.rev++; await this.st.put(`cb:${b.doc}:${blk.id}`, { ...blk, r: meta.rev }); meta.order.push(blk.id) }
      meta.titleRev = ++meta.rev
      await this.st.put('cm:' + b.doc, meta); return Response.json({ ok: true })
    }
    if (p === '/csync') {
      const mk = 'cm:' + b.doc, meta = await this.st.get(mk)
      if (!meta || meta.token !== b.token) return Response.json({ error: 'denied' })
      if (b.remove) { const all = await this.st.list({ prefix: `cb:${b.doc}:` }); await this.st.delete([...all.keys(), mk]); return Response.json({ ok: true }) }
      const now = Date.now(); meta.seen[b.client] = now; for (const k in meta.seen) if (now - meta.seen[k] > 60000) delete meta.seen[k]
      for (const blk of (b.upserts || []).slice(0, 400)) {
        if (!blk || typeof blk.id !== 'string' || JSON.stringify(blk).length > 100000) continue
        meta.rev++; await this.st.put(`cb:${b.doc}:${blk.id}`, { ...blk, r: meta.rev })
      }
      for (const id of (b.deletes || []).slice(0, 400)) { await this.st.delete(`cb:${b.doc}:${id}`); meta.tomb[id] = ++meta.rev }
      const tk = Object.keys(meta.tomb); if (tk.length > 500) tk.sort((x, y) => meta.tomb[x] - meta.tomb[y]).slice(0, tk.length - 500).forEach(k => delete meta.tomb[k])
      if (Array.isArray(b.order)) meta.order = b.order.filter(x => typeof x === 'string').slice(0, 2000)
      if (typeof b.title === 'string' && b.title.slice(0, 200) !== meta.title) { meta.title = b.title.slice(0, 200); meta.titleRev = ++meta.rev }
      await this.st.put(mk, meta)
      const since = +b.since || 0, all = await this.st.list({ prefix: `cb:${b.doc}:` })
      return Response.json({ rev: meta.rev, title: meta.title, titleRev: meta.titleRev || 0, order: meta.order, changed: [...all.values()].filter(x => x.r > since), deleted: Object.keys(meta.tomb).filter(k => meta.tomb[k] > since),
        peers: Object.keys(meta.seen).filter(k => k !== b.client && now - meta.seen[k] < 12000).length })
    }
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


// ---- shared note pages: a read-only web page per note, at /s/<id>
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
function inline(t) {
  const math = []
  t = t.replace(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g, (m, a, b) => { math.push(m); return '\u0000' + (math.length - 1) + '\u0000' })
  t = esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" rel="noopener nofollow">$1</a>')
  return t.replace(/\u0000(\d+)\u0000/g, (m, i) => esc(math[+i]))
}
function render(md) {
  const out = []; let list = null
  const close = () => { if (list) { out.push(`</${list}>`); list = null } }
  for (const raw of String(md).split('\n')) {
    const l = raw.trimEnd(); let m
    if (!l.trim()) { close(); continue }
    if ((m = l.match(/^(#{1,3})\s+(.*)/))) { close(); out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`) }
    else if ((m = l.match(/^\s*[-*]\s+(?:\[( |x)\]\s+)?(.*)/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul' } out.push(`<li>${m[1] ? (m[1] === 'x' ? '☑ ' : '☐ ') : ''}${inline(m[2])}</li>`) }
    else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol' } out.push(`<li>${inline(m[1])}</li>`) }
    else if ((m = l.match(/^>\s?(.*)/))) { close(); out.push(`<blockquote>${inline(m[1])}</blockquote>`) }
    else { close(); out.push(`<p>${inline(l)}</p>`) }
  }
  close(); return out.join('\n')
}
const page = (title, md, updated) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
<style>:root{color-scheme:light dark}body{font:17px/1.7 Georgia,'Times New Roman',serif;max-width:720px;margin:0 auto;padding:40px 20px 80px;background:#fff;color:#1a1a1f}h1,h2,h3{font-family:system-ui,sans-serif;line-height:1.25}h1{font-size:2em;margin-top:0}code{background:#8882;padding:1px 5px;border-radius:4px}blockquote{margin:1em 0;padding:.2em 1em;border-left:3px solid #8886;color:#555}a{color:#4a56e8}footer{margin-top:60px;font:13px system-ui,sans-serif;color:#888;border-top:1px solid #8883;padding-top:14px}@media(prefers-color-scheme:dark){body{background:#101014;color:#e8e8ee}blockquote{color:#aaa}}</style></head>
<body><h1>${esc(title)}</h1>${render(md)}<footer>Shared from ONYX · updated ${esc(updated)}</footer>
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script><script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js" onload="renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}]})"></script></body></html>`

// ---- ONYX's own AI service: Cloudflare Workers AI behind an OpenAI-style endpoint
const AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
async function chat(env, req) {
  if (!env.AI) return json({ error: { message: 'Workers AI is not attached to this Worker. Redeploy the latest relay (it adds the AI binding).' } }, 500)
  const b = await req.json().catch(() => null); if (!b?.messages) return json({ error: { message: 'bad request' } }, 400)
  const messages = b.messages.map(m => ({ role: m.role, content: Array.isArray(m.content) ? m.content.filter(x => x.type === 'text').map(x => x.text).join('\n') : String(m.content ?? '') }))
  try {
    const r = await env.AI.run(AI_MODEL, { messages, max_tokens: Math.min(b.max_tokens || 2048, 4096) })
    const text = typeof r.response === 'string' ? r.response : JSON.stringify(r.response ?? '')
    return json({ id: 'onyx', object: 'chat.completion', model: AI_MODEL, choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }], usage: { prompt_tokens: r.usage?.prompt_tokens || 0, completion_tokens: r.usage?.completion_tokens || 0 } })
  } catch (e) { const m = String(e.message || e); return json({ error: { message: m } }, /limit|quota|neurons/i.test(m) ? 429 : 502) }
}

// ---- keeps you signed in to Google: the Worker holds the refresh token and hands ONYX fresh 1-hour tokens
async function gauth(env, parts, req) {
  const enabled = !!env.GOOGLE_CLIENT_SECRET
  if (parts[2] === 'status') return json({ enabled, have: enabled && !!(await boxCall(env, '/gget', {})).v })
  if (!enabled) return json({ error: 'Add GOOGLE_CLIENT_SECRET to the Worker secrets.' }, 501)
  const b = await req.json().catch(() => ({})), cid = String(b.client_id || '')
  const form = parts[2] === 'code'
    ? { code: String(b.code || ''), redirect_uri: 'postmessage', grant_type: 'authorization_code' }
    : { refresh_token: (await boxCall(env, '/gget', {})).v || '', grant_type: 'refresh_token' }
  if (parts[2] === 'refresh' && !form.refresh_token) return json({ error: 'not signed in' }, 401)
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...form, client_id: cid, client_secret: env.GOOGLE_CLIENT_SECRET }) })
  const j = await r.json()
  if (!r.ok) return json({ error: j.error_description || j.error || 'Google refused' }, r.status === 400 ? 401 : 502)
  if (j.refresh_token) await boxCall(env, '/gput', { v: j.refresh_token })
  return json({ access_token: j.access_token, expires_in: j.expires_in })
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
    const url = new URL(req.url), parts = url.pathname.split('/').filter(Boolean)
    if (!parts.length) return new Response('ONYX relay is running. Your MCP URL is https://' + url.host + '/mcp/<your ONYX_SECRET>', { headers: { 'content-type': 'text/plain' } })
    if (parts[0] === 's' && parts[1] && req.method === 'GET') {
      if (!env.INBOX) return new Response('Not available', { status: 500 })
      const { item } = await boxCall(env, '/sget', { id: parts[1].replace(/[^a-z0-9]/gi, '') })
      if (!item) return new Response('This page is no longer shared.', { status: 404, headers: { 'content-type': 'text/plain' } })
      return new Response(page(item.title, item.markdown, new Date(item.updated).toISOString().slice(0, 10)), { headers: { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-cache' } })
    }
    if (parts[0] === 'collab' && parts[1] && req.method === 'POST') {
      if (!env.INBOX) return json({ error: 'Storage is not attached to this Worker.' }, 500)
      const rnd = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('')
      const b = await req.json().catch(() => null); if (!b) return json({ error: 'bad json' }, 400)
      if (parts[1] === 'new') {
        if (!env.ONYX_SECRET || parts[2] !== env.ONYX_SECRET) return json({ error: 'not found' }, 404)
        const doc = rnd(14), token = rnd(20)
        await boxCall(env, '/cnew', { doc, token, title: String(b.title || 'Note').slice(0, 200), blocks: (b.blocks || []).filter(x => x && typeof x.id === 'string' && JSON.stringify(x).length < 100000).slice(0, 1000) })
        return json({ doc, token })
      }
      const r = await boxCall(env, '/csync', { ...b, doc: parts[1].replace(/[^a-z0-9]/gi, ''), client: String(b.client || '').slice(0, 20) })
      return json(r, r.error ? 403 : 200)
    }
    if (!env.ONYX_SECRET || env.ONYX_SECRET.length < 12) return json({ error: 'Set ONYX_SECRET (12+ characters) in the Worker variables.' }, 500)
    if (parts[1] !== env.ONYX_SECRET) return json({ error: 'Not found' }, 404)
    if (parts[0] === 'gauth') return gauth(env, parts, req)
    if (parts[0] === 'ai' && parts[2] === 'chat') return chat(env, req)
    if (parts[0] === 'share') {
      if (!env.INBOX) return json({ error: 'Storage is not attached to this Worker.' }, 500)
      const b = await req.json().catch(() => null); if (!b) return json({ error: 'bad json' }, 400)
      if (b.remove) { await boxCall(env, '/sdel', { id: String(b.id) }); return json({ ok: true }) }
      const md = String(b.markdown || ''); if (md.length > 400000) return json({ error: 'Note is too large to share.' }, 413)
      const id = /^[a-z0-9]{10,24}$/.test(b.id || '') ? b.id : Array.from(crypto.getRandomValues(new Uint8Array(14)), x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('')
      await boxCall(env, '/sput', { id, item: { title: String(b.title || 'Note').slice(0, 200), markdown: md, updated: Date.now() } })
      return json({ id, url: new URL(req.url).origin + '/s/' + id })
    }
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
