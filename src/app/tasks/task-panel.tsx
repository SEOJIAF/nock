/** One task, open beside the board. Everything in it saves itself. */
import { isClosed, type Task } from '@shared/types'
import { ArrowUpRight, Check, Link2, MoreHorizontal, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Item, Menu, Tool } from '../components/kit'
import { ago, openDoc, useShelf } from '../lib/shelf'
import { copy, cx } from '../lib/ui'
import { linkOf, taskLink } from './card'
import { PickField, useSaid } from './fields'
import type { Kind } from './pick'
import { Faces, TaskSign } from './signs'
import { change, create, openTask, trash } from './state'

const ROWS: [Kind, string][] = [['status', 'Status'], ['people', 'Who does it'], ['priority', 'Priority'], ['due', 'Due day'], ['labels', 'Labels'], ['doc', 'Page'], ['parent', 'Part of']]

export function TaskPanel({ at }: { at: string }) {
  const { tasks } = useShelf()
  const t = tasks?.find((x) => x.ref.toLowerCase() === at.toLowerCase())
  const box = useRef<HTMLElement>(null)
  const close = () => { openTask(null); if (t) requestAnimationFrame(() => linkOf(t.id)?.focus()) }
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [at])
  return (
    <aside ref={box} tabIndex={-1} aria-label={t ? `Task ${t.ref}` : 'Task'} onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && box.current?.contains(e.target as Node)) close() }}
      className="flex w-full flex-none flex-col bg-page outline-none max-xl:fixed max-xl:inset-y-0 max-xl:right-0 max-xl:z-30 max-xl:shadow-(--shade) sm:w-[420px] xl:border-l">
      <header className="flex h-14 flex-none items-center gap-0.5 pr-3 pl-5">
        <span className="flex-1 font-semibold text-faint tabular-nums">{t?.ref}</span>
        {t && <>
          <Tool label="Copy link" side="bottom" onClick={() => void copy(location.origin + taskLink(t.ref), 'Link copied')}><Link2 /></Tool>
          <Menu align="end" width={190} trigger={<button className="tool" aria-label="More"><MoreHorizontal /></button>}><Item icon={<Trash2 />} danger onClick={() => void trash(t.id)}>Move to trash</Item></Menu>
        </>}
        <Tool label="Close" keys="Esc" side="bottom" onClick={close}><X /></Tool>
      </header>
      {t ? <Inside key={t.id} t={t} all={tasks!} /> : tasks && <p className="px-5 text-soft">There is no task {at.slice(0, 20)}. It may be in the trash.</p>}
    </aside>
  )
}

/** Text that is saved a moment after somebody stops writing, and follows what others write when nobody here does. */
function useDraft(value: string, save: (text: string) => void) {
  const [text, setText] = useState(value)
  const dirty = useRef(false)
  const last = useRef({ text, save })
  last.current = { text, save }
  const flush = () => { if (dirty.current) { dirty.current = false; last.current.save(last.current.text) } }
  useEffect(() => { if (!dirty.current) setText(value) }, [value])
  useEffect(() => { if (!dirty.current) return; const t = setTimeout(flush, 800); return () => clearTimeout(t) }, [text])
  useEffect(() => flush, [])
  return { value: text, onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => { dirty.current = true; setText(e.target.value) }, onBlur: flush, reset: () => { dirty.current = false; setText(value) } }
}

