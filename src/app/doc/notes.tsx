/** Notes in the margin, level with the words they are about. For the team, or for an agent to act on. */
import type { Note } from '@shared/types'
import type { Editor } from '@tiptap/react'
import { Bot, Check, RotateCcw, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { initials, me, tint } from '../lib/me'
import { ago } from '../lib/shelf'
import { useStore } from '../lib/store'
import { cx } from '../lib/ui'
import { useLive, useMap, type Live } from './live'

export const Face = ({ name, agent, size = 24 }: { name: string; agent?: boolean; size?: number }) => (
  <span className="grid flex-none place-items-center rounded-full font-bold text-white" title={name} style={{ width: size, height: size, fontSize: size * 0.42, background: agent ? 'var(--ink)' : tint(name) }}>{agent ? <Bot style={{ width: size * 0.62, height: size * 0.62, color: 'var(--page)' }} /> : initials(name)}</span>
)
function unmark(live: Live, id: string) {
  const { state, view } = live.editor!
  const tr = state.tr
  state.doc.descendants((n, pos) => { const m = n.marks.find((x) => x.type.name === 'note' && x.attrs.id === id); if (m) tr.removeMark(pos, pos + n.nodeSize, m) })
  if (tr.docChanged) view.dispatch(tr)
}

export function Notes({ editor, side, sheet }: { editor: Editor; side: boolean; sheet: React.RefObject<HTMLDivElement | null> }) {
  const live = useLive()
  const notes = useMap<Note>(live.notes)
  const draft = useStore(live.draft)
  const lit = useStore(live.note)
  const moved = useStore(live.moved)
  const [done, setDone] = useState(false)
  const [tops, setTops] = useState<Record<string, number>>({})
  const box = useRef<HTMLDivElement>(null)
  const all = Object.values(notes) as Note[]
  const shown = all.filter((n) => done || !n.done).sort((a, b) => a.at - b.at)
  const finished = all.filter((n) => n.done).length

  const place = () => {
    if (!side || !box.current || !sheet.current) return
    const o = sheet.current.getBoundingClientRect()
    const want = [...box.current.querySelectorAll<HTMLElement>('[data-card]')].map((el) => {
      const id = el.dataset.card!
      const words = editor.view.dom.querySelector(`[data-note="${CSS.escape(id)}"]`)
      return { id, y: words ? words.getBoundingClientRect().top - o.top - 10 : 118, h: el.offsetHeight, on: id === lit || id === draft?.id }
    }).sort((a, b) => a.y - b.y)
    // The one that is open sits exactly level; the others make room.
    const at = Math.max(0, want.findIndex((w) => w.on))
    for (let i = at + 1; i < want.length; i++) want[i].y = Math.max(want[i].y, want[i - 1].y + want[i - 1].h + 10)
    for (let i = at - 1; i >= 0; i--) want[i].y = Math.min(want[i].y, want[i + 1].y - want[i].h - 10)
    const next = Object.fromEntries(want.map((w) => [w.id, Math.round(w.y)]))
    setTops((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next))
  }
  useLayoutEffect(place, [notes, draft, lit, moved, done, side])
  useEffect(() => {
    const o = new ResizeObserver(place)
    o.observe(editor.view.dom)
    box.current?.querySelectorAll('[data-card]').forEach((c) => o.observe(c))
    return () => o.disconnect()
  })
  const css = useMemo(() => [...all.filter((n) => n.done).map((n) => `.prose [data-note="${CSS.escape(n.id)}"]{background:none;box-shadow:none}`), lit && !(notes[lit] as Note | undefined)?.done ? `.prose [data-note="${CSS.escape(lit)}"]{background:color-mix(in srgb,var(--sign) 70%,transparent)}` : ''].join('\n'), [notes, lit])

  useEffect(() => {
    const click = (e: MouseEvent) => { const id = (e.target as Element).closest?.('[data-note]')?.getAttribute('data-note'); if (id && live.notes.has(id) && !live.notes.get(id)!.done) { live.note.set(id); live.notesOpen.set(true) } }
    editor.view.dom.addEventListener('click', click)
    return () => editor.view.dom.removeEventListener('click', click)
  }, [editor])

  const cancel = () => { if (draft?.id) unmark(live, draft.id); live.draft.set(null) }
  const body = <>
    {draft && <Card id={draft.id || 'draft'} top={tops[draft.id || 'draft']} side={side} on><Write placeholder="Say what you think, or what should change" ask onCancel={cancel} onSave={(text, agent) => {
      const id = draft.id || Math.random().toString(36).slice(2, 7)
      live.change(() => live.notes.set(id, { id, by: me(), at: Date.now(), text, ...(draft.quote && { quote: draft.quote }), ...(agent && { agent: true }) }))
      live.draft.set(null)
      live.note.set(id)
    }} /></Card>}
    {shown.map((n) => (
      <Card key={n.id} id={n.id} top={tops[n.id]} side={side} on={lit === n.id} onClick={() => { live.note.set(n.id); editor.view.dom.querySelector(`[data-note="${CSS.escape(n.id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }}>
        <div className="flex items-center gap-2">
          <Face name={n.by} size={22} /><span className="truncate font-semibold">{n.by}</span><span className="flex-1 truncate text-[13px] text-faint">{ago(n.at)}</span>
          <button className="tool !size-7 !min-w-7 !p-0" aria-label={n.done ? 'Open it again' : 'Done'} title={n.done ? 'Open it again' : 'Done'} onClick={(e) => { e.stopPropagation(); live.setNote(n.id, { done: !n.done }); if (lit === n.id) live.note.set(null) }}>{n.done ? <RotateCcw /> : <Check />}</button>
        </div>
        {n.agent && <div className="mt-1.5 flex items-center gap-1.5 text-[13px] text-soft"><Bot className="size-4" />{n.done ? 'An agent did this' : 'For an agent'}</div>}
        <p className={cx('mt-1.5 whitespace-pre-wrap', n.done && 'text-faint')}>{n.text}</p>
        {(n.replies ?? []).map((r, k) => <div key={k} className="mt-3 flex gap-2"><Face name={r.by} size={20} /><div className="min-w-0 flex-1"><span className="font-semibold">{r.by}</span> <span className="text-[13px] text-faint">{ago(r.at)}</span><p className="whitespace-pre-wrap">{r.text}</p></div></div>)}
        {lit === n.id && !n.done && <div className="mt-3"><Write placeholder="Reply" onSave={(text) => live.setNote(n.id, { replies: [...(n.replies ?? []), { by: me(), at: Date.now(), text }] })} onCancel={() => live.note.set(null)} /></div>}
      </Card>
    ))}
  </>
  const foot = finished > 0 && <button className="text-[13px] text-soft underline decoration-line-strong underline-offset-3 hover:text-ink" onClick={() => setDone(!done)}>{done ? 'Hide the finished ones' : `Show ${finished} finished`}</button>
  if (side) return <div ref={box} data-notes className="no-print absolute top-0 w-[276px] font-sans" style={{ left: 'calc(100% + 40px)' }}><style>{css}</style>{body}{foot && <div className="absolute top-[72px]">{foot}</div>}</div>
  return (
    <div ref={box} className="no-print fixed inset-x-0 bottom-0 z-40 max-h-[62dvh] overflow-y-auto rounded-t-2xl border-t border-line bg-page p-4 font-sans shadow-(--shade) sm:left-auto sm:w-[340px] sm:top-0 sm:max-h-none sm:rounded-none sm:border-t-0 sm:border-l">
      <style>{css}</style>
      <div className="mb-3 flex items-center justify-between"><h2 className="text-[16px] font-bold">Notes</h2><button className="tool" aria-label="Close" onClick={() => { cancel(); live.notesOpen.set(false) }}><X /></button></div>
      {!shown.length && !draft && <p className="mb-3 text-soft">Select some words and leave a note on them.</p>}
      <div className="flex flex-col gap-2">{body}</div>
      <div className="mt-4">{foot}</div>
    </div>
  )
}

function Card({ id, top, side, on, onClick, children }: { id: string; top?: number; side: boolean; on?: boolean; onClick?: () => void; children: React.ReactNode }) {
  return <div data-card={id} onClick={onClick} className={cx('rounded-xl p-3 text-[14px] leading-normal transition-[top,box-shadow] duration-200 ease-out', side && 'absolute w-full', on ? 'z-10 bg-page shadow-(--shade)' : 'cursor-pointer bg-sunk hover:bg-hover')} style={side ? { top: top ?? 118, visibility: top === undefined ? 'hidden' : undefined } : undefined}>{children}</div>
}
function Write({ placeholder, onSave, onCancel, ask }: { placeholder: string; onSave: (text: string, agent: boolean) => void; onCancel: () => void; ask?: boolean }) {
  const [text, setText] = useState('')
  const [agent, setAgent] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (ask) setTimeout(() => input.current?.focus({ preventScroll: true }), 30) }, [])
  const send = () => { if (text.trim()) { onSave(text.trim(), agent); setText('') } }
  return (
    <form onSubmit={(e) => { e.preventDefault(); send() }} onClick={(e) => e.stopPropagation()}>
      <textarea ref={input} rows={ask ? 3 : 1} className="field [field-sizing:content] !resize-none" placeholder={agent ? 'What should the agent do here?' : placeholder} aria-label={placeholder} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } if (e.key === 'Escape') onCancel() }} />
      {(ask || text) && <div className="mt-2 flex items-center gap-1">
        {ask && <div className="flex flex-1" role="radiogroup" aria-label="Who is it for?">
          <button type="button" role="radio" aria-checked={!agent} aria-pressed={!agent} className="tool" onClick={() => setAgent(false)}>Team</button>
          <button type="button" role="radio" aria-checked={agent} aria-pressed={agent} className="tool" onClick={() => setAgent(true)}><Bot />Agent</button>
        </div>}
        {!ask && <span className="flex-1" />}
        <button type="button" className="tool" aria-label="Cancel" onClick={onCancel}><X /></button><button className="main-button !h-8" disabled={!text.trim()}>{ask ? 'Leave it' : 'Reply'}</button>
      </div>}
    </form>
  )
}
