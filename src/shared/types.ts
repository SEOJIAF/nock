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

// ——— tasks ———

export type TaskStatus = 'backlog' | 'todo' | 'in_progress' | 'done' | 'canceled'
/** The board's columns, left to right. */
export const TASK_STATUSES: TaskStatus[] = ['backlog', 'todo', 'in_progress', 'done', 'canceled']
export const TASK_STATUS_LABEL: Record<TaskStatus, string> = { backlog: 'Backlog', todo: 'Todo', in_progress: 'In progress', done: 'Done', canceled: 'Canceled' }
/** Finished one way or the other: it has a `doneAt`. */
export const isClosed = (s: TaskStatus) => s === 'done' || s === 'canceled'

export type Priority = 'none' | 'low' | 'medium' | 'high' | 'urgent'
/** Most pressing first. */
export const PRIORITIES: Priority[] = ['urgent', 'high', 'medium', 'low', 'none']
export const PRIORITY_LABEL: Record<Priority, string> = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low', none: 'No priority' }

/** One task on the board. People are their account ids; `doc` and `parent` are ids too. */
export interface Task {
  id: string
  /** Counts up per company and is never used twice. `ref` is the same as "T-42". */
  n: number
  ref: string
  title: string
  description: string
  status: TaskStatus
  priority: Priority
  assignees: string[]
  /** Meant for an AI agent to pick up, like a note's `agent`. */
  agent: boolean
  labels: string[]
  /** A day, "2027-01-31". */
  due: string | null
  doc: string | null
  parent: string | null
  /** Order within its column: lower is higher up. */
  pos: number
  createdBy: string
  createdAt: number
  updatedBy: string
  updatedAt: number
  doneAt: number | null
  trashedAt: number | null
}

/** What can be set when making or changing a task. Everything is optional except a new task's title. */
export interface TaskAsk {
  title?: string
  description?: string
  status?: TaskStatus
  priority?: Priority
  assignees?: string[]
  agent?: boolean
  labels?: string[]
  due?: string | null
  doc?: string | null
  parent?: string | null
  trashed?: boolean
}

/** Someone in the company, for picking who does a task. */
export interface Member { id: string; name: string }
