import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '../components/ui/popover'
import { Bot } from 'lucide-react'
import { useShelf } from '../lib/shelf'
import { copy, panel } from '../lib/ui'
import { guideLink } from '../shell/connect'
import { useLive, useMap } from './live'
import type { Note } from '@shared/types'

/** Ready-made asks. Each carries the address and the key, so any agent can start from nothing. */
export function ForAgent({ title }: { title: string }) {
  const live = useLive()
  const { agentKey } = useShelf()
  const notes = useMap<Note>(live.notes)
  const waiting = (Object.values(notes) as Note[]).filter((n) => n.agent && !n.done).length
  const [done, setDone] = useState('')
  const page = `${location.origin}/d/${live.id}.md?key=${agentKey}`
  const about = `Document: “${title || 'Untitled'}” ${page}\nHow to read and change it: ${guideLink(agentKey)}`
  const asks: [string, string, string][] = [
    ...(waiting ? [['Do the notes', `${waiting} left for it`, 'Do every note left for you in this document, then finish each one.'] as [string, string, string]] : []),
    ['Clean up the writing', 'Same meaning, reads better', 'Clean up the writing in this document. Follow “Cleaning up someone’s text” in the guide: keep my language, voice and facts, give it a clear structure, and point arrows at the pictures where the text talks about them.'],
    ['Add arrows to the pictures', 'Finds the spots by itself', 'Look at each picture in this document and draw arrows from the words that describe something to the exact spot in the picture. Short labels, at most four per picture. Look at the finished page once and fix what is off.'],
    ['Look for holes', 'Leaves notes, changes nothing', 'Read this document as a sceptical teammate. Leave notes for the team where something is missing, unclear or contradicts itself or another document. Don’t change the text.'],
    ['Build from it', 'Hands it over as a spec', 'Read this document and build what it describes. What is marked as an open question isn’t decided: ask me about it.'],
  ]
  const take = (name: string, ask: string) => { void copy(`${ask}\n\n${about}`, 'Copied. Paste it to your agent.'); setDone(name); setTimeout(() => setDone(''), 1600) }
  return (
    <Popover>
      <PopoverTrigger render={<button className="tool relative !px-2.5" />}><Bot /><span className="hidden sm:inline">For an agent</span>{waiting > 0 && <span className="absolute top-0.5 right-0.5 size-2 rounded-full bg-sign ring-2 ring-page" />}</PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-[330px] gap-0 rounded-xl p-1.5 shadow-(--shade) ring-line">
        <p className="px-2.5 pt-2 pb-2 text-[13px] text-faint">Copy one and paste it into Claude Code or any other agent.</p>
        {asks.map(([name, hint, ask]) => (
          <button key={name} className="group flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-hover" onClick={() => take(name, ask)}>
            <span className="min-w-0 flex-1"><span className="block font-medium">{name}</span><span className="block text-[13px] text-faint">{hint}</span></span>{done === name ? <Check className="size-4" /> : <Copy className="size-4 text-faint opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100" />}
          </button>
        ))}
        <div className="mx-2.5 my-1.5 h-px bg-line" />
        <button className="flex w-full items-center rounded-lg px-2.5 py-2 text-left hover:bg-hover" onClick={() => { void copy(page, 'Link for agents copied'); setDone('link') }}>Just the link</button>
        <button className="flex w-full items-center rounded-lg px-2.5 py-2 text-left hover:bg-hover" onClick={() => panel.set('connect')}>Connect Claude Code for good</button>
      </PopoverContent>
    </Popover>
  )
}
