import { writeDoc } from '@shared/markdown/write'
import { STATUSES, STATUS_LABEL, type DocData, type Status } from '@shared/types'
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import { ChevronDown, CloudOff, Copy, CopyPlus, Ellipsis, History as Clock, Link2, Maximize2, Menu as Burger, MessageSquare, Printer, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Face, Item, Menu, Rule, StatusSign, Tool } from '../components/kit'
import { api } from '../lib/api'
import { useMe } from '../lib/me'
import { useAwake, watchScroll } from '../lib/rest'
import { bare, getShelf, go, linkTo, openDoc, setShelf, useDoc, useShelf } from '../lib/shelf'
import { useStore } from '../lib/store'
import { copy, cx, drawer, sorry } from '../lib/ui'
import { trashDoc } from '../shell/sidebar'
import { ForAgent } from './agent'
import { Arrows } from './arrows'
import { addWritten, extensions, shareUndo } from './editor'
import { Handle } from './handle'
import { History } from './history'
import { Live, LiveContext, useMap, usePeople, type AgentEdit } from './live'
import { Notes } from './notes'
import { printPage } from './paper'
import { TEMPLATES } from './templates'
import { Bubble, Dock, TableBar } from './toolbar'

export function DocPage({ id }: { id: string }) {
  const [live, setLive] = useState<Live | null>(null)
  useEffect(() => {
    const l = new Live(id)
    setLive(l)
    document.getElementById('main')?.scrollTo(0, 0)
    return () => { l.close(); setLive(null) }
  }, [id])
  const info = useDoc(id)
  const known = useShelf().docs.length > 0
  if (!bare && known && !info) return <Missing />
  return live ? <LiveContext.Provider value={live}><Waiting live={live} /></LiveContext.Provider> : null
}
const Missing = () => (
  <div className="mx-auto max-w-[760px] px-6 pt-[18vh] sm:px-10">
    <h1 className="text-[34px] font-bold tracking-tight">This page isn’t here</h1>
    <p className="mt-2 text-[17px] text-soft">It may have been deleted for good, or the address is wrong.</p>
    <button className="main-button mt-6" onClick={() => go('/')}>See all pages</button>
  </div>
)

function Waiting({ live }: { live: Live }) {
  const synced = useStore(live.synced)
  const [slow, setSlow] = useState(false)
  useEffect(() => { const t = setTimeout(() => setSlow(true), 700); return () => clearTimeout(t) }, [])
  // Nothing may be typed before the page has arrived: it would end up twice.
  return synced ? <Page live={live} /> : slow ? <p className="px-10 pt-[18vh] text-center text-faint">Opening…</p> : null
}

/** Whether the margin has room for notes. */
function useWidth(el: React.RefObject<HTMLElement | null>) {
  const [w, setW] = useState(0)
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(e.contentRect.width)); o.observe(el.current!); return () => o.disconnect() }, [])
  return w
}

