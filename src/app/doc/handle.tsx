/** The grip beside a block: drag it to move the block, click it for what can be done with it. */
import type { Node } from '@tiptap/pm/model'
import { NodeSelection } from '@tiptap/pm/state'
import { DragHandle } from '@tiptap/extension-drag-handle-react'
import type { Editor } from '@tiptap/react'
import { ArrowDown, ArrowUp, CopyPlus, GripVertical, Plus, Trash2 } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { ArrowSign, Item, Menu, Rule } from '../components/kit'
import { useResting } from '../lib/rest'
import { cx } from '../lib/ui'
import { shift } from './editor'
import { INSERTS } from './inserts'
import { useLive } from './live'
import { isTarget } from '@shared/types'

/** The menu would open on the press; here a press can also be the start of a drag. */
const ours = (e: any) => e.preventBaseUIHandler?.()
const TURN = ['Text', 'Heading', 'Smaller heading', 'List', 'Numbered list', 'To-dos', 'Quote', 'Code'].map((n) => INSERTS.find((i) => i.name === n)!)
export function Handle({ editor }: { editor: Editor }) {
  const live = useLive()
  const cur = useRef<{ node: Node | null; pos: number }>({ node: null, pos: -1 })
  const [type, setType] = useState('')
  const [open, setOpen] = useState(false)
  const [here, setHere] = useState(false)
  const rest = useResting<number>((on) => setHere(on !== null))
  const change = useCallback(({ node, pos }: { node: Node | null; pos: number }) => { if (!open) { rest.on(node ? pos : null); cur.current = { node, pos }; setType(node?.type.name ?? '') } }, [open])
  const { pos } = cur.current
  const caret = () => editor.commands.setTextSelection(cur.current.pos + 1)
  const words = ['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'codeBlock'].includes(type)
  const pick = () => editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, cur.current.pos)))
  const widths = (a: number | null, b: number | null) => {
    const n = editor.state.doc.nodeAt(cur.current.pos)
    if (!n) return
    const tr = editor.state.tr
    let at = cur.current.pos + 1
    n.forEach((c, _o, i) => { tr.setNodeAttribute(at, 'width', i ? b : a); at += c.nodeSize })
    editor.view.dispatch(tr)
  }
  return (
    <DragHandle editor={editor} onNodeChange={change} className={cx('drag-handle no-print', (here || open) && 'here', open && 'open !visible')}>
      <button aria-label="Add below" onClick={() => {
        const n = editor.state.doc.nodeAt(pos)
        if (!n) return
        const empty = n.type.name === 'paragraph' && !n.content.size
        const at = empty ? pos : pos + n.nodeSize
        const c = editor.chain()
        if (!empty) c.insertContentAt(at, { type: 'paragraph' })
        c.focus(at + 1).insertContent('/').run()
      }}><Plus /></button>
      <Menu align="start" width={210} open={open} onOpenChange={setOpen} trigger={<button aria-label="Move, or see what can be done" className="cursor-grab" onMouseDown={ours} onClick={(e) => { ours(e); setOpen(!open) }}><GripVertical /></button>}>
        {isTarget(type) && <Item icon={<ArrowSign />} onClick={() => live.aim.set({ start: { kind: 'spot', pos: cur.current.pos } })}>Arrow from here</Item>}
        {words && TURN.map((i) => <Item key={i.name} icon={i.icon} onClick={() => { caret(); i.run(editor, live) }}>{i.name}</Item>)}
        {type === 'columns' && <>
          <Item onClick={() => widths(null, null)}>Same width</Item>
          <Item onClick={() => widths(38, 62)}>Wider right side</Item>
          <Item onClick={() => widths(62, 38)}>Wider left side</Item>
          <Item onClick={() => { const n = editor.state.doc.nodeAt(pos)!; if (n.childCount < 4) editor.commands.insertContentAt(pos + n.nodeSize - 1, { type: 'column', content: [{ type: 'paragraph' }] }) }}>One more column</Item>
          <Item onClick={() => { const n = editor.state.doc.nodeAt(pos)!; const all: any[] = []; n.forEach((c) => c.forEach((x) => { all.push(x) })); editor.view.dispatch(editor.state.tr.replaceWith(pos, pos + n.nodeSize, all)) }}>Back to one column</Item>
        </>}
        <Rule />
        <Item icon={<ArrowUp />} keys="Ctrl+Shift+↑" onClick={() => { pick(); shift(editor, -1) }}>Up</Item>
        <Item icon={<ArrowDown />} keys="Ctrl+Shift+↓" onClick={() => { pick(); shift(editor, 1) }}>Down</Item>
        <Item icon={<CopyPlus />} onClick={() => { const n = editor.state.doc.nodeAt(pos); if (n) editor.commands.insertContentAt(pos + n.nodeSize, { ...n.toJSON(), ...(n.attrs.id && { attrs: { ...n.attrs, id: null } }) }) }}>Duplicate</Item>
        <Item icon={<Trash2 />} danger onClick={() => { const n = editor.state.doc.nodeAt(pos); if (n) editor.view.dispatch(editor.state.tr.delete(pos, pos + n.nodeSize)) }}>Delete</Item>
      </Menu>
    </DragHandle>
  )
}
