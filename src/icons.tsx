import { sanitizeSvg } from './diagram'

// Line icons on a 24x24 grid. Stored on a node as "lib:name" or, for AI-drawn ones, "svg:<inner markup>".
export const ICON_LIB: Record<string, string> = {
  diode: '<path d="M2 12h6M16 12h6M8 6l8 6-8 6z"/><path d="M16 6v12"/>',
  led: '<path d="M2 15h5M15 15h7M7 9l8 6-8 6z"/><path d="M15 9v12M14 6l3-3M18 7l3-3"/>',
  resistor: '<path d="M2 12h3l2-5 3 10 3-10 3 10 2-5h4"/>',
  capacitor: '<path d="M2 12h8M14 12h8M10 5v14M14 5v14"/>',
  inductor: '<path d="M2 15h2c0-7 6-7 6 0c0-7 6-7 6 0h6"/>',
  transistor: '<circle cx="13" cy="12" r="8"/><path d="M2 12h7M9 7v10M9 10l6-4M9 14l6 4"/>',
  battery: '<path d="M2 12h7M15 12h7M9 5v14M15 8v8"/>',
  switch: '<path d="M2 16h6M16 16h6M8 16l7-8"/><circle cx="8" cy="16" r="1"/><circle cx="16" cy="16" r="1"/>',
  ground: '<path d="M12 3v9M5 12h14M8 16h8M10.5 20h3"/>',
  opamp: '<path d="M4 3v18l16-9z"/><path d="M7 9h3M7 15h3M8.5 13.5v3"/>',
  motor: '<circle cx="12" cy="12" r="9"/><path d="M8 16V8l4 5 4-5v8"/>',
  chip: '<rect x="6" y="6" width="12" height="12" rx="1"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  fuse: '<rect x="6" y="9" width="12" height="6" rx="1"/><path d="M2 12h4M18 12h4"/>',
  sensor: '<circle cx="12" cy="15" r="2"/><path d="M8 15a4 4 0 0 1 8 0M5 15a7 7 0 0 1 14 0M12 4v3"/>',
  wave: '<path d="M2 12c3-9 5-9 8 0s5 9 8 0 3-4 4-2"/>',
  square: '<path d="M2 16h5V8h5v8h5V8h5"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10c1 1 1 2 1 3h6c0-1 0-2 1-3a6 6 0 0 0-4-10z"/>',
  gear: '<circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  wrench: '<path d="M14 6a4 4 0 0 0 5 5l-9 9a2.5 2.5 0 0 1-4-4l9-9a4 4 0 0 0-1-1z"/>',
  book: '<path d="M4 4h7a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-7a2 2 0 0 0-2 2M20 4v14h-7"/>',
  atom: '<circle cx="12" cy="12" r="1.5"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/>',
  magnet: '<path d="M5 3v8a7 7 0 0 0 14 0V3h-4v8a3 3 0 0 1-6 0V3z"/>',
  flask: '<path d="M9 3h6M10 3v6l-6 11h16l-6-11V3"/>',
  sigma: '<path d="M18 4H6l7 8-7 8h12"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 5l-4 14"/>',
  wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0"/><circle cx="12" cy="20" r="1"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-1 9z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.2 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
  question: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17v.5"/>',
  warning: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  flow: '<rect x="3" y="3" width="7" height="5" rx="1"/><rect x="14" y="16" width="7" height="5" rx="1"/><path d="M6.5 8v4h11v4"/>',
}
export const ICON_NAMES = Object.keys(ICON_LIB)

const inner = (svg: string) => (svg.match(/<svg[^>]*>([\s\S]*)<\/svg>/i)?.[1] || '').trim()

/** Markup to draw inside a 24x24 box, or null for an emoji / no icon. */
export function iconMarkup(icon?: string): string | null {
  if (!icon) return null
  if (icon.startsWith('lib:')) return ICON_LIB[icon.slice(4)] ?? null
  if (icon.startsWith('svg:')) return icon.slice(4)
  return null
}
export const isGlyph = (icon?: string) => !!icon && !icon.startsWith('lib:') && !icon.startsWith('svg:')
export const libIcon = (name?: string) => (name && ICON_LIB[name] ? 'lib:' + name : undefined)

/** Turn an AI-drawn <svg> into a safe, compact "svg:" icon value. */
export function customIcon(svg: string): string | null {
  const body = inner(sanitizeSvg(svg)).replace(/\s(fill|stroke|stroke-width|style)="[^"]*"/g, (m, k) => (k === 'fill' && /="none"/.test(m) ? m : ''))
  return body && body.length < 2500 ? 'svg:' + body : null
}

export function Ico({ name, size = 20 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ICON_LIB[name] }} />
}