function Page({ live }: { live: Live }) {
  const meta = useMap(live.meta)
  const name = useMe()
  const sheet = useRef<HTMLDivElement>(null)
  const w = useWidth(sheet)
  const notesOpen = useStore(live.notesOpen)
  const history = useStore(live.history)
  const [range, setRange] = useState<{ from: number; to: number } | undefined>()
  const [looking, setLooking] = useState(false)
  const editor = useEditor({
    extensions: extensions(live),
    editable: !bare,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: { attributes: { class: 'prose', 'aria-label': 'The page', spellcheck: 'true' }, scrollMargin: { top: 90, bottom: 110, left: 0, right: 0 }, scrollThreshold: { top: 80, bottom: 100, left: 0, right: 0 } },
  }, [live])
  useEffect(() => { live.editor = editor; (window as any).nock = { live, editor }; if (!bare) shareUndo(live, editor) }, [editor])
  useEffect(() => { if (!bare) live.introduce() }, [name])
  useEffect(() => { document.title = meta.title || 'Untitled' }, [meta.title])
  useReady(editor)
  useEffect(() => (bare ? undefined : watchScroll(document.getElementById('main')!)), [])
  useEffect(() => {
    if (bare) return
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); void printPage(editor) } }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [editor])

  const side = notesOpen && w > (meta.wide ? 960 : 684) + 325
  const edit = meta.agentEdit as AgentEdit | undefined
  return (
    <>
      {!bare && <Top live={live} meta={meta} editor={editor} />}
      <div style={{ containerType: 'inline-size', containerName: 'sheet' }} className={notesOpen && !side ? 'lg:mr-[340px]' : undefined}>
        <div ref={sheet} className={cx('sheet', side && 'has-notes')} data-wide={!!meta.wide} data-font={meta.font ?? 'sans'}>
          <div className={cx('column', bare ? 'pt-10' : 'pt-[7vh]')}>
            <Title live={live} title={meta.title ?? ''} editor={editor} />
            {!bare && edit && !edit.seen && <Changed live={live} edit={edit} look={() => { setRange({ from: edit.from, to: edit.to }); setLooking(true) }} />}
            <EditorContent editor={editor} />
            {!bare && <Start live={live} editor={editor} />}
            {!bare && <Backlinks id={live.id} />}
            {notesOpen && !bare && <Notes editor={editor} side={side} sheet={sheet} />}
          </div>
          <Arrows editor={editor} sheet={sheet} />
        </div>
      </div>
      {!bare && <>
        <Bubble editor={editor} />
        <TableBar editor={editor} />
        <Handle editor={editor} />
        <Dock editor={editor} />
        {w > (meta.wide ? 960 : 684) + 160 && !side && <Outline editor={editor} />}
        {(history || looking) && <History live={live} start={looking ? range : undefined} key={looking ? 'look' : 'all'} />}
        {looking && <Closer live={live} close={() => setLooking(false)} />}
      </>}
    </>
  )
}
/** The history window closes itself through the live store; this clears the special view. */
function Closer({ live, close }: { live: Live; close: () => void }) {
  useEffect(() => { live.history.set(true); return live.history.on(() => { if (!live.history.get()) close() }) }, [])
  return null
}

/** Tells a camera when everything has been drawn. */
function useReady(editor: Editor) {
  useEffect(() => {
    let on = true
    const root = editor.view.dom
    const done = () => [...root.querySelectorAll('img')].every((i) => i.complete) && [...root.querySelectorAll('.diagram')].every((d) => (d as HTMLElement).dataset.drawn)
    const started = Date.now()
    const look = async () => {
      if (!on) return
      if (!done() && Date.now() - started < 12_000) { setTimeout(look, 120); return }
      await document.fonts.ready
      setTimeout(() => { if (on) document.documentElement.dataset.ready = '1' }, 350)
    }
    if (bare) root.querySelectorAll('img').forEach((i) => { i.loading = 'eager' })
    setTimeout(look, 150)
    return () => { on = false; delete document.documentElement.dataset.ready }
  }, [editor])
}

function Title({ live, title, editor }: { live: Live; title: string; editor: Editor }) {
  const el = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (!bare && !title && editor.isEmpty) el.current?.focus() }, [])
  return (
    <textarea ref={el} rows={1} className="doc-title mb-6" placeholder="Untitled" aria-label="Title" readOnly={bare} value={title}
      onChange={(e) => {
        const v = e.target.value.replace(/\n/g, ' ')
        live.setMeta({ title: v })
        setShelf({ docs: getShelf().docs.map((d) => (d.id === live.id ? { ...d, title: v } : d)) })
      }}
      onBlur={() => { if (!bare) history.replaceState(null, '', linkTo(live.id, title) + location.hash) }}
      onKeyDown={(e) => { if (e.key === 'Enter' || (e.key === 'ArrowDown' && e.currentTarget.selectionStart === e.currentTarget.value.length)) { e.preventDefault(); editor.commands.setTextSelection(1); editor.view.focus() } }} />
  )
}

