/** The menus that open while typing: "/" to add something, "@" to link a page. */
import { Extension } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import { ReactRenderer } from '@tiptap/react'
import { Suggestion, type SuggestionProps } from '@tiptap/suggestion'
import { FilePlus2 } from 'lucide-react'
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import { StatusSign } from '../components/kit'
import { api } from '../lib/api'
import { getShelf } from '../lib/shelf'
import { cx, sorry } from '../lib/ui'
import { matching, type Insert } from './inserts'
import type { Live } from './live'

interface Line { key: string; name: string; hint?: string; keys?: string; icon: ReactNode; group?: string; pick: any }
interface Keys { onKeyDown: (e: KeyboardEvent) => boolean }

function List({ lines, command, ref, nothing }: { lines: Line[]; command: (pick: any) => void; ref?: Ref<Keys>; nothing: string }) {
  const [at, setAt] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => setAt(0), [lines.length, lines[0]?.key])
  useEffect(() => { box.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [at])
  useImperativeHandle(ref, () => ({
    onKeyDown: (e) => {
      if (!lines.length) return false
      if (e.key === 'ArrowDown') { setAt((at + 1) % lines.length); return true }
      if (e.key === 'ArrowUp') { setAt((at - 1 + lines.length) % lines.length); return true }
      if (e.key === 'Enter' || e.key === 'Tab') { command(lines[Math.min(at, lines.length - 1)].pick); return true }
      return false
    },
  }))
  return (
    <div ref={box} role="listbox" className="max-h-[min(380px,46vh)] w-[300px] overflow-y-auto rounded-xl border border-line bg-page p-1.5 shadow-(--shade)">
      {!lines.length && <p className="px-2.5 py-2 text-faint">{nothing}</p>}
      {lines.map((l, n) => (
        <div key={l.key}>
          {l.group && l.group !== lines[n - 1]?.group && <div className="px-2.5 pt-2.5 pb-1 text-[12.5px] text-faint first:pt-1">{l.group}</div>}
          <button role="option" aria-selected={n === at} className={cx('flex w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left [&_svg]:size-[18px] [&_svg]:flex-none [&_svg]:text-soft', n === at && 'bg-hover')} onPointerMove={() => at !== n && setAt(n)} onMouseDown={(e) => { e.preventDefault(); command(l.pick) }}>
            {l.icon}<span className="min-w-0 flex-1"><span className="block truncate font-medium">{l.name}</span>{l.hint && <span className="block truncate text-[12.5px] text-faint">{l.hint}</span>}</span>{l.keys && <span className="key">{l.keys}</span>}
          </button>
        </div>
      ))}
    </div>
  )
}

const shows = (nothing: string) => () => {
  let view: ReactRenderer<Keys> | null = null
  let leave: (() => void) | undefined
  return {
    onStart(props: SuggestionProps<Line>) {
      view = new ReactRenderer(List as any, { editor: props.editor, props: { lines: props.items, command: props.command, nothing } })
      const el = view.element as HTMLElement
      el.style.zIndex = '60'
      leave = (props as any).mount?.(el)
    },
    onUpdate(props: SuggestionProps<Line>) { view?.updateProps({ lines: props.items, command: props.command }) },
    onKeyDown({ event }: { event: KeyboardEvent }) { return view?.ref?.onKeyDown(event) ?? false },
    onExit() { leave?.(); view?.destroy(); view?.element.remove(); view = null },
  }
}

export const Slash = (live: Live) => Extension.create({
  name: 'slash',
  addProseMirrorPlugins() {
    return [Suggestion<Line, Insert>({
      editor: this.editor, char: '/', pluginKey: new PluginKey('slash'), allowSpaces: false, placement: 'bottom-start', offset: { mainAxis: 6 }, container: 'body',
      allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
      items: ({ query }) => matching(query).map((i) => ({ key: i.name, name: i.name, hint: i.hint, keys: i.keys, icon: i.icon, group: query ? undefined : i.group, pick: i })),
      command: ({ editor, range, props }) => { editor.chain().focus().deleteRange(range).run(); props.run(editor, live) },
      render: shows('Nothing like that'),
    })]
  },
})
export const PageMention = (live: Live) => Extension.create({
  name: 'pageMention',
  addProseMirrorPlugins() {
    return [Suggestion<Line, { id?: string; title: string }>({
      editor: this.editor, char: '@', pluginKey: new PluginKey('pageMention'), allowSpaces: true, placement: 'bottom-start', offset: { mainAxis: 6 }, container: 'body',
      allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
      items: ({ query }) => {
        const q = query.toLowerCase().trim()
        const docs = getShelf().docs.filter((d) => !d.trashedAt && d.id !== live.id && d.title.toLowerCase().includes(q)).sort((a, b) => Number(!a.title.toLowerCase().startsWith(q)) - Number(!b.title.toLowerCase().startsWith(q)) || b.updatedAt - a.updatedAt).slice(0, 8)
        const lines: Line[] = docs.map((d) => ({ key: d.id, name: d.title || 'Untitled', icon: <StatusSign status={d.status} />, pick: { id: d.id, title: d.title } }))
        // Someone writing "@" in a sentence shouldn't fight a menu.
        if (q.split(' ').length > 5 || (!docs.length && / $/.test(query))) return []
        return q ? [...lines, { key: 'new', name: `New page “${query.trim()}”`, icon: <FilePlus2 />, pick: { title: query.trim() } }] : lines
      },
      command: ({ editor, range, props }) => {
        const put = (id: string) => editor.chain().focus().insertContentAt(range, [{ type: 'page', attrs: { id, label: props.title } }, { type: 'text', text: ' ' }]).run()
        if (props.id) put(props.id)
        else api.create({ title: props.title, parent: live.id }).then(({ id }) => put(id), sorry)
      },
      render: shows('No page like that'),
    })]
  },
})
