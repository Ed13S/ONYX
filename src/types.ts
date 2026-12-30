export type BlockType = 'p' | 'h1' | 'h2' | 'h3' | 'bullet' | 'todo' | 'callout' | 'equation' | 'toggle' | 'link' | 'file' | 'map' | 'sim' | 'ink' | 'wire'

export interface FileMeta { id: string; name: string; mime: string; size: number }

export interface Block {
  data?: Record<string, unknown>   // saved state of a mini-tool (sim block)
  id: string
  type: BlockType
  text: string            // paragraph text, toggle title, link label
  latex?: string          // equation
  body?: string           // toggle content
  open?: boolean          // toggle state
  done?: boolean          // todo state
  ref?: string            // linked note id
  file?: FileMeta
}

export interface Card { id: string; front: string; back: string; box: number; due: number }

export interface Note {
  id: string
  title: string
  parentId: string | null
  blocks: Block[]
  tags: string[]
  createdAt: number
  updatedAt: number
  cards: Card[]
  mapId?: string
  aiDraft?: boolean
  icon?: string          // 'lib:name' or an emoji
  color?: string
  order?: number         // position among its siblings
  folder?: boolean       // a folder: just a container for other notes
  collab?: { base: string; doc: string; token: string; rev: number; titleRev?: number }  // live shared editing
  shareId?: string       // id of its public read-only page on the relay
}

export interface MapNode { id: string; label: string; icon?: string; x: number; y: number; noteId?: string; mapId?: string; color?: string }
export interface MapEdge { id: string; from: string; to: string; bx: number; by: number; label?: string }
export interface MindMap { id: string; title: string; nodes: MapNode[]; edges: MapEdge[]; updatedAt: number; noteId?: string; directed?: boolean; parentMapId?: string }

export type ProviderKind = 'openrouter' | 'openai' | 'gemini' | 'anthropic' | 'custom'
export interface Provider { id: string; kind: ProviderKind; name: string; apiKey: string; baseUrl: string; model: string; enabled: boolean }
export interface Usage { input: number; output: number; requests: number; cost: number }

export interface Settings {
  relayUrl?: string
  agent?: 'off' | 'ask' | 'auto'   // the tutor can act on your notes: off, ask first, or do safe changes itself (always undoable)
  providers: Provider[]
  chain: string[]
  autoSelect: boolean
  freeOnly: boolean
  syncMode: 'local' | 'drive'
  syncInterval: number           // seconds, 0 = manual
  conflict: 'latest' | 'diff'
  googleClientId: string
  driveFolder: string
  usagePeriod: Usage
  usageLifetime: Usage
  usageWarn: number              // request threshold, 0 = off
  theme?: 'dark' | 'light' | 'auto'
  automations?: Automation[]
  notifyPrefs?: NotifyPrefs
  autoCorrect: boolean
  autoApply: boolean             // tutor acts on its own: builds maps, inserts diagrams, saves notes
  externalAI: boolean            // pull notes that outside AIs drop in Drive/ai-drafts
  inboxSeen: string[]
}

export interface Vault { notes: Note[]; maps: MindMap[]; savedAt: number; deleted?: Record<string, number> }

// ---- automations: recipes made only of actions ONYX already has
export type Sched = { kind: 'manual' } | { kind: 'once'; at: number } | { kind: 'daily'; time: string } | { kind: 'weekly'; day: number; time: string }
export type Act =
  | { do: 'quiz'; scope: 'week' | 'note' | 'all'; count: number }
  | { do: 'flashcards'; scope: 'week' | 'all'; count: number }
  | { do: 'summary'; days: number }
  | { do: 'note'; title: string; prompt: string }
  | { do: 'remind'; text: string }
export interface Automation { id: string; name: string; sched: Sched; acts: Act[]; notifyApp: boolean; notifyEmail: boolean; enabled: boolean; created: number; lastRun?: number }
export interface NotifyPrefs { email: boolean; address: string }
