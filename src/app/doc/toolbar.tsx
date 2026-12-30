/** Over selected words: how they look. At the foot of the page: what can be added. */
import { COLORS, FONTS, HIGHLIGHTS, SIZES } from '@shared/types'
import type { Editor } from '@tiptap/react'
import { useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { CellSelection, TableMap } from '@tiptap/pm/tables'
import { NodeSelection } from '@tiptap/pm/state'
import { AlignCenter, AlignLeft, AlignRight, Baseline, Bold, ChevronDown, Code, Ellipsis, Italic, Link2, MessageSquarePlus, Paintbrush, Plus, RemoveFormatting, Strikethrough, Subscript, Superscript, Trash2, Underline, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { ArrowSign, Item, Menu, Rule, Tool } from '../components/kit'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'
import { useStore } from '../lib/store'
import { cx } from '../lib/ui'
import { giveStyle, hasStyle, noteFrom, takeStyle } from './editor'
import { INSERTS } from './inserts'
import { useLive } from './live'

const BLOCKS = ['Text', 'Heading', 'Smaller heading', 'Smallest heading', 'List', 'Numbered list', 'To-dos', 'Quote', 'Code'].map((n) => INSERTS.find((i) => i.name === n)!)
const nameOf = (e: Editor) => (e.isActive('heading', { level: 1 }) ? 'Heading' : e.isActive('heading', { level: 2 }) ? 'Smaller heading' : e.isActive('heading', { level: 3 }) ? 'Smallest heading' : e.isActive('taskList') ? 'To-dos' : e.isActive('orderedList') ? 'Numbered list' : e.isActive('bulletList') ? 'List' : e.isActive('blockquote') ? 'Quote' : 'Text')

/** Sets part of a style and keeps the rest. */
function restyle(e: Editor, next: Record<string, string | null>) {
  const attrs = { ...e.getAttributes('textStyle'), ...next }
  const chain = e.chain().focus()
  if (Object.values(attrs).some(Boolean)) chain.setMark('textStyle', attrs).run()
  else chain.unsetMark('textStyle').run()
}

/** True once the writing goes on elsewhere, so a bar can go. It stays for its own menus. */
function useAway(editor: Editor, bar: React.RefObject<HTMLElement | null>) {
  const [away, setAway] = useState(false)
  useEffect(() => {
    const see = () => setTimeout(() => { const at = document.activeElement; setAway(!editor.isDestroyed && !editor.view.hasFocus() && !bar.current?.contains(at) && !at?.closest('[data-slot]') && at !== document.body) }, 0)
    editor.on('focus', see); editor.on('blur', see)
    return () => { editor.off('focus', see); editor.off('blur', see) }
  }, [editor])
  return away
}

export function Bubble({ editor }: { editor: Editor }) {
  const live = useLive()
  const [linking, setLinking] = useState(false)
  const bar = useRef<HTMLDivElement>(null)
  const away = useAway(editor, bar)
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({ name: nameOf(e), bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), strike: e.isActive('strike'), code: e.isActive('code'), sub: e.isActive('subscript'), sup: e.isActive('superscript'), link: e.isActive('link'), href: e.getAttributes('link').href as string | undefined, style: e.getAttributes('textStyle') as Record<string, string | null>, align: (e.getAttributes('paragraph').align ?? e.getAttributes('heading').align ?? null) as string | null, from: e.state.selection.from, to: e.state.selection.to }),
  })
  useEffect(() => setLinking(false), [s.from, s.to])
  const align = (v: string | null) => { for (const t of ['paragraph', 'heading']) editor.commands.updateAttributes(t, { align: v }) }
  return (
    <BubbleMenu
      editor={editor} updateDelay={60}
      shouldShow={({ editor: e, state }) => e.isEditable && !state.selection.empty && !(state.selection instanceof NodeSelection) && !(state.selection instanceof CellSelection) && !e.isActive('codeBlock') && !live.aim.get() && state.doc.textBetween(state.selection.from, state.selection.to).length > 0}
      options={{ placement: 'top', offset: 9, flip: { padding: 60 }, shift: { padding: 8 }, strategy: 'fixed' }} appendTo={() => document.body}
      className="z-40 font-sans"
    >
      <div ref={bar} className={cx('bar', away && '!hidden')} onMouseDown={(e) => { if (!(e.target as Element).closest('input')) e.preventDefault() }}>
        {linking ? <LinkField href={s.href} done={(href) => { setLinking(false); if (href === undefined) editor.commands.focus(); else if (!href) editor.chain().focus().extendMarkRange('link').unsetLink().run(); else editor.chain().focus().extendMarkRange('link').setLink({ href: /^(https?:|mailto:|\/|#)/.test(href) ? href : href.includes('@') ? `mailto:${href}` : `https://${href}` }).run() }} /> : <>
          <Menu width={210} trigger={<button className="tool !px-2.5">{s.name}<ChevronDown className="!size-3.5" /></button>}>{BLOCKS.map((b) => <Item key={b.name} icon={b.icon} keys={b.keys} on={b.name === s.name} onClick={() => b.run(editor, live)}>{b.name}</Item>)}</Menu>
          <span className="gap" />
          <Tool label="Bold" keys="Ctrl+B" on={s.bold} onClick={() => editor.chain().focus().toggleBold().run()}><Bold /></Tool>
          <Tool label="Italic" keys="Ctrl+I" on={s.italic} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic /></Tool>
          <Tool label="Underline" keys="Ctrl+U" on={s.underline} onClick={() => editor.chain().focus().toggleUnderline().run()}><Underline /></Tool>
          <Looks editor={editor} style={s.style} />
          <Tool label="Link" on={s.link} onClick={() => setLinking(true)}><Link2 /></Tool>
          <span className="gap" />
          <Tool label="Arrow: drag it to a picture, or click" keys="Ctrl+Alt+A" onPointerDown={(e) => {
            if (e.button) return
            e.preventDefault()
            const { from, to, $from, $to } = editor.state.selection
            const end = $from.sameParent($to) ? to : $from.end()
            live.aim.set({ start: { kind: 'words', from, to: end }, held: true, at: { x: e.clientX, y: e.clientY } })
          }}><ArrowSign /></Tool>
          <Tool label="Comment, or ask an agent" keys="Ctrl+Alt+M" onClick={() => noteFrom(live, editor)}><MessageSquarePlus /></Tool>
          <Menu align="end" width={230} trigger={<button className="tool" aria-label="More"><Ellipsis /></button>}>
            <Item icon={<Strikethrough />} on={s.strike} keys="Ctrl+Shift+S" onClick={() => editor.chain().focus().toggleStrike().run()}>Struck out</Item>
            <Item icon={<Code />} on={s.code} keys="Ctrl+E" onClick={() => editor.chain().focus().toggleCode().run()}>Code</Item>
            <Item icon={<Superscript />} on={s.sup} onClick={() => editor.chain().focus().toggleSuperscript().run()}>Raised</Item>
            <Item icon={<Subscript />} on={s.sub} onClick={() => editor.chain().focus().toggleSubscript().run()}>Lowered</Item>
            <Rule />
            <Item icon={<AlignLeft />} on={!s.align} onClick={() => align(null)}>To the left</Item>
            <Item icon={<AlignCenter />} on={s.align === 'center'} onClick={() => align('center')}>In the middle</Item>
            <Item icon={<AlignRight />} on={s.align === 'right'} onClick={() => align('right')}>To the right</Item>
            <Rule />
            <Item icon={<Paintbrush />} keys="Ctrl+Alt+C" onClick={() => { takeStyle(editor); toast('Style taken. Select other words and press Ctrl+Alt+V.') }}>Take this style</Item>
            <Item icon={<Paintbrush />} keys="Ctrl+Alt+V" disabled={!hasStyle()} onClick={() => giveStyle(editor)}>Use the taken style</Item>
            <Item icon={<RemoveFormatting />} keys="Ctrl+\" onClick={() => editor.chain().focus().unsetMark('textStyle').unsetBold().unsetItalic().unsetUnderline().unsetStrike().unsetCode().run()}>Clear the style</Item>
          </Menu>
        </>}
      </div>
    </BubbleMenu>
  )
}

function LinkField({ href, done }: { href?: string; done: (href?: string) => void }) {
  const [v, setV] = useState(href ?? '')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { input.current?.focus() }, [])
  return <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); done(v.trim()) }}>
    <input ref={input} className="h-8 w-64 bg-transparent px-2 outline-none" placeholder="Paste or type an address" aria-label="Address" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); done() } }} />
    <button className="tool">Save</button>
    {href && <button type="button" className="tool" aria-label="Remove the link" onClick={() => done('')}><Trash2 /></button>}
    <button type="button" className="tool" aria-label="Cancel" onClick={() => done()}><X /></button>
  </form>
}

