/** The editor: the shared document parts with their looks, plus everything that helps while writing. */
import { readDoc } from '@shared/markdown/read'
import { parts } from '@shared/schema'
import { DEFAULT_ARROW, type Json } from '@shared/types'
import { Extension, markInputRule, type Editor } from '@tiptap/core'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { Collaboration } from '@tiptap/extension-collaboration'
import { CollaborationCaret } from '@tiptap/extension-collaboration-caret'
import { Dropcursor, Placeholder, TrailingNode } from '@tiptap/extensions'
import { Fragment, Slice, type Node } from '@tiptap/pm/model'
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { yUndoPluginKey } from '@tiptap/y-tiptap'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { common, createLowlight } from 'lowlight'
import { ChartView } from '../blocks/chart'
import { DiagramView } from '../blocks/diagram'
import { ImageView } from '../blocks/image'
import { CalloutView, CodeView, EmbedView, FileView, PageLinkView } from '../blocks/small'
import { bare, home } from '../lib/shelf'
import type { Live } from './live'
import { targetsOf } from './targets'
import { PageMention, Slash } from './typing'
import { Uploads } from './uploads'

const lowlight = createLowlight(common)
const view = (component: any, options: any = {}) => ({ addNodeView: () => ReactNodeViewRenderer(component, options) })

