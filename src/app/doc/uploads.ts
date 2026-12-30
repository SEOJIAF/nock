/** Files on their way in: shown at their place right away, swapped for the real thing when they have arrived. */
import { Extension, type Editor } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { upload } from '../lib/api'
import { sorry } from '../lib/ui'
import { freshName } from './targets'

const key = new PluginKey<DecorationSet>('uploads')
type Ask = { add?: { id: object; pos: number; file: File }; gone?: object }

export const Uploads = Extension.create({
  name: 'uploads',
  addProseMirrorPlugins() {
    const { editor } = this
    return [new Plugin({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, set) {
          set = set.map(tr.mapping, tr.doc)
          const ask = tr.getMeta(key) as Ask | undefined
          if (ask?.add) {
            const { id, pos, file } = ask.add
            const el = document.createElement('div')
            el.className = 'arriving'
            if (file.type.startsWith('image/')) { const img = new Image(); img.src = URL.createObjectURL(file); img.onload = () => URL.revokeObjectURL(img.src); el.appendChild(img) }
            el.appendChild(Object.assign(document.createElement('span'), { textContent: `Adding ${file.name || 'the picture'}…` }))
            set = set.add(tr.doc, [Decoration.widget(pos, el, { id, side: 1 })])
          }
          if (ask?.gone) set = set.remove(set.find(undefined, undefined, (s) => s.id === ask.gone))
          return set
        },
      },
      props: {
        decorations(state) { return key.getState(state) },
        handlePaste(_, e) {
          const files = [...(e.clipboardData?.files ?? [])]
          // Copied cells and text can come with a picture of themselves: the text wins.
          if (!files.length || (e.clipboardData?.getData('text/html') && !/^\s*(<meta[^>]*>)?\s*<img/i.test(e.clipboardData.getData('text/html')))) return false
          void bring(editor, files)
          return true
        },
        handleDrop(view, e, _s, moved) {
          const files = [...(e.dataTransfer?.files ?? [])]
          if (moved || !files.length) return false
          e.preventDefault()
          const at = view.posAtCoords({ left: e.clientX, top: e.clientY })
          void bring(editor, files, {}, at ? gap(editor, at.pos, e.clientY) : undefined)
          return true
        },
      },
    })]
  },
})
/** The nearest place between two blocks. */
function gap(editor: Editor, pos: number, y?: number): number {
  const $p = editor.state.doc.resolve(pos)
  let d = $p.depth
  while (d > 0 && !['doc', 'column', 'callout', 'detailsContent'].includes($p.node(d - 1).type.name)) d--
  if (!d) return pos
  const dom = editor.view.nodeDOM($p.before(d)) as HTMLElement | null
  const r = dom?.getBoundingClientRect?.()
  return y !== undefined && r && y < r.top + r.height / 2 ? $p.before(d) : $p.after(d)
}

export async function bring(editor: Editor, files: File[], attrs: Record<string, any> = {}, at?: number) {
  for (const file of files) {
    const id = {}
    const { $from } = editor.state.selection
    const empty = $from.parent.type.name === 'paragraph' && !$from.parent.content.size && $from.depth > 0
    const pos = at ?? (empty ? $from.before() : gap(editor, $from.pos))
    editor.view.dispatch(editor.state.tr.setMeta(key, { add: { id, pos, file } } satisfies Ask))
    try {
      const k = await upload(file)
      if (editor.isDestroyed) return
      const place = key.getState(editor.state)?.find(undefined, undefined, (s) => s.id === id)[0]?.from
      editor.view.dispatch(editor.state.tr.setMeta(key, { gone: id } satisfies Ask).setMeta('addToHistory', false))
      if (place === undefined) continue
      const shows = /^(image|video)\//.test(k.type)
      const { doc, schema } = editor.state
      const node = shows
        ? schema.nodes.image.create({ src: k.path, alt: '', nw: k.w, nh: k.h, id: freshName(doc, 'image', file.name), ...attrs })
        : schema.nodes.file.create({ src: k.path, name: file.name || k.original, size: k.size })
      // An empty line it was dropped on makes room for it.
      const next = doc.nodeAt(place)
      const over = empty && next?.type.name === 'paragraph' && !next.content.size && at === undefined && !attrs.align
      editor.view.dispatch(over && doc.resolve(place).parent.childCount > 1 && place + next.nodeSize < doc.content.size ? editor.state.tr.replaceWith(place, place + next.nodeSize, node) : editor.state.tr.insert(place, node))
      if (at !== undefined) at = place + node.nodeSize
    } catch (e) {
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(key, { gone: id } satisfies Ask))
      sorry(e)
    }
  }
}
export function pickFiles(editor: Editor, accept: string, attrs: Record<string, any> = {}) {
  const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept })
  input.onchange = () => { if (input.files?.length) void bring(editor, [...input.files], attrs) }
  input.click()
}
