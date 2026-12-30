import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog'
import { useShelf } from '../lib/shelf'
import { copy, panel } from '../lib/ui'

export function CopyLine({ text, said }: { text: string; said?: string }) {
  const [done, setDone] = useState(false)
  return (
    <div className="flex items-start gap-1 rounded-lg bg-sunk py-1 pl-3 pr-1 ring-1 ring-line ring-inset">
      <code className="min-w-0 flex-1 self-center py-1 font-mono text-[12.5px] leading-[1.55] break-all">{text}</code>
      <button className="tool" aria-label="Copy" onClick={() => { void copy(text, said); setDone(true); setTimeout(() => setDone(false), 1500) }}>{done ? <Check /> : <Copy />}</button>
    </div>
  )
}

export const guideLink = (key: string) => `${location.origin}/agents.md?key=${key}`

export function Connect() {
  const { agentKey, me, place } = useShelf()
  return (
    <Dialog open onOpenChange={() => panel.set(null)}>
      <DialogContent className="gap-0 p-6 sm:max-w-[560px]">
        <DialogTitle className="text-xl font-bold tracking-tight">Connect an agent</DialogTitle>
        <DialogDescription className="mt-1.5 text-[14px] text-soft">It can read every page of {place.name}, clean up text, add pictures and draw arrows. You see each change and can undo it.</DialogDescription>
        <h3 className="mt-6 font-semibold">Any agent, right now</h3>
        <p className="mt-0.5 mb-2 text-soft">Paste this into the chat. The link explains everything to it.</p>
        <CopyLine text={`The documents of ${place.name} are at ${guideLink(agentKey)} – read that first, then help me with them.`} said="Copied. Paste it to your agent." />
        <h3 className="mt-6 font-semibold">Claude Code, for good</h3>
        <p className="mt-0.5 mb-2 text-soft">Run this once in a terminal. After that just say “clean up the pricing page”.</p>
        <CopyLine text={`claude mcp add --scope user --transport http nock-${place.slug} ${location.origin}/mcp --header "Authorization: Bearer ${agentKey}"`} said="Copied. Run it in a terminal." />
        <p className="mt-5 text-[13px] text-faint">The key is yours and works for {place.name} only. Changes show as “Claude for {me.name}”. Don’t share it. Make a new one in Settings if it gets out.</p>
      </DialogContent>
    </Dialog>
  )
}
