import type { Msg } from './ai'

export interface Img { mime: string; data: string }
export type ReadMode = 'handwriting' | 'page' | 'board'

/** Shrinks big phone photos so they upload quickly and fit AI limits. */
export async function shrink(file: Blob, max = 1800): Promise<Img> {
  const bmp = await createImageBitmap(file), k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height)
  return { mime: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] }
}

const BASE = 'Reply with Markdown only, no commentary. Use "# " for a main title, "## " and "### " for sections, "- " for bullets and "1. " for numbered steps. Write ALL maths as LaTeX between dollar signs ($V = IR$ inline, $$...$$ for a displayed equation). Never invent content: if a word or symbol cannot be read, write [?]. Keep the original language.'
export const READ_PROMPT: Record<ReadMode, string> = {
  handwriting: 'You are reading a photo or scan of HANDWRITTEN notes (possibly a student\'s exercise book). Transcribe exactly what is written, in order, fixing only obvious spelling slips. Keep the writer\'s structure: headings, underlined titles, bullets, numbered working, tables as Markdown tables. Convert handwritten equations to LaTeX. Describe any diagram in one line like "[Diagram: a series circuit with a 9 V battery and two resistors]". ' + BASE,
  page: 'You are reading a photo or scan of a PRINTED book or worksheet page. Transcribe the text faithfully, keeping headings, lists, tables and worked examples. Convert equations to LaTeX. Skip page numbers, headers and footers. Describe any figure in one line like "[Figure: ...]". ' + BASE,
  board: 'You are reading a photo of a WHITEBOARD or blackboard. Transcribe everything written, grouping it logically with headings. Convert equations to LaTeX. Describe diagrams in one line like "[Diagram: ...]". ' + BASE,
}
export type FigMode = 'crop' | 'redraw' | 'both' | 'none'
const FIG = ' For every diagram, graph, circuit, sketch or figure, put a marker on its own line where it belongs: @@FIGURE: img=<photo number starting at 1> box=<ymin>,<xmin>,<ymax>,<xmax> | <short caption>  (box coordinates are integers 0-1000 as a fraction of that photo, tight around the figure). Do not describe the figure in words as well.'
export const TIDY = ' Then tidy it into clear study notes: keep every fact and equation, fix grammar, add short headings where the structure is obvious, but do not add information that is not on the page.'

const loadImg = (i: Img) => new Promise<HTMLImageElement>((res, rej) => { const e = new Image(); e.onload = () => res(e); e.onerror = rej; e.src = `data:${i.mime};base64,${i.data}` })
async function crop(i: Img, b: number[]): Promise<string> {
  const im = await loadImg(i), pad = 12, [y0, x0, y1, x1] = b
  const sx = Math.max(0, x0 / 1000 * im.width - pad), sy = Math.max(0, y0 / 1000 * im.height - pad)
  const sw = Math.min(im.width - sx, (x1 - x0) / 1000 * im.width + pad * 2), sh = Math.min(im.height - sy, (y1 - y0) / 1000 * im.height + pad * 2)
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(sw)); c.height = Math.max(1, Math.round(sh))
  c.getContext('2d')!.drawImage(im, sx, sy, sw, sh, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85)
}
type Ask = (system: string, msgs: Msg[]) => Promise<{ text: string }>
async function figureBlock(ask: Ask, images: Img[], img: number, box: number[], cap: string, fm: FigMode): Promise<string> {
  const src = images[Math.min(Math.max(img, 1), images.length) - 1], url = await crop(src, box), out: string[] = []
  const d = await new Promise<[number, number]>(r => { const e = new Image(); e.onload = () => r([e.width, e.height]); e.src = url })
  const pic = '```onyx-svg\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + d[0] + ' ' + d[1] + '"><image href="' + url + '" width="' + d[0] + '" height="' + d[1] + '"/></svg>\n```'
  if (fm !== 'redraw') out.push(pic)
  if (fm !== 'crop') {
    try {
      const r = await ask('You redraw a figure from a photo as a clean educational SVG. Reply with ONLY the SVG. Rules: viewBox="0 0 800 500"; first element <rect width="100%" height="100%" fill="#ffffff"/>; dark text (#1d1d20), font-family sans-serif, font-size 16+; keep every label, value and arrow from the original; plain Unicode symbols, no LaTeX; no scripts or external images.',
        [{ role: 'user', content: 'Redraw this figure' + (cap ? ': ' + cap : '') + '.', images: [{ mime: 'image/jpeg', data: url.split(',')[1] }] }])
      const m = r.text.match(/<svg[\s\S]*?<\/svg>/i); if (m) out.push('```onyx-svg\n' + m[0] + '\n```')
    } catch { /* fall back to the crop */ }
    if (!out.length) out.push(pic)
  }
  return (cap ? '*' + cap + '*\n\n' : '') + out.join('\n\n')
}
export async function readImages(ask: Ask, images: Img[], mode: ReadMode, tidy = false, fm: FigMode = 'both'): Promise<string> {
  const r = await ask(READ_PROMPT[mode] + (fm === 'none' ? '' : FIG) + (tidy ? TIDY : ''), [{ role: 'user', content: images.length > 1 ? `These are ${images.length} pages in order. Transcribe them as one continuous piece.` : 'Transcribe this.', images }])
  let t = r.text.trim().replace(/^```(?:markdown|md)?\n?/i, '').replace(/\n?```$/, '').trim()
  if (!t) throw new Error('The AI did not return any text. Try a clearer photo or another AI provider.')
  const re = /^@@FIGURE:\s*img=(\d+)\s*box=([\d.,\s]+?)\s*(?:\|\s*(.*))?$/gm, found = [...t.matchAll(re)]
  for (const m of found) {
    let rep = ''
    try { const b = m[2].split(',').map(Number); if (b.length === 4 && b.every(n => isFinite(n)) && b[2] > b[0] && b[3] > b[1] && fm !== 'none') rep = await figureBlock(ask, images, +m[1], b, (m[3] || '').trim(), fm) } catch { /* drop marker */ }
    t = t.replace(m[0], rep)
  }
  return t.replace(/^@@FIGURE:.*$/gm, '')
}