function Inside({ t, all }: { t: Task; all: Task[] }) {
  const said = useSaid(t)
  const { reset, ...title } = useDraft(t.title, (x) => { if (x.trim()) void change(t.id, { title: x.replace(/\s+/g, ' ').trim() }) })
  const { reset: _, ...about } = useDraft(t.description, (x) => void change(t.id, { description: x }))
  const kids = useMemo(() => all.filter((k) => k.parent === t.id).sort((a, b) => a.createdAt - b.createdAt), [all, t.id])
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-8">
      <textarea {...title} rows={1} maxLength={300} aria-label="Title" onBlur={() => { if (!title.value.trim()) reset(); else title.onBlur() }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
        className={cx('block w-full resize-none bg-transparent text-[21px] leading-[1.25] font-bold tracking-[-.015em] outline-none [field-sizing:content] [overflow-wrap:anywhere]', t.status === 'canceled' && 'line-through decoration-line-strong')} />
      <dl className="mt-4 grid grid-cols-[92px_1fr] items-start gap-y-0.5">
        {ROWS.map(([kind, name]) => {
          const s = said[kind]
          return (
            <div key={kind} className="contents">
              <dt className="py-1.5 text-faint">{name}</dt>
              <dd className="flex min-w-0 items-start">
                <PickField kind={kind} value={t} self={t.id} set={(c) => void change(t.id, c)} trigger={<button aria-label={name} className={cx('tool !h-auto min-h-8 min-w-0 !justify-start py-1 text-left', s.said ? '!text-ink' : '!font-normal !text-faint')}>{s.icon}<span className="min-w-0 truncate">{s.said || s.empty}</span></button>} />
                {kind === 'doc' && t.doc && <Tool label="Open the page" onClick={() => openDoc(t.doc!)}><ArrowUpRight /></Tool>}
                {kind === 'parent' && t.parent && <Tool label="Open the task" onClick={() => openTask(all.find((x) => x.id === t.parent)?.ref ?? null)}><ArrowUpRight /></Tool>}
              </dd>
            </div>
          )
        })}
      </dl>
      <textarea {...about} rows={4} maxLength={10000} aria-label="Description" placeholder="Nothing written yet" className="mt-4 -ml-3 block min-h-[104px] w-[calc(100%+24px)] resize-none rounded-lg bg-transparent px-3 py-2.5 text-[15px] leading-relaxed outline-none [field-sizing:content] hover:bg-sunk focus:bg-sunk pointer-coarse:text-[16px]" />
      <Subtasks t={t} kids={kids} />
      <p className="mt-8 text-[13px] text-faint">Made by {t.createdBy || 'someone'}, {ago(t.createdAt)}.{t.updatedAt > t.createdAt + 1000 && <> Changed {t.updatedBy && t.updatedBy !== t.createdBy && `by ${t.updatedBy}, `}{ago(t.updatedAt)}.</>}</p>
    </div>
  )
}

function Subtasks({ t, kids }: { t: Task; kids: Task[] }) {
  const [text, setText] = useState('')
  const count = kids.filter((k) => k.status !== 'canceled')
  const done = count.filter((k) => k.status === 'done').length
  // The next one can be written while this one is on its way.
  const add = async () => { const title = text.trim(); if (!title) return; setText(''); if (!await create({ title, parent: t.id, ...(t.doc && { doc: t.doc }) })) setText((x) => x || title) }
  return (
    <section className="mt-5">
      <h3 className="mb-1 flex items-baseline gap-2 font-semibold">Subtasks{count.length > 0 && <span className="key">{done} of {count.length}</span>}</h3>
      <ul>
        {kids.map((k) => (
          <li key={k.id} className="-mx-2 flex min-h-9 items-center gap-1.5 rounded-lg px-1 hover:bg-sunk">
            <button className="grid size-7 flex-none place-items-center rounded-md text-soft hover:bg-hover hover:text-ink" aria-label={k.status === 'done' ? `Open ${k.title} again` : `Finish ${k.title}`} title={k.status === 'done' ? 'Open it again' : 'Done'} onClick={() => void change(k.id, { status: k.status === 'done' ? 'todo' : 'done' })}><TaskSign status={k.status} /></button>
            <button className={cx('min-w-0 flex-1 truncate py-1 text-left', isClosed(k.status) && 'text-faint line-through decoration-line-strong')} onClick={() => openTask(k.ref)}>{k.title}</button>
            <Faces task={k} size={20} />
          </li>
        ))}
      </ul>
      <form className="-mx-2 flex items-center gap-1.5 px-1" onSubmit={(e) => { e.preventDefault(); void add() }}>
        <span className="grid size-7 flex-none place-items-center text-faint"><Plus className="size-4" /></span>
        <input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Add a subtask" aria-label="Add a subtask" className="h-9 min-w-0 flex-1 bg-transparent outline-none pointer-coarse:text-[16px]" />
        {text.trim() && <button className="tool" aria-label="Add"><Check /></button>}
      </form>
    </section>
  )
}
