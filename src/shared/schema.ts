/**
 * What a document can hold. The Worker builds a schema from this list to read and change documents
 * without a browser; the editor takes the same list and adds how each thing looks and behaves.
 * Everything here needs a written form too: see markdown/.
 */
import { getSchema, Mark, mergeAttributes, Node, type Extensions } from '@tiptap/core'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import Code from '@tiptap/extension-code'
import CodeBlock from '@tiptap/extension-code-block'
import Heading from '@tiptap/extension-heading'
import Paragraph from '@tiptap/extension-paragraph'
import StarterKit from '@tiptap/starter-kit'

const data = (name: string, fallback: any = null, read: (v: string) => any = (v) => v) => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(`data-${name}`)
    return v === null ? fallback : read(v)
  },
  renderHTML: (attrs: Record<string, any>) => {
    const v = attrs[name]
    return v === null || v === undefined || v === fallback ? {} : { [`data-${name}`]: String(v) }
  },
})
const number = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : null)

const align = {
  align: {
    default: null,
    parseHTML: (el: HTMLElement) => (['center', 'right'].includes(el.style.textAlign) ? el.style.textAlign : null),
    renderHTML: (a: Record<string, any>) => (a.align ? { style: `text-align:${a.align}` } : {}),
  },
}

export const Para = Paragraph.extend({ addAttributes: () => ({ ...align }) })
export const Head = Heading.extend({
  addAttributes() { return { ...this.parent?.(), ...align } },
}).configure({ levels: [1, 2, 3] })

/** Text an arrow starts or ends at. The arrow itself lives beside the text, under the same id. */
export const Anchor = Mark.create({
  name: 'anchor',
  inclusive: false,
  excludes: '',
  priority: 40,
  addAttributes: () => ({ id: data('anchor-id') as any }),
  parseHTML: () => [{ tag: 'span[data-anchor]', getAttrs: (el) => ({ id: (el as HTMLElement).getAttribute('data-anchor') }) }],
  renderHTML: ({ mark }) => ['span', { 'data-anchor': mark.attrs.id }, 0],
})

/** Text a note was left on. */
export const NoteMark = Mark.create({
  name: 'note',
  inclusive: false,
  excludes: '',
  priority: 41,
  addAttributes: () => ({ id: { default: null } }),
  parseHTML: () => [{ tag: 'span[data-note]', getAttrs: (el) => ({ id: (el as HTMLElement).getAttribute('data-note') }) }],
  renderHTML: ({ mark }) => ['span', { 'data-note': mark.attrs.id }, 0],
})

const NAMED = /^[a-z0-9]+$/
/** Color, highlight, size and typeface in one mark. A color is a name from the palette or any hex. */
export const TextStyle = Mark.create({
  name: 'textStyle',
  priority: 101,
  addAttributes: () => ({ color: { default: null }, bg: { default: null }, size: { default: null }, font: { default: null } }),
  parseHTML: () => [{
    tag: 'span[data-style]',
    getAttrs: (el) => {
      const d = (el as HTMLElement).dataset
      return { color: d.color ?? null, bg: d.bg ?? null, size: d.size ?? null, font: d.font ?? null }
    },
  }, { tag: 'mark', getAttrs: () => ({ bg: 'yellow' }) }],
  renderHTML({ mark }) {
    const { color, bg, size, font } = mark.attrs
    const out: Record<string, string> = { 'data-style': '' }
    let style = ''
    if (color) { out['data-color'] = color; if (!NAMED.test(color)) style += `color:${color};` }
    if (bg) { out['data-bg'] = bg; if (!NAMED.test(bg)) style += `background-color:${bg};` }
    if (size) out['data-size'] = size
    if (font) out['data-font'] = font
    return ['span', { ...out, ...(style && { style }) }, 0]
  },
})

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes: () => ({ kind: data('kind', 'note') }),
  parseHTML: () => [{ tag: 'div[data-callout]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ 'data-callout': '' }, HTMLAttributes), 0],
})

