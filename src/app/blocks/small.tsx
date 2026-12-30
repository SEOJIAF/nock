import { CALLOUTS } from '@shared/types'
import type { NodeViewProps } from '@tiptap/react'
import { NodeViewContent, NodeViewWrapper } from '@tiptap/react'
import { CircleHelp, Download, FileText, Globe, Info, Lightbulb, Signpost, Trash2, TriangleAlert } from 'lucide-react'
import { useRef, useState } from 'react'
import { Item, Menu, Rule, Tool } from '../components/kit'
import { useLive } from '../doc/live'
import { bare, fileUrl, linkTo, openDoc, useDoc } from '../lib/shelf'
import { copy } from '../lib/ui'
import { Block, PointButton, Tools, useName } from './frame'

export const CALLOUT = { note: { icon: Info, name: 'Note' }, tip: { icon: Lightbulb, name: 'Tip' }, warning: { icon: TriangleAlert, name: 'Watch out' }, decision: { icon: Signpost, name: 'Decision' }, question: { icon: CircleHelp, name: 'Open question' } } as const

export function CalloutView({ node, updateAttributes, editor, getPos, deleteNode }: NodeViewProps) {
  const kind = (node.attrs.kind in CALLOUT ? node.attrs.kind : 'note') as keyof typeof CALLOUT
  const { icon: Icon, name } = CALLOUT[kind]
  const unwrap = () => { const p = getPos(); if (p !== undefined) editor.chain().focus().command(({ tr }) => { tr.replaceWith(p, p + node.nodeSize, node.content); return true }).run() }
  const mark = <button className="-m-1 grid place-items-center rounded-md p-1 hover:bg-current/10" aria-label={`${name}. Change what this is`}><Icon /></button>
  return (
    <NodeViewWrapper className="callout" data-callout="" data-kind={kind}>
      <div className="callout-mark" contentEditable={false}>
        {bare ? <Icon /> : <Menu width={190} trigger={mark}>
          {CALLOUTS.map((k) => { const I = CALLOUT[k].icon; return <Item key={k} icon={<I />} on={k === kind} onClick={() => updateAttributes({ kind: k })}>{CALLOUT[k].name}</Item> })}
          <Rule />
          <Item onClick={unwrap}>Back to plain text</Item>
          <Item danger onClick={deleteNode}>Delete</Item>
        </Menu>}
      </div>
      <div className="callout-body">
        {(kind === 'decision' || kind === 'question') && <div className="callout-name flex items-center justify-between gap-3" contentEditable={false}>{name}{kind === 'question' && !bare && <button className="no-print rounded-md px-2 text-[13px] font-semibold hover:bg-ink/10" onClick={() => {
          // The question stays; the answer is written under it.
          const p = getPos()
          updateAttributes({ kind: 'decision' })
          if (p !== undefined) editor.chain().insertContentAt(p + node.nodeSize - 1, { type: 'paragraph' }).focus(p + node.nodeSize).run()
        }}>Answer it</button>}</div>}
        <NodeViewContent />
      </div>
    </NodeViewWrapper>
  )
}