const SIZE = { sm: 'Small', lg: 'Large', xl: 'Larger', '2xl': 'Huge' } as const
const Part = ({ name, children }: { name: string; children: ReactNode }) => <div><div className="mb-1.5 text-[13px] text-faint">{name}</div><div className="flex flex-wrap items-center gap-1">{children}</div></div>
/** Color, highlight, size and typeface together: one place for how words look. */
function Looks({ editor, style }: { editor: Editor; style: Record<string, string | null> }) {
  const [hex, setHex] = useState('')
  const named = (c?: string | null) => !!c && /^[a-z]+$/.test(c)
  const sw = 'grid size-8 place-items-center rounded-lg hover:bg-hover aria-pressed:ring-2 aria-pressed:ring-ink aria-pressed:ring-inset'
  return (
    <Popover>
      <PopoverTrigger render={<button className="tool !px-2" aria-label="Color, size and typeface"><Baseline style={{ color: style.color ? (named(style.color) ? `var(--t-${style.color})` : style.color) : undefined }} /><ChevronDown className="!size-3.5" /></button>} />
      <PopoverContent sideOffset={8} initialFocus={false} finalFocus={false} className="w-[326px] gap-3.5 rounded-xl p-3.5 shadow-(--shade) ring-line" onMouseDown={(e) => { if (!(e.target as Element).closest('input')) e.preventDefault() }}>
        <Part name="Color">
          <button className={sw} aria-label="Plain" aria-pressed={!style.color} onClick={() => restyle(editor, { color: null })}><b className="text-[17px]">A</b></button>
          {COLORS.map((c) => <button key={c} className={sw} aria-label={c} aria-pressed={style.color === c} onClick={() => restyle(editor, { color: c })}><b className="text-[17px]" style={{ color: `var(--t-${c})` }}>A</b></button>)}
        </Part>
        <Part name="Highlight">
          <button className={sw} aria-label="None" aria-pressed={!style.bg} onClick={() => restyle(editor, { bg: null })}><X className="size-4 text-faint" /></button>
          {HIGHLIGHTS.filter((h) => h !== 'gray').map((c) => <button key={c} className={sw} aria-label={c} aria-pressed={style.bg === c} onClick={() => restyle(editor, { bg: c })}><i className="size-5 rounded-[5px]" style={{ background: `var(--b-${c})` }} /></button>)}
        </Part>
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); const v = `#${hex.replace(/^#/, '')}`; if (/^#([\da-f]{3}|[\da-f]{6})$/i.test(v)) restyle(editor, { color: v }) }}>
          <input type="color" aria-label="Pick any color" className="size-8 flex-none cursor-pointer rounded-lg border border-line-strong bg-transparent p-1" value={/^#[\da-f]{6}$/i.test(style.color ?? '') ? style.color! : '#d93422'} onChange={(e) => { setHex(e.target.value); restyle(editor, { color: e.target.value }) }} />
          <input className="field !h-8" placeholder="Any color, like #0a7d55" aria-label="Color code" value={hex} onChange={(e) => setHex(e.target.value)} />
        </form>
        <Part name="Size">
          <button className="tool" aria-pressed={!style.size} onClick={() => restyle(editor, { size: null })}>Normal</button>
          {SIZES.map((z) => <button key={z} className="tool" aria-pressed={style.size === z} onClick={() => restyle(editor, { size: z })}>{SIZE[z]}</button>)}
        </Part>
        <Part name="Typeface">
          <button className="tool" aria-pressed={!style.font} onClick={() => restyle(editor, { font: null })}>The page’s</button>
          {FONTS.map((f) => <button key={f} className="tool" aria-pressed={style.font === f} onClick={() => restyle(editor, { font: f })} style={{ fontFamily: `var(--font-${f})` }}>{{ sans: 'Plain', serif: 'Serif', mono: 'Mono' }[f]}</button>)}
        </Part>
      </PopoverContent>
    </Popover>
  )
}

/** While in a table: its rows and columns. */
export function TableBar({ editor }: { editor: Editor }) {
  const live = useLive()
  const bar = useRef<HTMLDivElement>(null)
  const away = useAway(editor, bar)
  const many = useEditorState({ editor, selector: ({ editor: e }) => e.state.selection instanceof CellSelection })
  const [open, setOpen] = useState(false)
  const c = () => editor.chain().focus()
  const tint = (bg: string | null) => { setOpen(false); c().setCellAttribute('bg', bg).run() }
  const cell = (align: string | null) => { setOpen(false); c().setCellAttribute('align', align).run() }
  return (
    <BubbleMenu
      editor={editor} pluginKey="tableBar" updateDelay={80}
      shouldShow={({ editor: e, state, view }) => e.isEditable && (view.hasFocus() || !!document.activeElement?.closest('[data-slot]')) && e.isActive('table') && !live.aim.get() && (state.selection.empty || state.selection instanceof CellSelection)}
      getReferencedVirtualElement={() => {
        const { $from } = editor.state.selection
        for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'table') { const el = editor.view.nodeDOM($from.before(d)) as HTMLElement | null; if (el) return { getBoundingClientRect: () => (el.querySelector('table') ?? el).getBoundingClientRect() } }
        return null
      }}
      options={{ placement: 'top-start', offset: 8, flip: false, shift: { padding: 8 }, strategy: 'fixed' }} appendTo={() => document.body} className="z-30 font-sans"
    >
      <div ref={bar} className={cx('bar', away && '!hidden')} onMouseDown={(e) => e.preventDefault()}>
        <button className="tool" onClick={() => c().addRowAfter().run()}><Plus />Row</button>
        <button className="tool" onClick={() => c().addColumnAfter().run()}><Plus />Column</button>
        <Menu width={210} open={open} onOpenChange={setOpen} trigger={<button className="tool" aria-label="More for this table"><Ellipsis /></button>}>
          <Item onClick={() => c().addRowBefore().run()}>Row above</Item>
          <Item onClick={() => c().addColumnBefore().run()}>Column to the left</Item>
          <Item onClick={() => c().toggleHeaderRow().run()}>First row as heads</Item>
          <Item onClick={() => c().toggleHeaderColumn().run()}>First column as heads</Item>
          <Item onClick={() => c().mergeOrSplit().run()}>{many ? 'Join these cells' : 'Split this cell'}</Item>
          <Rule />
          <div className="flex gap-0.5 px-1 py-1">{[null, 'yellow', 'green', 'blue', 'red', 'gray'].map((b) => <button key={b ?? 'none'} className="tool !min-w-7 !px-1" aria-label={b ?? 'No color'} onClick={() => tint(b)}>{b ? <i className="size-4.5 rounded" style={{ background: `var(--b-${b})` }} /> : <X />}</button>)}</div>
          <div className="flex gap-0.5 px-1 pb-1">{([[null, AlignLeft, 'Left'], ['center', AlignCenter, 'Middle'], ['right', AlignRight, 'Right']] as const).map(([v, I, l]) => <button key={l} className="tool" aria-label={l} onClick={() => cell(v)}><I /></button>)}</div>
          <Rule />
          <Item danger onClick={() => c().deleteRow().run()}>Delete row</Item>
          <Item danger onClick={() => c().deleteColumn().run()}>Delete column</Item>
          <Item danger onClick={() => c().deleteTable().run()}>Delete table</Item>
        </Menu>
      </div>
    </BubbleMenu>
  )
}
export { TableMap }

