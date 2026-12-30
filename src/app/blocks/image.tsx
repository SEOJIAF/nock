import type { NodeViewProps } from '@tiptap/react'
import { NodeViewWrapper } from '@tiptap/react'
import { AlignCenter, AlignLeft, AlignRight, Captions, Frame, ImageUp, MoveHorizontal, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Tool } from '../components/kit'
import { useLive } from '../doc/live'
import { upload } from '../lib/api'
import { bare, fileUrl } from '../lib/shelf'
import { sorry } from '../lib/ui'
import { PointButton, Tools, useName } from './frame'

const STOPS = [25, 33, 40, 50, 60, 66, 75, 100]
const film = (src: string) => /\.(mp4|webm|mov|m4v)$/i.test(src)

export function ImageView(props: NodeViewProps) {
  const { node, updateAttributes, selected, editor, getPos, deleteNode } = props
  const a = node.attrs
  const live = useLive()
  const id = useName(props, a.alt)
  const frame = useRef<HTMLDivElement>(null)
  const pick = useRef<HTMLInputElement>(null)
  const [w, setW] = useState<number | null>(null)
  const [alt, setAlt] = useState(false)
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [a.src])
  const width = w ?? a.w
  const side = a.align === 'left' || a.align === 'right'

  function drag(e: React.PointerEvent, dir: 1 | -1) {
    e.preventDefault(); e.stopPropagation()
    const col = (frame.current!.closest('[data-column]') ?? editor.view.dom).getBoundingClientRect().width
    const [x, first] = [e.clientX, frame.current!.getBoundingClientRect().width]
    let now = 0
    const move = (m: PointerEvent) => {
      const raw = Math.min(100, Math.max(12, ((first + (m.clientX - x) * dir * (side ? 1 : 2)) / col) * 100))
      now = STOPS.find((s) => Math.abs(s - raw) < 1.6) ?? Math.round(raw)
      setW(now)
    }
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); document.body.style.cursor = ''; if (now) updateAttributes({ w: now === 100 ? null : now }); setW(null) }
    document.body.style.cursor = 'ew-resize'
    addEventListener('pointermove', move); addEventListener('pointerup', up)
  }
  const place = (align: string | null) => updateAttributes({ align, ...(align === 'wide' ? { w: null } : (align === 'left' || align === 'right') && !(a.w && a.w <= 66) ? { w: 45 } : {}) })
  async function replace(file?: File) {
    if (!file) return
    try { const k = await upload(file); updateAttributes({ src: k.path, nw: k.w, nh: k.h }) } catch (e) { sorry(e) }
  }
  const style = { '--w': width ? `${width}%` : undefined } as React.CSSProperties
  const media = { onLoad: () => live.moved.set((n) => n + 1), style: a.nw && a.nh ? { aspectRatio: `${a.nw} / ${a.nh}` } : undefined }
  return (
    <NodeViewWrapper as="figure" className="pic group/block" data-align={a.align ?? undefined} style={style} data-picked={selected || undefined}>
      <div className="picture">
        <div ref={frame} className="picture-frame" data-frame={a.frame} data-target={id ?? ''} data-drag-handle="">
          {broken ? <div className="grid aspect-[2/1] place-items-center rounded-lg bg-sunk text-[14px] leading-normal text-faint">This picture can’t be shown</div>
            : film(a.src) ? <video src={fileUrl(a.src)} controls playsInline preload="metadata" onLoadedMetadata={media.onLoad} onError={() => setBroken(true)} style={media.style} />
            : <img src={fileUrl(a.src)} alt={a.alt} draggable={false} onError={() => setBroken(true)} {...media} />}
          {!bare && a.align !== 'wide' && <>
            {a.align !== 'left' && <span className="grip left-0 -translate-x-1/2" onPointerDown={(e) => drag(e, -1)} />}
            {a.align !== 'right' && <span className="grip right-0 translate-x-1/2" onPointerDown={(e) => drag(e, 1)} />}
          </>}
          {w && <span className="absolute right-2 bottom-2 rounded-md bg-ink px-2 py-0.5 text-[12px] leading-5 font-semibold text-page tabular-nums">{w}%</span>}
        </div>
        <Tools show={selected}>
          <PointButton pos={getPos as any} />
          <span className="gap" />
          <Tool label="Text on its right" on={a.align === 'left'} onClick={() => place('left')}><AlignLeft /></Tool>
          <Tool label="In the middle" on={!a.align} onClick={() => place(null)}><AlignCenter /></Tool>
          <Tool label="Text on its left" on={a.align === 'right'} onClick={() => place('right')}><AlignRight /></Tool>
          <Tool label="Wide" on={a.align === 'wide'} onClick={() => place('wide')}><MoveHorizontal /></Tool>
          <span className="gap" />
          <Tool label="Frame" on={a.frame} onClick={() => updateAttributes({ frame: !a.frame })}><Frame /></Tool>
          <Tool label="Describe it" on={alt} onClick={() => setAlt(!alt)}><Captions /></Tool>
          <Tool label="Replace" onClick={() => pick.current?.click()}><ImageUp /></Tool>
          <Tool label="Delete" onClick={deleteNode}><Trash2 /></Tool>
        </Tools>
        <input ref={pick} type="file" accept="image/*,video/*" hidden onChange={(e) => { void replace(e.target.files?.[0]); e.target.value = '' }} />
        {alt && <label className="no-print mt-2 block font-sans text-[13px] leading-normal text-soft">What’s in the picture, for agents and people who can’t see it
          <input className="field mt-1" autoFocus defaultValue={a.alt} onBlur={(e) => { updateAttributes({ alt: e.target.value.trim() }); setAlt(false) }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur() }} /></label>}
        <Caption value={a.caption} show={selected} onSave={(caption) => updateAttributes({ caption })} />
      </div>
    </NodeViewWrapper>
  )
}

export function Caption({ value, show, onSave }: { value: string; show: boolean; onSave: (v: string) => void }) {
  const [text, setText] = useState(value)
  const [on, setOn] = useState(false)
  useEffect(() => { if (!on) setText(value) }, [value, on])
  if (bare ? !value : !value && !show && !on) return null
  return <textarea rows={1} className="caption" readOnly={bare} placeholder="Caption" aria-label="Caption" value={text} onFocus={() => setOn(true)} onChange={(e) => setText(e.target.value.replace(/\n/g, ' '))} onBlur={() => { setOn(false); if (text.trim() !== value) onSave(text.trim()) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} />
}
