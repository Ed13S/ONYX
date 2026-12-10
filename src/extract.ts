export interface Attachment { id: string; name: string; mime: string; size: number; kind: 'text' | 'image' | 'unsupported'; text?: string; data?: string }

const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|xml|yaml|yml|html|css|js|ts|tsx|jsx|py|java|c|cpp|h|cs|php|sql|sh|bat|log|tex|rtf|ini|toml)$/i
const MAX = 60000

const b64 = (buf: ArrayBuffer) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }

export async function extract(file: File): Promise<Attachment> {
  const base = { id: Math.random().toString(36).slice(2), name: file.name, mime: file.type, size: file.size }
  try {
    if (file.type.startsWith('image/') && /png|jpe?g|webp|gif/.test(file.type)) return { ...base, kind: 'image', data: b64(await file.arrayBuffer()) }
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      const pdfjs = await import('pdfjs-dist')
      pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
      let out = ''
      for (let i = 1; i <= Math.min(doc.numPages, 80) && out.length < MAX; i++) {
        const tc = await (await doc.getPage(i)).getTextContent()
        let y: number | null = null, line = ''
        for (const it of tc.items as { str: string; transform: number[] }[]) {
          if (y !== null && Math.abs(it.transform[5] - y) > 2) { out += line.trim() + '\n'; line = '' }
          line += it.str + ' '; y = it.transform[5]
        }
        out += line.trim() + `\n\n[page ${i}]\n\n`
      }
      return { ...base, kind: 'text', text: out.slice(0, MAX) }
    }
    if (/\.docx$/i.test(file.name)) {
      const mammoth = await import('mammoth')
      const r = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
      return { ...base, kind: 'text', text: r.value.slice(0, MAX) }
    }
    if (file.type.startsWith('text/') || TEXT_EXT.test(file.name) || file.type === 'application/json') return { ...base, kind: 'text', text: (await file.text()).slice(0, MAX) }
  } catch { /* fall through */ }
  return { ...base, kind: 'unsupported' }
}

export const attachmentPrompt = (atts: Attachment[]) =>
  atts.filter(a => a.kind === 'text').map(a => `\n\n--- Attached file: ${a.name} ---\n${a.text}\n--- end of ${a.name} ---`).join('')
