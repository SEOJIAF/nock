import type { NodeViewProps } from '@tiptap/react'
import { Pencil, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Tool } from '../components/kit'
import { useLive } from '../doc/live'
import { tone } from '../lib/look'
import { useStore } from '../lib/store'
import { Block, PointButton, Tools, useName } from './frame'

let count = 0
let queue: Promise<unknown> = Promise.resolve()
/** Draws Mermaid in the page's own colors, and names each box so arrows can find it. */
export function drawDiagram(code: string): Promise<string> {
  const job = queue.then(async () => {
    const { default: mermaid } = await import('mermaid')
    const css = getComputedStyle(document.documentElement)
    const v = (n: string) => css.getPropertyValue(n).trim()
    mermaid.initialize({
      startOnLoad: false, securityLevel: 'strict', theme: 'base', fontFamily: 'Schibsted Grotesk Variable, sans-serif', suppressErrorRendering: true,
      flowchart: { curve: 'basis', padding: 10, nodeSpacing: 34, rankSpacing: 34, useMaxWidth: true },
      themeVariables: {
        fontSize: '15px', background: v('--page'), primaryColor: v('--sunk'), primaryBorderColor: v('--ink'), primaryTextColor: v('--ink'), secondaryColor: v('--hover'), tertiaryColor: v('--page'),
        lineColor: v('--ink'), textColor: v('--ink'), mainBkg: v('--page'), nodeBorder: v('--ink'), clusterBkg: v('--sunk'), clusterBorder: v('--line-strong'), edgeLabelBackground: v('--page'), titleColor: v('--ink'),
        actorBkg: v('--page'), actorBorder: v('--ink'), actorTextColor: v('--ink'), actorLineColor: v('--line-strong'), signalColor: v('--ink'), signalTextColor: v('--ink'), labelBoxBkgColor: v('--sunk'), labelBoxBorderColor: v('--line-strong'), labelTextColor: v('--ink'), loopTextColor: v('--ink'), noteBkgColor: v('--b-yellow'), noteBorderColor: v('--sign'), noteTextColor: v('--ink'), activationBkgColor: v('--hover'), activationBorderColor: v('--ink'),
        gridColor: v('--line'), taskBkgColor: v('--ink'), taskBorderColor: v('--ink'), taskTextColor: v('--page'), taskTextLightColor: v('--page'), taskTextDarkColor: v('--ink'), taskTextOutsideColor: v('--ink'), activeTaskBkgColor: v('--sign'), activeTaskBorderColor: v('--sign'), doneTaskBkgColor: v('--hover'), doneTaskBorderColor: v('--line-strong'), critBkgColor: v('--red'), critBorderColor: v('--red'), sectionBkgColor: v('--sunk'), altSectionBkgColor: v('--page'), sectionBkgColor2: v('--sunk'), todayLineColor: v('--red'),
      },
    })
    await mermaid.parse(code)
    return (await mermaid.render(`diagram-${++count}`, code)).svg
  })
  queue = job.catch(() => {})
  return job
}
function nameParts(el: HTMLElement) {
  for (const n of el.querySelectorAll<SVGGElement>('g.node, g.actor, g[class*="actor"], g.cluster, g.stateGroup')) {
    const label = n.textContent?.replace(/\s+/g, ' ').trim()
    if (label) { n.dataset.key = label; n.dataset.name = label }
  }
}

export function DiagramView(props: NodeViewProps) {
  const { node, updateAttributes, selected, getPos, deleteNode } = props
  const live = useLive()
  const id = useName(props)
  const dark = useStore(tone)
  const [edit, setEdit] = useState(false)
  const [code, setCode] = useState(node.attrs.code as string)
  const [svg, setSvg] = useState('')
  const [wrong, setWrong] = useState('')
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!edit) setCode(node.attrs.code) }, [node.attrs.code, edit])
  useEffect(() => {
    let on = true
    const t = setTimeout(() => {
      if (!code.trim()) { setSvg(''); return }
      drawDiagram(code).then((s) => { if (on) { setSvg(s); setWrong('') } }, (e) => { if (on) setWrong(String(e?.message ?? e).split('\n').slice(0, 4).join('\n')) })
    }, edit ? 250 : 0)
    return () => { on = false; clearTimeout(t) }
  }, [code, dark, edit])
  useEffect(() => { if (el.current && svg) { nameParts(el.current); live.moved.set((n) => n + 1) } }, [svg])
  const close = () => { updateAttributes({ code }); setEdit(false) }
  return (
    <Block props={props}>
      <div className="framed min-h-16" data-target={id ?? ''} data-drag-handle="">
        <div ref={el} className="diagram" data-drawn={!!svg || !!wrong || undefined} dangerouslySetInnerHTML={{ __html: svg }} />
        {wrong && <pre className="!my-0 !bg-transparent !text-[12px] whitespace-pre-wrap !text-(--t-red) !shadow-none">{wrong}</pre>}
      </div>
      <Tools show={selected || edit}>
        <PointButton pos={getPos as any} />
        <Tool label={edit ? 'Close' : 'Edit'} on={edit} onClick={() => (edit ? close() : setEdit(true))}><Pencil /></Tool>
        <Tool label="Delete" onClick={deleteNode}><Trash2 /></Tool>
      </Tools>
      {edit && (
        <div className="no-print mt-3 rounded-xl bg-sunk p-3 font-sans text-[14px] leading-normal" contentEditable={false}>
          <textarea className="field min-h-36 font-mono !text-[13px]" spellCheck={false} autoFocus aria-label="Diagram as text" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) close(); if (e.key === 'Tab') { e.preventDefault(); e.currentTarget.setRangeText('  ', e.currentTarget.selectionStart, e.currentTarget.selectionEnd, 'end'); setCode(e.currentTarget.value) } }} />
          <div className="mt-2 flex items-center justify-between gap-3"><span className="text-[13px] text-faint">Written in Mermaid. <a className="underline underline-offset-3" href="https://mermaid.js.org/intro/syntax-reference.html" target="_blank" rel="noreferrer">How it works</a></span><button className="main-button" onClick={close}>Done</button></div>
        </div>
      )}
    </Block>
  )
}