function Top({ live, meta, editor }: { live: Live; meta: Record<string, any>; editor: Editor }) {
  const people = usePeople(live)
  const online = useStore(live.online)
  const notes = useMap(live.notes)
  const notesOpen = useStore(live.notesOpen)
  const { docs } = useShelf()
  const info = docs.find((d) => d.id === live.id)
  const up = docs.find((d) => d.id === info?.parent)
  const open = Object.values(notes).filter((n: any) => !n.done).length
  const status = (meta.status ?? 'draft') as Status
  const written = () => writeDoc({ meta: meta as any, doc: editor.getJSON() as any, arrows: live.arrows.toJSON() as any, notes: {} } satisfies DocData)
  // The same person in two windows is one face.
  const faces = [...new Map(people.map((p) => [p.name + p.agent, p])).values()]
  return (
    <header className="no-print sticky top-0 z-20 flex h-12 items-center gap-0.5 bg-page px-2.5">
      <button className="tool md:!hidden" aria-label="Open the list" onClick={() => drawer.set(true)}><Burger /></button>
      {up && <button className="tool min-w-0 !shrink !justify-start" onClick={() => openDoc(up.id)}><span className="truncate">{up.title || 'Untitled'}</span><span className="text-line-strong">/</span></button>}
      <Menu width={180} trigger={<button className="tool !px-2" aria-label={`Status: ${STATUS_LABEL[status]}`}><StatusSign status={status} className="!size-[15px]" />{STATUS_LABEL[status]}<ChevronDown className="!size-3.5 opacity-60" /></button>}>
        {STATUSES.map((s) => <Item key={s} icon={<StatusSign status={s} />} on={s === status} onClick={() => live.setMeta({ status: s })}>{STATUS_LABEL[s]}</Item>)}
      </Menu>
      {!online && <span className="ml-1 flex items-center gap-1.5 text-soft" role="status"><CloudOff className="size-4" />Offline. Your changes are kept here.</span>}
      <span className="flex-1" />
      <div className="mr-1.5 flex -space-x-1.5">{faces.slice(0, 5).map((p) => <span key={p.id} className="rounded-full ring-2 ring-page"><Face name={p.name} agent={p.agent} size={26} /></span>)}</div>
      <ForAgent title={meta.title ?? ''} />
      <Tool side="bottom" label={open ? `${open} open ${open === 1 ? 'note' : 'notes'}` : 'Notes'} on={notesOpen} onClick={() => { live.notesOpen.set(!notesOpen); live.draft.set(null) }}><MessageSquare />{open > 0 && <span className="tabular-nums">{open}</span>}</Tool>
      <Menu align="end" width={240} trigger={<button className="tool" aria-label="More for this page"><Ellipsis /></button>}>
        <div className="flex gap-0.5 p-1">{(['sans', 'serif', 'mono'] as const).map((f) => <button key={f} className="tool !h-14 flex-1 flex-col !gap-0" aria-pressed={(meta.font ?? 'sans') === f} onClick={() => live.setMeta({ font: f === 'sans' ? undefined : f })}><span className="text-[19px] leading-7" style={{ fontFamily: `var(--font-${f})` }}>Ag</span><span className="text-[12px]">{{ sans: 'Plain', serif: 'Serif', mono: 'Mono' }[f]}</span></button>)}</div>
        <Item icon={<Maximize2 />} on={!!meta.wide} onClick={() => live.setMeta({ wide: meta.wide ? undefined : true })}>Wide page</Item>
        <Rule />
        <Item icon={<Clock />} onClick={() => live.history.set(true)}>History</Item>
        <Item icon={<Link2 />} onClick={() => void copy(location.origin + linkTo(live.id, meta.title ?? ''), 'Link copied')}>Copy link</Item>
        <Item icon={<Copy />} onClick={() => void copy(written(), 'Copied as Markdown')}>Copy as Markdown</Item>
        <Item icon={<Printer />} onClick={() => setTimeout(() => void printPage(editor), 200)}>Print or save as PDF</Item>
        <Item icon={<CopyPlus />} onClick={() => { api.copy(live.id).then((r) => openDoc(r.id), sorry) }}>Duplicate</Item>
        <Rule />
        <Item icon={<Trash2 />} danger onClick={() => void trashDoc(live.id, meta.title ?? '', true)}>Move to trash</Item>
      </Menu>
    </header>
  )
}

function Changed({ live, edit, look }: { live: Live; edit: AgentEdit; look: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="no-print mb-7 flex flex-wrap items-center gap-x-1 gap-y-1 rounded-xl bg-sunk py-1.5 pr-1.5 pl-3 text-[14px]" role="status">
      <Face name={edit.by} agent size={22} /><span className="ml-2 min-w-0 flex-1 basis-[75%] truncate sm:basis-40"><b className="font-semibold">{edit.by}</b> changed this page{edit.why && `: ${edit.why}`}</span>
      <button className="tool !text-ink" onClick={look}>See what changed</button>
      <button className="tool !text-ink" disabled={busy} onClick={() => { setBusy(true); api.takeBack(live.id).then((ok) => { if (ok) toast.success(`Took back what ${edit.by} did`); else toast.error('Too much has changed since. Use History to go back.') }, sorry).finally(() => setBusy(false)) }}>Undo</button>
      <button className="tool" aria-label="Keep it" title="Keep it" onClick={() => live.meta.set('agentEdit', { ...edit, seen: true })}><X /></button>
    </div>
  )
}