export const Columns = Node.create({
  name: 'columns',
  group: 'block',
  content: 'column{2,4}',
  isolating: true,
  parseHTML: () => [{ tag: 'div[data-columns]' }],
  renderHTML: () => ['div', { 'data-columns': '' }, 0],
})
export const Column = Node.create({
  name: 'column',
  content: 'block+',
  isolating: true,
  addAttributes: () => ({
    width: {
      default: null,
      parseHTML: (el: HTMLElement) => number(el.getAttribute('data-width') ?? 'x'),
      renderHTML: (a: Record<string, any>) => (a.width ? { 'data-width': a.width, style: `flex-grow:${a.width}` } : {}),
    },
  }),
  parseHTML: () => [{ tag: 'div[data-column]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ 'data-column': '' }, HTMLAttributes), 0],
})

/** A picture, or a film when the file is one. `w` is percent of the page; `nw` and `nh` its real size. */
export const Picture = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    id: data('id'), src: data('src', ''), alt: data('alt', ''), caption: data('caption', ''),
    w: data('w', null, number), align: data('align'), frame: data('frame', false, (v) => v === 'true'),
    nw: data('nw', null, number), nh: data('nh', null, number),
  }),
  parseHTML: () => [
    { tag: 'figure[data-image]' },
    { tag: 'img[src]', getAttrs: (el) => ({ src: (el as HTMLElement).getAttribute('src'), alt: (el as HTMLElement).getAttribute('alt') ?? '' }) },
  ],
  renderHTML: ({ HTMLAttributes, node }) => ['figure', mergeAttributes({ 'data-image': '' }, HTMLAttributes), ['img', { src: node.attrs.src, alt: node.attrs.alt }]],
})

/** Rows as written, so the text form is the data. */
export const Chart = Node.create({
  name: 'chart',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    id: data('id'), kind: data('kind', 'bar'), title: data('title', ''), data: data('data', ''), unit: data('unit', ''),
    stacked: data('stacked', false, (v) => v === 'true'), sideways: data('sideways', false, (v) => v === 'true'),
  }),
  parseHTML: () => [{ tag: 'div[data-chart]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ 'data-chart': '' }, HTMLAttributes)],
})

export const Diagram = Node.create({
  name: 'diagram',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ id: data('id'), code: data('code', '') }),
  parseHTML: () => [{ tag: 'div[data-diagram]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ 'data-diagram': '' }, HTMLAttributes)],
})

export const Embed = Node.create({
  name: 'embed',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ id: data('id'), src: data('src', ''), h: data('h', null, number) }),
  parseHTML: () => [{ tag: 'div[data-embed]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes({ 'data-embed': '' }, HTMLAttributes)],
})

export const Attachment = Node.create({
  name: 'file',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ src: data('src', ''), name: data('name', ''), size: data('size', null, number) }),
  parseHTML: () => [{ tag: 'div[data-file]' }],
  renderHTML: ({ HTMLAttributes, node }) => ['div', mergeAttributes({ 'data-file': '' }, HTMLAttributes), ['a', { href: node.attrs.src }, node.attrs.name]],
})

/** Another document, shown by its current title. */
export const PageLink = Node.create({
  name: 'page',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ id: data('id'), label: data('label', '') }),
  parseHTML: () => [{ tag: 'a[data-page]' }],
  renderHTML: ({ HTMLAttributes, node }) => ['a', mergeAttributes({ 'data-page': '', href: `/d/${node.attrs.id}` }, HTMLAttributes), node.attrs.label || 'Untitled'],
  renderText: ({ node }) => node.attrs.label,
})

const cell = {
  bg: data('bg'),
  align: { default: null, parseHTML: (el: HTMLElement) => el.style.textAlign || null, renderHTML: (a: Record<string, any>) => (a.align ? { style: `text-align:${a.align}` } : {}) },
}
export const Grid = Table.extend({ addAttributes() { return { ...this.parent?.(), id: data('id') } } }).configure({ resizable: true, lastColumnResizable: false, cellMinWidth: 64 })
export const Cell = TableCell.extend({ content: 'paragraph+', addAttributes() { return { ...this.parent?.(), ...cell } } })
export const HeadCell = TableHeader.extend({ content: 'paragraph+', addAttributes() { return { ...this.parent?.(), ...cell } } })

export const CodeText = Code.extend({ excludes: '' })
export const CodeBox = CodeBlock.extend({ addAttributes() { return { ...this.parent?.(), id: data('id') } } })

export const kit = StarterKit.configure({
  undoRedo: false, paragraph: false, heading: false, code: false, codeBlock: false, trailingNode: false, dropcursor: false,
  link: { openOnClick: false, autolink: true, linkOnPaste: true, defaultProtocol: 'https' },
})

/** Every kind of thing in a document, by name, so the editor can swap in versions that draw themselves. */
export const parts: Record<string, any> = {
  kit, Para, Head, CodeText, CodeBox, TextStyle, Subscript, Superscript, Anchor, NoteMark,
  TaskList, TaskItem: TaskItem.configure({ nested: true }),
  Grid, TableRow, HeadCell, Cell,
  Details: Details.configure({ persist: true }), DetailsSummary, DetailsContent,
  Callout, Columns, Column, Picture, Chart, Diagram, Embed, Attachment, PageLink,
}

export const schema = getSchema(Object.values(parts) as Extensions)
