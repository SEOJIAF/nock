import { Menu } from 'lucide-react'
import { lazy, Suspense, useEffect } from 'react'
import { Toaster } from 'sonner'
import { TooltipProvider } from './components/ui/tooltip'
import { api } from './lib/api'
import { bare, docAt, home, openDoc, usePath } from './lib/shelf'
import { tone } from './lib/look'
import { useStore } from './lib/store'
import { drawer, panel, sorry } from './lib/ui'
import { Admin } from './shell/admin'
import { Connect } from './shell/connect'
import { Home } from './shell/home'
import { Open } from './shell/open'
import { People } from './shell/people'
import { Search } from './shell/search'
import { Settings } from './shell/settings'
import { Sidebar } from './shell/sidebar'
import { Trash } from './shell/trash'
import { NewTask } from './tasks/new-task'
import { newTask, startHere } from './tasks/state'
import { Tasks } from './tasks/tasks'

/** The editor is the heavy part. It is fetched right away, but the lists don't wait for it. */
const editor = import('./doc/doc-page')
// Everything needed is here: index.html stops looking for missing files.
void editor.then(() => { Object.assign(window, { started: true }); sessionStorage.removeItem('nock:again') }, () => {})
const DocPage = lazy(() => editor.then((m) => ({ default: m.DocPage })))

export async function newDoc(parent: string | null = null, title = '') {
  try { openDoc((await api.create({ parent, title })).id) } catch (e) { sorry(e) }
}

export function App() {
  const path = usePath()
  const id = docAt(path)
  const which = useStore(panel)
  const theme = useStore(tone)
  const open = useStore(drawer)

  useEffect(() => { drawer.set(false) }, [path])
  useEffect(() => {
    if (!home) return
    const on = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k' && !(document.activeElement?.closest('.prose') && !getSelection()?.isCollapsed)) { e.preventDefault(); panel.set(panel.get() === 'search' ? null : 'search') }
      if (mod && e.altKey && e.code === 'KeyN') { e.preventDefault(); void newDoc() }
      // C, unless it is a letter somebody is writing or a window is open.
      if (!mod && !e.altKey && !e.shiftKey && !e.repeat && e.key.toLowerCase() === 'c' && !(e.target as Element).closest?.('input, textarea, select, [contenteditable="true"]') && !document.querySelector('[role=dialog], [role=menu]')) { e.preventDefault(); newTask(startHere()) }
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [])

  if (bare) return id ? <main id="main" className="h-full overflow-y-auto"><Suspense><DocPage key={id} id={id} /></Suspense></main> : null
  const toasts = <Toaster theme={theme as 'light' | 'dark'} position="bottom-right" toastOptions={{ style: { background: 'var(--ink)', color: 'var(--page)', border: 0, borderRadius: 10, fontFamily: 'var(--font-sans)', fontWeight: 500 } }} />
  // Without a company there is one thing to see: the admin's panel.
  if (!home) return <TooltipProvider delay={350}><Admin />{toasts}</TooltipProvider>
  return (
    <TooltipProvider delay={350}>
      <div className="flex h-full">
        <Sidebar here={id} />
        {open && <button aria-label="Close the list" className="fixed inset-0 z-30 bg-black/35 md:hidden" onClick={() => drawer.set(false)} />}
        <main id="main" className="relative min-w-0 flex-1 overflow-y-auto overscroll-contain" data-scroll>
          {id ? <Suspense><DocPage key={id} id={id} /></Suspense> : (
            <>
              <button className="tool no-print fixed left-2 top-2 z-20 md:!hidden" aria-label="Open the list" onClick={() => drawer.set(true)}><Menu /></button>
              {path === '/open' ? <Open /> : path === '/trash' ? <Trash /> : path === '/tasks' ? <Tasks /> : <Home />}
            </>
          )}
        </main>
      </div>
      <Search />
      <NewTask />
      {which === 'settings' && <Settings />}
      {which === 'connect' && <Connect />}
      {which === 'people' && <People />}
      {toasts}
    </TooltipProvider>
  )
}