function Start({ live, editor }: { live: Live; editor: Editor }) {
  const empty = useEditorState({ editor, selector: ({ editor: e }) => e.isEmpty })
  if (!empty) return null
  return (
    <div className="no-print relative z-1 -mt-[calc(40vh-64px)] flex flex-wrap items-center gap-x-1 text-[15px] text-faint">
      <span className="mr-2">Or start from</span>
      {TEMPLATES.map((t) => <button key={t.name} className="tool !text-[15px] !text-ink" onClick={() => { addWritten(live, editor, t.text, true); editor.commands.focus('start') }}>{t.name}</button>)}
    </div>
  )
}

function Backlinks({ id }: { id: string }) {
  const [links, setLinks] = useState<{ id: string; title: string }[]>([])
  const { docs } = useShelf()
  useEffect(() => { api.links(id).then(setLinks, () => {}) }, [id, docs.length])
  if (!links.length) return null
  return <div className="no-print mt-4 border-t border-line pt-4 text-[14px] text-soft">Mentioned in {links.map((l, n) => <span key={l.id}>{n > 0 && ', '}<button className="font-semibold text-ink underline decoration-line-strong underline-offset-3 hover:decoration-ink" onClick={() => openDoc(l.id)}>{l.title || 'Untitled'}</button></span>)}</div>
}

/** Ticks for the headings at the right edge; rest there to read them. */
function Outline({ editor }: { editor: Editor }) {
  const heads = useEditorState({
    editor,
    selector: ({ editor: e }) => { const out: { text: string; level: number; pos: number }[] = []; e.state.doc.descendants((n, pos) => { if (n.type.name === 'heading' && n.textContent.trim()) out.push({ text: n.textContent, level: n.attrs.level, pos }); return !n.isTextblock }); return out },
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  })
  const [at, setAt] = useState(0)
  const [awake, hand] = useAwake()
  useEffect(() => {
    const main = document.getElementById('main')!
    const see = () => { let on = 0; heads.forEach((h, i) => { const el = editor.view.nodeDOM(h.pos) as HTMLElement | null; if (el && el.getBoundingClientRect().top < 160) on = i }); setAt(on) }
    see()
    main.addEventListener('scroll', see, { passive: true })
    return () => main.removeEventListener('scroll', see)
  }, [heads])
  if (heads.length < 3) return null
  const low = Math.min(...heads.map((h) => h.level))
  return (
    <nav aria-label="On this page" data-awake={awake || undefined} {...hand} className="group no-print fixed top-1/2 right-0 z-10 max-h-[70vh] -translate-y-1/2 overflow-hidden rounded-l-xl py-3 pr-4 pl-3 data-[awake]:overflow-y-auto data-[awake]:bg-page data-[awake]:shadow-(--shade) focus-within:bg-page focus-within:shadow-(--shade)">
      {heads.map((h, i) => (
        <button key={i} className="flex h-5 w-full items-center justify-end group-data-[awake]:h-8 group-data-[awake]:justify-start group-data-[awake]:rounded-md group-data-[awake]:px-2.5 group-data-[awake]:hover:bg-hover group-focus-within:h-8 group-focus-within:justify-start" style={{ paddingLeft: undefined }} onClick={() => (editor.view.nodeDOM(h.pos) as HTMLElement | null)?.scrollIntoView({ behavior: 'smooth' })} aria-current={i === at || undefined} aria-label={h.text}>
          <i className={cx('h-[2.5px] rounded-full group-data-[awake]:hidden group-focus-within:hidden', i === at ? 'bg-ink' : 'bg-line-strong')} style={{ width: [22, 15, 9][h.level - low] ?? 9 }} />
          <span className={cx('hidden max-w-[230px] truncate text-left group-data-[awake]:block group-focus-within:block', i === at ? 'font-semibold text-ink' : 'text-soft')} style={{ paddingLeft: (h.level - low) * 12 }}>{h.text}</span>
        </button>
      ))}
    </nav>
  )
}
