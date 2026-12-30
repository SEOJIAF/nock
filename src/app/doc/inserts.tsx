/** Everything that can be put into a page, in one list: the slash menu, the dock and the block menu use it. */
import type { Editor, Range } from '@tiptap/core'
import { Calendar, ChartColumn, CircleHelp, Code, Columns2, Columns3, FilePlus2, Globe, Heading1, Heading2, Heading3, ImagePlus, Info, Lightbulb, List, ListChecks, ListOrdered, ListTree, MessageSquarePlus, Minus, PanelLeft, Paperclip, Quote, Signpost, Table, TriangleAlert, Type, Workflow } from 'lucide-react'
import type { ReactNode } from 'react'
import { api } from '../lib/api'
import { openDoc } from '../lib/shelf'
import { sorry } from '../lib/ui'
import { ArrowSign } from '../components/kit'
import { newCharts } from '../blocks/chart'
import type { Live } from './live'
import { pickFiles } from './uploads'

export interface Insert { name: string; hint?: string; find?: string; icon: ReactNode; keys?: string; group: 'Text' | 'Show' | 'Say' | 'Arrange'; run: (editor: Editor, live: Live) => void }

const p = (text = '') => ({ type: 'paragraph', ...(text && { content: [{ type: 'text', text }] }) })
const callout = (kind: string) => (e: Editor) => { e.chain().focus().insertContent({ type: 'callout', attrs: { kind }, content: [p()] }).run(); into(e, 'callout') }
/** Puts the caret inside the block that was just added. */
function into(e: Editor, type: string) {
  const { doc, selection } = e.state
  let at = -1
  doc.nodesBetween(Math.max(0, selection.from - 40), Math.min(doc.content.size, selection.to + 4), (n, pos) => { if (n.type.name === type) at = pos })
  if (at >= 0) e.commands.focus(at + 2)
}
export const FIRST_CHART = 'Month, Users\nJan, 120\nFeb, 180\nMar, 260\nApr, 410'
const cols = (n: number) => (e: Editor) => { e.chain().focus().insertContent({ type: 'columns', content: Array.from({ length: n }, () => ({ type: 'column', content: [p()] })) }).run(); into(e, 'columns'); e.commands.focus(e.state.selection.from + 1) }