const DOCK = ['Picture', 'Chart', 'Diagram', 'Table', 'Open question']
export function Dock({ editor }: { editor: Editor }) {
  const live = useLive()
  const aim = useStore(live.aim)
  if (aim) return null
  return (
    <div className="bar no-print fixed bottom-5 left-1/2 z-20 -translate-x-1/2 md:left-[calc(50%+136px)]" role="toolbar" aria-label="Add to the page" onMouseDown={(e) => e.preventDefault()}>
      <Tool label="Arrow between words and a picture" keys="Ctrl+Alt+A" className="!px-2.5 !text-ink" onClick={() => { const { empty, from, to, $from, $to } = editor.state.selection; live.aim.set({ start: !empty && $from.sameParent($to) && $from.parent.isTextblock ? { kind: 'words', from, to } : null }) }}><ArrowSign />Arrow</Tool>
      <span className="gap" />
      {DOCK.map((n) => { const i = INSERTS.find((x) => x.name === n)!; return <Tool key={n} label={n} onClick={() => i.run(editor, live)}>{i.icon}</Tool> })}
      <Menu side="top" align="end" width={250} trigger={<button className="tool" aria-label="Everything else"><Plus /></button>}>
        {(['Text', 'Say', 'Arrange', 'Show'] as const).map((g, n) => <div key={g}>{n > 0 && <Rule />}{INSERTS.filter((i) => i.group === g && !DOCK.includes(i.name) && i.name !== 'Arrow' && i.name !== 'Text').map((i) => <Item key={i.name} icon={i.icon} keys={i.keys} onClick={() => i.run(editor, live)}>{i.name}</Item>)}</div>)}
      </Menu>
    </div>
  )
}
export { cx }
