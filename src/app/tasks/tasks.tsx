/** The page /tasks. What it shows is in its address: ?view=list&assignee=me&task=T-12 */
import { Plus, Rows3, SquareKanban } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { Tool } from '../components/kit'
import { useQuery, useShelf } from '../lib/shelf'
import { useStore } from '../lib/store'
import { Board } from './board'
import { Picking } from './card'
import { clear, Filters } from './filters'
import { List } from './list'
import { GROUP_LABEL, isFiltered, matches, readFilter, type Group, type View } from './model'
import { askFor, lastGroup, lastView, newTask, spoken, startHere } from './state'
import { TaskPanel } from './task-panel'

export function Tasks() {
  const { tasks, me } = useShelf()
  const query = useQuery()
  const [kept, keptGroup] = [useStore(lastView), useStore(lastGroup)]
  const p = useMemo(() => new URLSearchParams(query), [query])
  const view: View = p.get('view') === 'list' ? 'list' : p.get('view') === 'board' ? 'board' : kept
  const asked = p.get('group')
  const group = asked && asked in GROUP_LABEL ? asked as Group : keptGroup
  const at = p.get('task')
  const all = useMemo(() => readFilter(query), [query])
  // On the board the lanes are the status.
  const filter = useMemo(() => (view === 'board' ? { ...all, status: [] } : all), [all, view])
  const shown = useMemo(() => (tasks ?? []).filter((t) => matches(t, filter, me.id)), [tasks, filter, me.id])
  const title = filter.who === 'me' ? 'My tasks' : 'Tasks'
  useEffect(() => { document.title = title }, [title])
  const show = (v: View) => { lastView.set(v); askFor({ view: v }) }
  const start = startHere()

  return (
    <div className="flex h-full">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-none items-center gap-2 pt-2.5 pr-3 pl-13 md:px-5 md:pt-4">
          <h1 className="min-w-0 flex-1 truncate text-[24px] leading-tight font-bold tracking-[-.02em]">{title}</h1>
          <div className="mr-1 flex gap-0.5" role="group" aria-label="Show as">
            <Tool label="Board" side="bottom" on={view === 'board'} onClick={() => show('board')}><SquareKanban /></Tool>
            <Tool label="List" side="bottom" on={view === 'list'} onClick={() => show('list')}><Rows3 /></Tool>
          </div>
          <button className="main-button" title="Press C" onClick={() => newTask(start)}><Plus />New task</button>
        </header>
        {!tasks ? <p className="px-5 pt-6 text-faint" role="status">Fetching the tasks…</p> : !tasks.length ? <First /> : <>
          <Filters filter={filter} tasks={tasks} view={view} group={group} />
          {isFiltered(filter) && !shown.length ? (
            <div className="px-5 pt-[8vh] md:px-8">
              <p className="text-[17px] font-semibold">{filter.who === 'me' && !filter.q && !filter.priority.length && !filter.label.length && !filter.status.length ? 'Nothing is yours right now.' : 'No task fits this.'}</p>
              <button className="plain-button mt-4" onClick={clear}>Show all tasks</button>
            </div>
          ) : view === 'list' ? <List tasks={tasks} shown={shown} open={at} group={group} start={start} /> : <Board tasks={tasks} shown={shown} open={at} start={start} />}
        </>}
      </div>
      {at && <TaskPanel at={at} />}
      <Picking />
      <Spoken />
    </div>
  )
}
const Spoken = () => <div className="sr-only" role="status" aria-live="polite">{useStore(spoken)}</div>

function First() {
  return (
    <div className="px-5 pt-[14vh] md:px-[10%]">
      <h2 className="text-[34px] leading-tight font-bold tracking-[-.025em] text-balance">Make your first task</h2>
      <p className="mt-3 max-w-[50ch] text-[17px] leading-relaxed text-soft">Say what needs doing and who does it. Everybody here sees it move across the board, and an agent can pick one up too.</p>
      <div className="mt-6 flex items-center gap-3"><button className="main-button" onClick={() => newTask()}><Plus />New task</button><span className="text-faint">or press <kbd className="rounded-[5px] border border-line-strong px-1.5 py-0.5 font-sans text-[13px] font-semibold text-soft">C</kbd> on any page</span></div>
    </div>
  )
}
