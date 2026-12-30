import { isClosed, type DocInfo } from '@shared/types'
import { Bot, ChevronRight, ChevronsUpDown, CircleHelp, CopyPlus, FilePlus2, Link2, MoreHorizontal, PencilLine, Plus, Search, Settings, ShieldUser, SquareKanban, Trash2, UserRoundCheck, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { newDoc } from '../app'
import { Item, Menu, Rule, Tool } from '../components/kit'
import { api } from '../lib/api'
import { getShelf, go, linkTo, openDoc, setShelf, useShelf, useTree, usePath, useQuery } from '../lib/shelf'
import { kept, useStore } from '../lib/store'
import { copy, ctrl, cx, drawer, panel, sorry } from '../lib/ui'
import { showTasks } from '../tasks/state'

const opened = kept<string[]>('nock:opened', [])
const setOpen = (id: string, on: boolean) => opened.set((o) => (on ? [...new Set([...o, id])] : o.filter((x) => x !== id)))
/** The list on the left. On a phone it slides in. */
export const column = (show: boolean) => cx('no-print fixed inset-y-0 left-0 z-40 flex w-[272px] flex-none flex-col bg-shell transition-transform duration-200 ease-out md:static md:z-auto md:translate-x-0', show ? 'translate-x-0' : '-translate-x-full')
type Drop = { id: string; where: 'before' | 'in' | 'after' } | null

export async function importFiles(files: Iterable<File>, parent: string | null = null) {
  const docs = [...files].filter((f) => /\.(md|markdown|txt)$/i.test(f.name))
  if (!docs.length) { toast.error('Drop Markdown or text files here.'); return }
  let last = ''
  for (const f of docs) {
    try {
      const text = await f.text()
      last = (await api.create({ parent, markdown: /^#\s/m.test(text.split('\n').slice(0, 20).join('\n')) ? text : `# ${f.name.replace(/\.\w+$/, '')}\n\n${text}` })).id
    } catch (e) { sorry(e) }
  }
  if (last) openDoc(last)
}
export async function trashDoc(id: string, title: string, here: boolean) {
  setShelf({ docs: getShelf().docs.map((d) => (d.id === id ? { ...d, trashedAt: Date.now() } : d)) })
  try { await api.trash(id, true) } catch (e) { sorry(e); return }
  if (here) go('/')
  toast(`“${title || 'Untitled'}” is in the trash`, { action: { label: 'Undo', onClick: () => { api.trash(id, false).then(() => here && openDoc(id), sorry) } } })
}

export function Sidebar({ here }: { here: string | null }) {
  const { place: company, places, docs, me, tasks = [] } = useShelf()
  const tree = useTree()
  const path = usePath()
  const query = useQuery()
  const onTasks = path === '/tasks' && (new URLSearchParams(query).get('assignee') === 'me' ? 'mine' : 'all')
  const mine = tasks.filter((t) => t.assignees.includes(me.id) && !isClosed(t.status)).length
  const show = useStore(drawer)
  const [drag, setDrag] = useState<string | null>(null)
  const [drop, setDrop] = useState<Drop>(null)
  const [over, setOver] = useState(false)
  const open = docs.filter((d) => !d.trashedAt).reduce((n, d) => n + d.questions + d.todos + d.notes, 0)

  // Show where we are, even deep inside. On a fresh load the pages arrive a moment later.
  const loaded = docs.length > 0
  useEffect(() => {
    const chain: string[] = []
    for (let d = docs.find((x) => x.id === here); d?.parent; d = docs.find((x) => x.id === d!.parent)) { if (chain.includes(d.parent)) break; chain.push(d.parent) }
    if (chain.some((id) => !opened.get().includes(id))) opened.set((o) => [...new Set([...o, ...chain])])
  }, [here, loaded])

  function place(target: DocInfo, where: 'before' | 'in' | 'after') {
    if (!drag || drag === target.id) return
    for (let d: DocInfo | undefined = target; d; d = docs.find((x) => x.id === d!.parent)) if (d.id === drag) return
    const parent = where === 'in' ? target.id : target.parent
    const line = (tree.get(parent) ?? []).filter((d) => d.id !== drag)
    const before = where === 'before' ? target.id : where === 'after' ? (line[line.findIndex((d) => d.id === target.id) + 1]?.id ?? null) : null
    if (where === 'in') setOpen(target.id, true)
    api.move(drag, parent, before).catch(sorry)
  }

  return (
    <nav
      aria-label="Documents"
      className={column(show)}
      onDragOver={(e) => { if (!drag && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={(e) => { setOver(false); if (!drag && e.dataTransfer.files.length) { e.preventDefault(); void importFiles(e.dataTransfer.files) } }}
    >
      <div className="flex items-center gap-1 px-3 pt-3">
        <button className="min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left text-[15px] font-bold tracking-tight hover:bg-hover" onClick={() => go('/')}>{company.name}</button>
        {!me.agent && (
          <Menu align="start" width={248} trigger={<button className="tool !w-7 !px-0" aria-label="Your companies"><ChevronsUpDown /></button>}>
            {places.map((p) => <Item key={p.slug} on={p.slug === company.slug} icon={<span className="grid size-5 place-items-center rounded bg-ink text-[11px] font-bold text-page">{p.name[0]?.toUpperCase()}</span>} onClick={() => { if (p.slug !== company.slug) location.assign(`/${p.slug}`) }}>{p.name}</Item>)}
            <Item icon={<Plus />} onClick={() => location.assign('/new')}>Start another company</Item>
            {me.admin && <><Rule /><Item icon={<ShieldUser />} onClick={() => location.assign('/admin')}>Admin</Item></>}
          </Menu>
        )}
        <Tool label="New page" keys={`${ctrl}Alt+N`} side="bottom" onClick={() => void newDoc()}><FilePlus2 /></Tool>
      </div>
      <div className="px-3 pt-2 pb-3">
        <button className="flex h-9 w-full items-center gap-2.5 rounded-lg border border-line-strong bg-page px-2.5 text-faint hover:text-ink" onClick={() => panel.set('search')}>
          <Search className="size-4" /><span className="flex-1 text-left">Search</span><span className="key">{ctrl}K</span>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4" role="tree" aria-label="Pages">
        {(tree.get(null) ?? []).map((d) => <Row key={d.id} d={d} depth={0} here={here} tree={tree} drag={drag} setDrag={setDrag} drop={drop} setDrop={setDrop} place={place} />)}
        {!tree.get(null)?.length && <p className="px-2 py-1 text-faint">No pages yet.</p>}
      </div>
      <div className="flex flex-col px-3 pb-3 text-soft">
        <button className={cx('side-row', onTasks === 'all' && 'here')} onClick={() => showTasks()}><SquareKanban /><span>Tasks</span></button>
        <button className={cx('side-row', onTasks === 'mine' && 'here')} onClick={() => showTasks('me')}><UserRoundCheck /><span className="flex-1 text-left">My tasks</span>{mine > 0 && <span className="key">{mine}</span>}</button>
        <button className={cx('side-row', path === '/open' && 'here')} onClick={() => go('/open')}><CircleHelp /><span className="flex-1 text-left">Still open</span>{open > 0 && <span className="key">{open}</span>}</button>
        <button className={cx('side-row', path === '/trash' && 'here')} onClick={() => go('/trash')}><Trash2 /><span>Trash</span></button>
        <button className="side-row" onClick={() => panel.set('connect')}><Bot /><span>Connect an agent</span></button>
        {company.role !== 'member' && <button className="side-row" onClick={() => panel.set('people')}><Users /><span>People</span></button>}
        <button className="side-row" onClick={() => panel.set('settings')}><Settings /><span>Settings</span></button>
        {me.admin && <a className="side-row" href="/admin"><ShieldUser /><span>Admin</span></a>}
      </div>
      {over && <div className="pointer-events-none absolute inset-2 grid place-items-center rounded-xl border-2 border-ink bg-page/90 font-semibold">Drop to make pages</div>}
    </nav>
  )
}

function Row({ d, depth, here, tree, drag, setDrag, drop, setDrop, place }: {
  d: DocInfo; depth: number; here: string | null; tree: Map<string | null, DocInfo[]>
  drag: string | null; setDrag: (id: string | null) => void; drop: Drop; setDrop: (d: Drop) => void; place: (d: DocInfo, where: 'before' | 'in' | 'after') => void
}) {
  const kids = tree.get(d.id) ?? []
  const isOpen = useStore(opened).includes(d.id) && kids.length > 0
  const on = d.id === here
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => { if (on) row.current?.scrollIntoView({ block: 'nearest' }) }, [on])
  const mark = drop?.id === d.id && drag && drag !== d.id ? drop.where : null
  return (
    <>
      <div
        ref={row} role="treeitem" aria-selected={on} aria-expanded={kids.length ? isOpen : undefined} aria-level={depth + 1}
        className={cx('group side-row relative', on && 'here', mark === 'in' && 'ring-2 ring-ink ring-inset', drag === d.id && 'opacity-40')}
        style={{ paddingLeft: 4 + depth * 14 }}
        draggable
        onDragStart={(e) => { setDrag(d.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/uri-list', location.origin + linkTo(d.id, d.title)) }}
        onDragEnd={() => { setDrag(null); setDrop(null) }}
        onDragOver={(e) => {
          if (!drag) return
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          const y = (e.clientY - r.top) / r.height
          const where = y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'in'
          if (drop?.id !== d.id || drop.where !== where) setDrop({ id: d.id, where })
        }}
        onDrop={(e) => { if (drag) { e.preventDefault(); e.stopPropagation(); place(d, drop?.where ?? 'in'); setDrag(null); setDrop(null) } }}
      >
        {mark && mark !== 'in' && <span className="pointer-events-none absolute right-1 left-2 h-[3px] rounded bg-ink" style={mark === 'before' ? { top: -1.5 } : { bottom: -1.5 }} />}
        <button tabIndex={-1} aria-label={isOpen ? 'Close' : 'Open'} className={cx('grid size-5 flex-none place-items-center rounded hover:bg-black/8 dark:hover:bg-white/10', !kids.length && 'invisible')} onClick={() => setOpen(d.id, !isOpen)}><ChevronRight className={cx('!size-3.5 transition-transform', isOpen && 'rotate-90')} /></button>
        <a href={linkTo(d.id, d.title)} className="min-w-0 flex-1 truncate py-1 outline-offset-0" draggable={false}
          onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); openDoc(d.id) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' && kids.length) setOpen(d.id, true)
            else if (e.key === 'ArrowLeft') setOpen(d.id, false)
            else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const all = [...document.querySelectorAll<HTMLElement>('[role=tree] a')]
              all[all.indexOf(e.currentTarget) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus()
            }
          }}
        >{d.title || 'Untitled'}</a>
        <Menu align="start" width={210} trigger={<button aria-label={`More for ${d.title || 'Untitled'}`} className="grid size-6 flex-none place-items-center rounded opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-black/8 data-popup-open:opacity-100 dark:hover:bg-white/10 pointer-coarse:opacity-100"><MoreHorizontal /></button>}>
          <Item icon={<Plus />} onClick={() => { setOpen(d.id, true); void newDoc(d.id) }}>New page inside</Item>
          <Item icon={<PencilLine />} onClick={() => { openDoc(d.id); setTimeout(() => document.querySelector<HTMLTextAreaElement>('.doc-title')?.select(), 350) }}>Rename</Item>
          <Item icon={<CopyPlus />} onClick={() => { api.copy(d.id).then((r) => openDoc(r.id), sorry) }}>Duplicate</Item>
          <Item icon={<Link2 />} onClick={() => void copy(location.origin + linkTo(d.id, d.title), 'Link copied')}>Copy link</Item>
          <Rule />
          <Item icon={<Trash2 />} danger onClick={() => void trashDoc(d.id, d.title, on)}>Move to trash</Item>
        </Menu>
      </div>
      {isOpen && <div role="group">{kids.map((k) => <Row key={k.id} d={k} depth={depth + 1} here={here} tree={tree} drag={drag} setDrag={setDrag} drop={drop} setDrop={setDrop} place={place} />)}</div>}
    </>
  )
}
