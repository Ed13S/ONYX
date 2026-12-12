// Builds one cross-platform Node command that downloads the ONYX connector and registers it with an AI app.
export type McpApp = 'claude' | 'gemini' | 'cursor'
export const MCP_APPS: { id: McpApp; label: string; note: string }[] = [
  { id: 'gemini', label: 'Gemini CLI (free)', note: 'Install once with  npm install -g @google/gemini-cli , run  gemini  and sign in with Google (free). Afterwards type /mcp inside it to see ONYX, or use the /onyx shortcut.' },
  { id: 'claude', label: 'Claude Desktop', note: 'Fully quit Claude Desktop (Cmd+Q) and reopen it.' },
  { id: 'cursor', label: 'Cursor', note: 'Restart Cursor, then check Settings → MCP.' },
]
const CFG: Record<McpApp, string> = {
  claude: 'process.platform=="darwin"?path.join(h,"Library","Application Support","Claude","claude_desktop_config.json"):path.join(process.env.APPDATA||path.join(h,".config"),"Claude","claude_desktop_config.json")',
  gemini: 'path.join(h,".gemini","settings.json")',
  cursor: 'path.join(h,".cursor","mcp.json")',
}
const GEMINI_CMD = 'description = "Write study notes into ONYX"\\nprompt = """Use the ONYX tools to write thorough study notes about: {{args}}\\nFor a topic use onyx_create_topic with an overview and several pages; for a single note use onyx_create_note. Each page: ## Overview, ## Key ideas, ## Key formulas (as $latex$), ## Worked example, ## Common mistakes, ## Quick check with answers."""\\n'

export function setupCommand(app: McpApp, siteUrl: string): string {
  const extra = app === 'gemini' ? 'const cd=path.join(h,".gemini","commands");fs.mkdirSync(cd,{recursive:true});fs.writeFileSync(path.join(cd,"onyx.toml"),`' + GEMINI_CMD + '`);' : ''
  return `node -e 'const fs=require("fs"),os=require("os"),path=require("path"),h=os.homedir(),d=path.join(h,"ONYX");fs.mkdirSync(path.join(d,"ai-drafts"),{recursive:true});fetch("${siteUrl}onyx-mcp.mjs").then(r=>{if(!r.ok)throw new Error("download failed "+r.status);return r.text()}).then(t=>{fs.writeFileSync(path.join(d,"onyx-mcp.mjs"),t);const p=${CFG[app]};let c={};try{c=JSON.parse(fs.readFileSync(p,"utf8"))}catch{}c.mcpServers={...c.mcpServers,onyx:{command:process.execPath,args:[path.join(d,"onyx-mcp.mjs")],env:{ONYX_INBOX:path.join(d,"ai-drafts")}}};fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(c,null,2));${extra}console.log("Done. Config:",p)}).catch(e=>console.log("Failed:",e.message))'`
}
