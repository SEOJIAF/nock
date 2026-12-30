import type { NodeViewProps } from '@tiptap/react'
import { NodeViewWrapper } from '@tiptap/react'
import { useEffect, type ReactNode } from 'react'
import { ArrowSign, Tool } from '../components/kit'
import { freshName } from '../doc/targets'
import { useLive } from '../doc/live'
import { bare } from '../lib/shelf'
import { cx } from '../lib/ui'

/** Anything an arrow may point at has a name, given once by whoever made it. */
export function useName({ node, updateAttributes, editor }: NodeViewProps, words = '') {
  const live = useLive()
  const id = node.attrs.id as string | null
  useEffect(() => {
    if (id || bare || !live.synced.get()) return
    const t = setTimeout(() => updateAttributes({ id: freshName(editor.state.doc, node.type.name, words) }), 60)
    return () => clearTimeout(t)
  }, [id])
  return id ?? undefined
}

/** Tools for a block, over its top right corner. */
export const Tools = ({ children, show }: { children: ReactNode; show?: boolean }) =>
  bare ? null : <div className={cx('block-tools bar no-print', show && 'show')} contentEditable={false}>{children}</div>

export function PointButton({ pos }: { pos: () => number | undefined }) {
  const live = useLive()
  return (
    <Tool label="Arrow from here" onClick={() => { const p = pos(); live.aim.set({ start: null }); if (p !== undefined) live.editor?.commands.blur() }}><ArrowSign /></Tool>
  )
}

export function Block({ props, className, children }: { props: NodeViewProps; className?: string; children: ReactNode }) {
  return <NodeViewWrapper className={cx('slab group/block', className)} data-picked={props.selected || undefined}>{children}</NodeViewWrapper>
}
