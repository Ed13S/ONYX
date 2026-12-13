// ONYX desktop shell: serves the built web app from http://localhost:47321 so Google sign-in
// (which needs an authorised web origin) works, and opens Google's popups in a real window.
const { app, BrowserWindow, shell, Menu } = require('electron')
const http = require('http'), fs = require('fs'), path = require('path')
const PORT = 47321, ROOT = path.join(__dirname, 'dist')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json', '.ttf': 'font/ttf' }

function serve() {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'
      const f = path.normalize(path.join(ROOT, p))
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('Not found') }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res)
    })
    srv.on('error', () => resolve(false)); srv.listen(PORT, '127.0.0.1', () => resolve(true))
  })
}

async function createWindow() {
  const ok = await serve()
  const win = new BrowserWindow({ width: 1360, height: 860, minWidth: 700, minHeight: 500, backgroundColor: '#161617', titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default', webPreferences: { contextIsolation: true, sandbox: true } })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/accounts\.google\.com\//.test(url)) return { action: 'allow', overrideBrowserWindowOptions: { width: 500, height: 680, autoHideMenuBar: true } }
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  // keep the header clear of the macOS red/yellow/green buttons, and let the empty header drag the window
  if (process.platform === 'darwin') win.webContents.on('did-finish-load', () => win.webContents.insertCSS('header{padding-left:84px !important;-webkit-app-region:drag}header button,header input,header select,header a{-webkit-app-region:no-drag}'))
  mainWin = win; win.webContents.on('did-finish-load', () => setTimeout(() => pendingFiles.splice(0).forEach(sendFile), 1200))
  win.loadURL(ok ? `http://localhost:${PORT}/` : 'https://ed13s.github.io/ONYX/')
}

// double-clicking a .onyx file opens it in ONYX (Mac: open-file; Windows: file path in argv)
let mainWin = null; const pendingFiles = []
const sendFile = fp => { try { const text = require('fs').readFileSync(fp, 'utf8'); if (mainWin && !mainWin.webContents.isLoading()) mainWin.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('onyx-open-file',{detail:${JSON.stringify({ name: require('path').basename(fp), text })}}))`); else pendingFiles.push(fp) } catch { /* unreadable */ } }
app.on('open-file', (e, fp) => { e.preventDefault(); sendFile(fp) })
process.argv.slice(1).filter(a => /\.onyx$/i.test(a)).forEach(a => pendingFiles.push(a))
app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []), { role: 'fileMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
  ]))
  createWindow(); app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