/** Written Markdown, by the look of it. */
const looksWritten = (t: string) => /^(#{1,3} |[-*] |\d+\. |> |```|\|.+\||:::|- \[[ x]\] |---$)/m.test(t) || /\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\)|^!\[/m.test(t)

const Keys = (live: Live) => Extension.create({
  name: 'keys',
  addInputRules() {
    return [markInputRule({ find: /(?:^|\s)(==(?!\s)([^=\n]+)(?<!\s)==)$/, type: this.editor.schema.marks.textStyle, getAttributes: { bg: 'yellow' } })]
  },
  addKeyboardShortcuts() {
    const e = this.editor
    return {
      'Mod-Alt-a': () => aimFrom(live, e),
      'Mod-Alt-m': () => noteFrom(live, e),
      'Mod-Shift-h': () => e.commands.toggleMark('textStyle', { bg: 'yellow' }),
      'Mod-Alt-c': () => takeStyle(e),
      'Mod-Alt-v': () => giveStyle(e),
      'Mod-\\': () => e.chain().unsetMark('textStyle').unsetBold().unsetItalic().unsetUnderline().unsetStrike().unsetCode().run(),
      'Mod-Shift-ArrowUp': () => shift(e, -1),
      'Mod-Shift-ArrowDown': () => shift(e, 1),
      Escape: () => { if (live.aim.get()) { live.aim.set(null); return true } return false },
    }
  },
})

let style: { type: string; attrs: any }[] | null = null
export const hasStyle = () => !!style
export function takeStyle(e: Editor) {
  const marks = e.state.selection.empty ? e.state.storedMarks ?? e.state.selection.$from.marks() : e.state.doc.resolve(e.state.selection.from + 1).marks()
  style = marks.filter((m) => !['anchor', 'note', 'link'].includes(m.type.name)).map((m) => ({ type: m.type.name, attrs: m.attrs }))
  return true
}
export function giveStyle(e: Editor) {
  if (!style) return false
  const { from, to, empty } = e.state.selection
  if (empty) return false
  const tr = e.state.tr
  for (const [name, type] of Object.entries(e.schema.marks)) if (!['anchor', 'note', 'link'].includes(name)) tr.removeMark(from, to, type)
  for (const m of style) tr.addMark(from, to, e.schema.marks[m.type].create(m.attrs))
  e.view.dispatch(tr)
  return true
}
/** Moves the block the caret is in past its neighbour. */
export function shift(e: Editor, dir: 1 | -1) {
  const { state } = e
  const { $from } = state.selection
  let d = state.selection instanceof NodeSelection ? $from.depth + 1 : $from.depth
  while (d > 1 && !['doc', 'column', 'bulletList', 'orderedList', 'taskList', 'callout', 'detailsContent'].includes($from.node(d - 1).type.name)) d--
  const pos = state.selection instanceof NodeSelection ? $from.pos : $from.before(d)
  const node = state.doc.nodeAt(pos)
  const $pos = state.doc.resolve(pos)
  const other = dir < 0 ? $pos.nodeBefore : state.doc.resolve(pos + (node?.nodeSize ?? 0)).nodeAfter
  if (!node || !other) return false
  const to = dir < 0 ? pos - other.nodeSize : pos + other.nodeSize
  const tr = state.tr.delete(pos, pos + node.nodeSize).insert(to, node)
  const inside = state.selection.from - pos
  tr.setSelection(state.selection instanceof NodeSelection ? NodeSelection.create(tr.doc, to) : TextSelection.near(tr.doc.resolve(to + inside)))
  e.view.dispatch(tr.scrollIntoView())
  return true
}
export function aimFrom(live: Live, e: Editor) {
  const { from, to, empty, $from, $to } = e.state.selection
  const sel = e.state.selection
  if (sel instanceof NodeSelection) live.aim.set({ start: null })
  else live.aim.set({ start: empty || !$from.sameParent($to) ? null : { kind: 'words', from, to } })
  return true
}
export function noteFrom(live: Live, e: Editor) {
  const { from, to, empty } = e.state.selection
  live.notesOpen.set(true)
  if (empty || e.state.selection instanceof NodeSelection) { live.draft.set({ id: '', quote: '' }); return true }
  const id = Math.random().toString(36).slice(2, 7)
  e.view.dispatch(e.state.tr.addMark(from, to, e.schema.marks.note.create({ id })))
  live.draft.set({ id, quote: e.state.doc.textBetween(from, to, ' ') })
  return true
}

/** Copied words must not carry someone else's arrow along, but cut ones bring theirs with them. */
const Tidy = (live: Live) => Extension.create({
  name: 'tidy',
  addProseMirrorPlugins() {
    const { editor } = this
    return [new Plugin({
      key: new PluginKey('tidy'),
      props: {
        transformPasted(slice) {
          const names = new Set<string>()
          editor.state.doc.descendants((n) => { n.marks.forEach((m) => { if (m.attrs.id && (m.type.name === 'anchor' || m.type.name === 'note')) names.add(m.attrs.id) }); if (n.attrs.id && n.type.name !== 'page') names.add(n.attrs.id) })
          const clean = (f: Fragment): Fragment => {
            const out: Node[] = []
            f.forEach((n) => {
              const marks = n.marks.filter((m) => !(m.type.name === 'anchor' && (names.has(m.attrs.id) || ![...live.arrows.values()].some((a) => [a.from, a.to].some((e) => 'text' in e && e.text === m.attrs.id)))) && !(m.type.name === 'note' && (names.has(m.attrs.id) || !live.notes.has(m.attrs.id))))
              if (n.isText) { out.push(n.mark(marks)); return }
              const attrs = n.attrs.id && n.type.name !== 'page' && names.has(n.attrs.id) ? { ...n.attrs, id: null } : n.attrs
              out.push(n.type.create(attrs, clean(n.content), marks))
            })
            return Fragment.fromArray(out)
          }
          return new Slice(clean(slice.content), slice.openStart, slice.openEnd)
        },
        handlePaste(v, event) {
          const data = event.clipboardData
          const text = data?.getData('text/plain') ?? ''
          if (!text || v.state.selection.$from.parent.type.spec.code) return false
          const html = data?.getData('text/html') ?? ''
          // Code editors and terminals send Markdown wrapped in styled HTML. Real pages send real tags.
          if (html && (/data-pm-slice/.test(html) || /<(h[1-6]|ul|ol|table|strong|b|em|a|img|blockquote)[\s>]/i.test(html))) return false
          const url = /^https?:\/\/\S+$/.exec(text.trim())?.[0]
          if (url && v.state.selection.empty && !v.state.selection.$from.parent.content.size && /youtu\.?be|loom\.com|vimeo\.com|figma\.com|miro\.com\/app|docs\.google\.com|codepen\.io/.test(url)) return editor.commands.insertContent({ type: 'embed', attrs: { src: url } })
          if (!looksWritten(text)) return false
          return addWritten(live, editor, text)
        },
      },
    })]
  },
})

/** Puts Markdown in at the caret, arrows and all. */
export function addWritten(live: Live, editor: Editor, text: string, whole = false): boolean {
  try {
    const ids = targetsOf(editor).map((t) => t.node.attrs.id).filter(Boolean)
    const { content, arrows, meta } = readDoc(text, { origin: location.origin + home, ids })
    if (!content.length) return false
    const one = content.length === 1 && content[0].type === 'paragraph' ? (content[0].content ?? []) : null
    if (whole) editor.commands.insertContentAt({ from: 0, to: editor.state.doc.content.size }, content as any)
    else editor.chain().focus().insertContent((one ?? content) as any).run()
    live.change(() => { for (const a of arrows) live.arrows.set(a.id, a) })
    if (meta.title && !live.meta.get('title')) live.setMeta({ title: meta.title })
    return true
  } catch (e) { console.error(e); return false }
}

export function extensions(live: Live) {
  const list: Record<string, any> = {
    ...parts,
    CodeBox: CodeBlockLowlight.extend({ addAttributes() { return { ...(this as any).parent?.(), id: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute('data-id'), renderHTML: (a: any) => (a.id ? { 'data-id': a.id } : {}) } } }, ...view(CodeView) }).configure({ lowlight }),
    Callout: parts.Callout.extend(view(CalloutView)),
    Picture: parts.Picture.extend(view(ImageView)),
    Chart: parts.Chart.extend(view(ChartView)),
    Diagram: parts.Diagram.extend(view(DiagramView)),
    Embed: parts.Embed.extend(view(EmbedView)),
    Attachment: parts.Attachment.extend(view(FileView)),
    PageLink: parts.PageLink.extend(view(PageLinkView, { as: 'span' })),
  }
  return [
    ...Object.values(list),
    Collaboration.configure({ document: live.doc, field: 'default' }),
    ...(bare ? [] : [
      CollaborationCaret.configure({
        provider: live.provider,
        user: live.provider.awareness.getLocalState()?.user,
        render: (user: any) => {
          const el = document.createElement('span')
          el.className = 'caret-other fresh'
          el.style.setProperty('--who', /^#[\da-f]{6}$/i.test(user.color) ? user.color : '#555b62')
          el.appendChild(Object.assign(document.createElement('span'), { textContent: user.name }))
          setTimeout(() => el.classList.remove('fresh'), 1800)
          return el
        },
        selectionRender: (user: any) => ({ style: `background-color: ${/^#[\da-f]{6}$/i.test(user.color) ? user.color : '#555b62'}33` }),
      }),
      Uploads, Slash(live), PageMention(live), Keys(live), Tidy(live),
      Dropcursor.configure({ class: 'drop-line', width: 3, color: false }),
      Placeholder.configure({
        includeChildren: true, showOnlyCurrent: true,
        placeholder: ({ node, editor, pos }) => {
          if (node.type.name === 'heading') return ['Heading', 'Smaller heading', 'Smallest heading'][node.attrs.level - 1]
          if (node.type.name === 'detailsSummary') return 'What’s inside'
          if (node.type.name !== 'paragraph') return ''
          const up = editor.state.doc.resolve(pos).parent
          if (up.type.name === 'callout') return ({ question: 'What needs an answer?', decision: 'What was decided, and why?', warning: 'What could go wrong?', tip: 'What helps?' } as Record<string, string>)[up.attrs.kind] ?? 'Write here'
          if (up.type.name === 'tableCell' || up.type.name === 'tableHeader' || up.type.name === 'listItem' || up.type.name === 'taskItem') return ''
          return editor.isEmpty ? 'Write, or press / for pictures, charts and more' : 'Press / to add something'
        },
      }),
      TrailingNode.configure({ node: 'paragraph' }),
    ]),
  ]
}

/** Arrows and notes go back together with the words they belong to. */
export function shareUndo(live: Live, editor: Editor) {
  const undo = yUndoPluginKey.getState(editor.state)?.undoManager
  undo?.addToScope([live.arrows, live.notes, live.meta])
  undo?.clear()
}
export { DEFAULT_ARROW }
export type { Json }
