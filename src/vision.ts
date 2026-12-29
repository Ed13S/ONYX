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
export const TIDY = ' Then tidy it into clear study notes: keep every fact and equation, fix grammar, add short headings where the structure is obvious, but do not add information that is not on the page.'

export async function readImages(ask: (system: string, msgs: Msg[]) => Promise<{ text: string }>, images: Img[], mode: ReadMode, tidy = false): Promise<string> {
  const r = await ask(READ_PROMPT[mode] + (tidy ? TIDY : ''), [{ role: 'user', content: images.length > 1 ? `These are ${images.length} pages in order. Transcribe them as one continuous piece.` : 'Transcribe this.', images }])
  const t = r.text.trim().replace(/^```(?:markdown|md)?\n?/i, '').replace(/\n?```$/, '').trim()
  if (!t) throw new Error('The AI did not return any text. Try a clearer photo or another AI provider.')
  return t
}
