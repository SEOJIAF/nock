/** The document as plain data. Everything here runs in the browser, in the Worker and in tests. */

export interface Mark { type: string; attrs?: Record<string, any> }
export interface Json {
  type: string
  attrs?: Record<string, any>
  content?: Json[]
  marks?: Mark[]
  text?: string
}

/**
 * One end of an arrow: a stretch of text (its anchor mark's id), or a block, with the spot in it.
 * `at` is "62,18" (percent from left and top), "10,20,30,15" (a box: left, top, width, height),
 * or a name the block knows: a chart's "Mar" or "Mar/Web", a diagram's node, a table's "B3".
 */
export type End = { text: string } | { block: string; at?: string }

export type ArrowShape = 'line' | 'curve' | 'straight'
export type ArrowHeads = 'end' | 'both' | 'none'
export interface Arrow {
  id: string
  from: End
  to: End
  label?: string
  color?: string
  shape?: ArrowShape
  heads?: ArrowHeads
  /** How far the middle is pulled aside, in pixels. Only for a curve. */
  bend?: number
}

export interface Reply { by: string; at: number; text: string }
export interface Note {
  id: string
  by: string
  at: number
  text: string
  /** The words it was left on, kept in case they change. */
  quote?: string
  /** Meant for an AI agent to act on, rather than for the team to talk about. */
  agent?: boolean
  done?: boolean
  replies?: Reply[]
}

export type Status = 'draft' | 'review' | 'agreed' | 'outdated'
export const STATUSES: Status[] = ['draft', 'review', 'agreed', 'outdated']
export const STATUS_LABEL: Record<Status, string> = { draft: 'Draft', review: 'In review', agreed: 'Agreed', outdated: 'Outdated' }

export interface Meta {
  title: string
  status?: Status
  font?: 'sans' | 'serif' | 'mono'
  wide?: boolean
}

export interface DocData {
  meta: Meta
  doc: Json
  arrows: Record<string, Arrow>
  notes: Record<string, Note>
}

/** What the sidebar and lists know about a document. */
export interface DocInfo {
  id: string
  title: string
  status: Status
  parent: string | null
  pos: number
  updatedAt: number
  updatedBy: string
  createdAt: number
  trashedAt: number | null
  questions: number
  todos: number
  notes: number
}

export interface Version { n: number; at: number; by: string; agent: boolean; why: string }

/** Blocks an arrow can point at. Each has an `id` attribute. */
export const TARGETS = ['image', 'chart', 'diagram', 'embed', 'table', 'codeBlock'] as const
export const isTarget = (type: string) => (TARGETS as readonly string[]).includes(type)

export const COLORS = ['red', 'orange', 'green', 'blue', 'violet', 'gray'] as const
export const HIGHLIGHTS = ['yellow', 'orange', 'green', 'blue', 'violet', 'red', 'gray'] as const
export const SIZES = ['sm', 'lg', 'xl', '2xl'] as const
export const FONTS = ['sans', 'serif', 'mono'] as const
export const CALLOUTS = ['note', 'tip', 'warning', 'decision', 'question'] as const
export const CHARTS = ['bar', 'line', 'area', 'donut', 'scatter'] as const
export type ChartKind = (typeof CHARTS)[number]

export const DEFAULT_ARROW = 'red'