export const INSERTS: Insert[] = [
  { name: 'Text', find: 'paragraph plain', icon: <Type />, group: 'Text', keys: 'Ctrl+Alt+0', run: (e) => e.chain().focus().setParagraph().run() },
  { name: 'Heading', find: 'h1 title big', icon: <Heading1 />, group: 'Text', keys: '#', run: (e) => e.chain().focus().setHeading({ level: 1 }).run() },
  { name: 'Smaller heading', find: 'h2 subtitle', icon: <Heading2 />, group: 'Text', keys: '##', run: (e) => e.chain().focus().setHeading({ level: 2 }).run() },
  { name: 'Smallest heading', find: 'h3', icon: <Heading3 />, group: 'Text', keys: '###', run: (e) => e.chain().focus().setHeading({ level: 3 }).run() },
  { name: 'List', find: 'bullet unordered', icon: <List />, group: 'Text', keys: '-', run: (e) => e.chain().focus().toggleBulletList().run() },
  { name: 'Numbered list', find: 'ordered steps', icon: <ListOrdered />, group: 'Text', keys: '1.', run: (e) => e.chain().focus().toggleOrderedList().run() },
  { name: 'To-dos', find: 'task checkbox checklist', icon: <ListChecks />, group: 'Text', keys: '[]', run: (e) => e.chain().focus().toggleTaskList().run() },
  { name: 'Quote', find: 'blockquote citation', icon: <Quote />, group: 'Text', keys: '>', run: (e) => e.chain().focus().toggleBlockquote().run() },
  { name: 'Code', find: 'snippet pre', icon: <Code />, group: 'Text', keys: '```', run: (e) => e.chain().focus().setCodeBlock().run() },
  { name: 'Arrow', hint: 'Join words to a picture', find: 'point line pointer connect', icon: <ArrowSign />, group: 'Show', keys: 'Ctrl+Alt+A', run: (_, l) => l.aim.set({ start: null }) },
  { name: 'Picture', hint: 'Or paste one, or drop it in', find: 'image photo screenshot upload video film', icon: <ImagePlus />, group: 'Show', run: (e) => pickFiles(e, 'image/*,video/*') },
  { name: 'Chart', hint: 'Bars, lines, a ring', find: 'graph bar line pie donut data numbers', icon: <ChartColumn />, group: 'Show', run: (e) => { newCharts.add(FIRST_CHART); e.chain().focus().insertContent({ type: 'chart', attrs: { kind: 'bar', data: FIRST_CHART } }).run() } },
  { name: 'Diagram', hint: 'Boxes and lines, from text', find: 'mermaid flow flowchart graph sequence', icon: <Workflow />, group: 'Show', run: (e) => { e.chain().focus().insertContent({ type: 'diagram', attrs: { code: 'flowchart LR\n  idea[Idea] --> try[Try it]\n  try --> ship[Ship it]\n  try -- didn\'t work --> idea' } }).run() } },
  { name: 'Table', find: 'grid rows columns spreadsheet', icon: <Table />, group: 'Show', run: (e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { name: 'Link to a site', hint: 'Figma, YouTube, Loom, any page', find: 'embed iframe video website url', icon: <Globe />, group: 'Show', run: (e) => e.chain().focus().insertContent({ type: 'embed', attrs: { src: '' } }).run() },
  { name: 'File', find: 'attachment pdf upload document', icon: <Paperclip />, group: 'Show', run: (e) => pickFiles(e, '') },
  { name: 'Open question', hint: 'Gathered for everyone until answered', find: 'callout ask unknown', icon: <CircleHelp />, group: 'Say', run: callout('question') },
  { name: 'Decision', hint: 'What was settled', find: 'callout agreed', icon: <Signpost />, group: 'Say', run: callout('decision') },
  { name: 'Note', find: 'callout info', icon: <Info />, group: 'Say', run: callout('note') },
  { name: 'Tip', find: 'callout idea', icon: <Lightbulb />, group: 'Say', run: callout('tip') },
  { name: 'Watch out', find: 'callout warning danger', icon: <TriangleAlert />, group: 'Say', run: callout('warning') },
  { name: 'Comment', hint: 'For the team, or for an agent', find: 'note agent margin', icon: <MessageSquarePlus />, group: 'Say', run: (_, l) => { l.draft.set({ id: '', quote: '' }); l.notesOpen.set(true) } },
  { name: 'Picture beside text', find: 'columns side image layout', icon: <PanelLeft />, group: 'Arrange', run: (e) => pickFiles(e, 'image/*', { align: 'right', w: 45 }) },
  { name: 'Two columns', find: 'layout side', icon: <Columns2 />, group: 'Arrange', run: cols(2) },
  { name: 'Three columns', find: 'layout side', icon: <Columns3 />, group: 'Arrange', run: cols(3) },
  { name: 'Folding section', find: 'toggle details collapse hide accordion', icon: <ListTree />, group: 'Arrange', run: (e) => e.chain().focus().setDetails().run() },
  { name: 'Line', find: 'divider rule separator hr', icon: <Minus />, group: 'Arrange', keys: '---', run: (e) => e.chain().focus().setHorizontalRule().run() },
  { name: 'Today’s date', find: 'time now', icon: <Calendar />, group: 'Arrange', run: (e) => e.chain().focus().insertContent(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })).run() },
  { name: 'Page inside this one', find: 'subpage child new document', icon: <FilePlus2 />, group: 'Arrange', run: (e, l) => { api.create({ parent: l.id }).then(({ id }) => { e.chain().focus().insertContent([{ type: 'page', attrs: { id, label: '' } }, { type: 'text', text: ' ' }]).run(); setTimeout(() => openDoc(id), 250) }, sorry) } },
]
export const matching = (q: string) => {
  const words = q.toLowerCase().trim()
  if (!words) return INSERTS
  const score = (i: Insert) => { const n = i.name.toLowerCase(); return n.startsWith(words) ? 0 : n.split(' ').some((w) => w.startsWith(words)) ? 1 : (i.find ?? '').split(' ').some((w) => w.startsWith(words)) ? 2 : n.includes(words) ? 3 : 9 }
  return INSERTS.map((i) => [score(i), i] as const).filter(([s]) => s < 9).sort((a, b) => a[0] - b[0]).map(([, i]) => i)
}
export type { Range }