const PLAYERS: [RegExp, (m: RegExpExecArray, src: string) => { src: string; ratio?: string; h?: number }][] = [
  [/(?:youtube\.com\/(?:watch\?.*v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/, (m) => ({ src: `https://www.youtube-nocookie.com/embed/${m[1]}`, ratio: '16/9' })],
  [/loom\.com\/(?:share|embed)\/(\w+)/, (m) => ({ src: `https://www.loom.com/embed/${m[1]}`, ratio: '16/10' })],
  [/vimeo\.com\/(\d+)/, (m) => ({ src: `https://player.vimeo.com/video/${m[1]}`, ratio: '16/9' })],
  [/figma\.com\/(design|file|proto|board|slides|deck)\//, (_, s) => ({ src: `https://embed.figma.com/${s.replace(/^https?:\/\/(www\.)?figma\.com\//, '')}${s.includes('?') ? '&' : '?'}embed-host=nock`, h: 480 })],
  [/miro\.com\/app\/board\/([^/?]+)/, (m) => ({ src: `https://miro.com/app/live-embed/${m[1]}/`, h: 480 })],
  [/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([\w-]+)/, (m) => ({ src: `https://docs.google.com/${m[1]}/d/${m[2]}/preview`, h: 520 })],
  [/codepen\.io\/([\w-]+)\/pen\/(\w+)/, (m) => ({ src: `https://codepen.io/${m[1]}/embed/${m[2]}?default-tab=result`, h: 420 })],
  [/excalidraw\.com\/#/, (_, s) => ({ src: s, h: 480 })],
]
export function EmbedView(props: NodeViewProps) {
  const { node, selected, getPos, deleteNode, updateAttributes } = props
  const src = String(node.attrs.src)
  const id = useName(props, (() => { try { return new URL(src).hostname.replace(/^www\.|\.\w+$/g, '') } catch { return '' } })())
  const [h, setH] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const hit = PLAYERS.map(([re, make]) => { const m = re.exec(src); return m && make(m, src) }).find(Boolean)
  let url: URL | null = null
  try { url = new URL(src) } catch { /* shown as it is */ }
  const height = h ?? node.attrs.h ?? hit?.h
  function drag(e: React.PointerEvent) {
    e.preventDefault()
    const [y, first] = [e.clientY, box.current!.getBoundingClientRect().height]
    let now = 0
    document.body.classList.add('dragging')
    const move = (m: PointerEvent) => { now = Math.round(Math.min(1200, Math.max(140, first + m.clientY - y))); setH(now) }
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); document.body.classList.remove('dragging'); if (now) updateAttributes({ h: now }); setH(null) }
    addEventListener('pointermove', move); addEventListener('pointerup', up)
  }
  if (!src) return (
    <Block props={props}>
      <form className="flex gap-2 rounded-[10px] bg-sunk p-3 font-sans text-[14px] leading-normal" contentEditable={false} onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('src')).trim(); if (v) updateAttributes({ src: /^https?:/.test(v) ? v : `https://${v}` }) }}>
        <input name="src" className="field" autoFocus placeholder="Address of the page, video or design" aria-label="Address" onKeyDown={(e) => { if (e.key === 'Escape') deleteNode() }} />
        <button className="main-button h-9">Show it</button>
      </form>
    </Block>
  )
  return (
    <Block props={props}>
      <div ref={box} className="framed relative" data-target={id ?? ''} data-drag-handle="">
        {hit ? <>
          <iframe src={hit.src} title={url?.hostname ?? 'Embedded page'} loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-presentation" className="block w-full rounded-[10px] bg-sunk ring-1 ring-line" style={height ? { height } : { aspectRatio: hit.ratio }} />
          {!bare && <span className="absolute inset-x-[40%] -bottom-1 h-2 cursor-ns-resize rounded bg-line-strong opacity-0 group-hover/block:opacity-100" onPointerDown={drag} />}
        </> : (
          <a href={/^https?:/.test(src) ? src : undefined} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-[10px] bg-sunk px-4 py-3 font-sans text-[15px] leading-normal !no-underline ring-1 ring-line ring-inset hover:ring-line-strong"><Globe className="size-5 flex-none text-faint" /><span className="min-w-0"><span className="block font-semibold">{url?.hostname.replace(/^www\./, '') ?? 'Link'}</span><span className="block truncate text-[13px] text-faint">{url ? url.pathname + url.search : src}</span></span></a>
        )}
      </div>
      <Tools show={selected}><PointButton pos={getPos as any} /><Tool label="Delete" onClick={deleteNode}><Trash2 /></Tool></Tools>
    </Block>
  )
}

const bytes = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n > 1e3 ? `${Math.round(n / 1e3)} kB` : `${n} B`)
export function FileView(props: NodeViewProps) {
  const { src, name, size } = props.node.attrs
  return (
    <Block props={props}>
      <a href={fileUrl(src)} target="_blank" rel="noreferrer" download={/\.pdf$/i.test(src) ? undefined : name} data-drag-handle="" className="framed flex items-center gap-3 rounded-[10px] bg-sunk px-4 py-3 font-sans text-[15px] leading-normal !no-underline ring-1 ring-line ring-inset hover:ring-line-strong"><FileText className="size-5 flex-none text-faint" /><span className="min-w-0 flex-1 truncate font-semibold">{name || 'File'}</span>{size && <span className="text-[13px] text-faint">{bytes(size)}</span>}<Download className="size-4 flex-none text-faint" /></a>
    </Block>
  )
}

export function PageLinkView({ node }: NodeViewProps) {
  const d = useDoc(node.attrs.id)
  const live = useLive()
  void live
  const gone = !bare && (!d || !!d.trashedAt)
  return (
    <NodeViewWrapper as="span" className="inline">
      <a data-page="" href={linkTo(node.attrs.id, d?.title ?? '')} className={gone ? 'opacity-50' : undefined} title={gone ? 'This page is gone' : undefined} onClick={(e) => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); if (!gone) openDoc(node.attrs.id) }}><FileText />{d?.title || node.attrs.label || 'Untitled'}</a>
    </NodeViewWrapper>
  )
}

const TONGUES = ['', 'bash', 'css', 'diff', 'go', 'html', 'java', 'javascript', 'json', 'kotlin', 'markdown', 'php', 'python', 'ruby', 'rust', 'sql', 'swift', 'typescript', 'yaml']
export function CodeView({ node, updateAttributes }: NodeViewProps) {
  const lang = node.attrs.language ?? ''
  return (
    <NodeViewWrapper className="group/block relative">
      {!bare && <div className="no-print absolute top-2 right-2 z-10 flex items-center opacity-0 transition-opacity group-hover/block:opacity-100 focus-within:opacity-100" contentEditable={false}>
        <select className="h-8 rounded-md bg-transparent px-2 font-sans text-[13px] text-soft hover:bg-hover" aria-label="Language" value={lang} onChange={(e) => updateAttributes({ language: e.target.value || null })}>{[...new Set([...TONGUES, lang])].map((l) => <option key={l} value={l}>{l || 'Plain text'}</option>)}</select>
        <button className="tool !text-[13px]" onClick={() => void copy(node.textContent)}>Copy</button>
      </div>}
      <pre data-language={lang || undefined}><NodeViewContent as={'code' as any} /></pre>
    </NodeViewWrapper>
  )
}
