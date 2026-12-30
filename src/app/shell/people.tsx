import { ArrowRightLeft, Mail, MoreHorizontal, Shield, ShieldOff, UserMinus, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import type { Invite, Listed, Role } from '../../worker/accounts'
import { Item, Menu, Rule } from '../components/kit'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog'
import { team } from '../lib/api'
import { initials, tint } from '../lib/me'
import { useShelf } from '../lib/shelf'
import { copy, panel, sorry } from '../lib/ui'
import { CopyLine } from './connect'

const joinLink = (code: string) => `${location.origin}/join/${code}`
const days = (until: number) => { const d = Math.max(1, Math.round((until - Date.now()) / 864e5)); return `${d} day${d > 1 ? 's' : ''} left` }
export const line = 'flex min-h-13 items-center gap-3 border-t border-line py-2 first:border-0'

/** A link that was just made, ready to send. */
export interface Made { link: string; email: string; subject: string; words: string }

/** Subject and first line of the email for an invite. */
export type Words = [subject: string, text: string]
export const wordsFor = (company: string): Words => [`Join ${company}`, `Our documents at ${company} are here. Come in with this link:`]

/** Asks for an email, answers with a link to send. `children` go between the two. */
export function InviteForm({ ask, made, setMade, words, children }: { ask: (email: string) => Promise<string>; made: Made | null; setMade: (m: Made | null) => void; words: Words; children?: ReactNode }) {
  const [email, setEmail] = useState('')
  async function send(e: React.FormEvent) {
    e.preventDefault()
    const to = email.trim()
    try { setMade({ link: await ask(to), email: to, subject: words[0], words: words[1] }); setEmail('') } catch (e) { sorry(e) }
  }
  return (
    <>
      <form className="mt-5 flex flex-wrap gap-2" onSubmit={send}>
        <input className="field !w-auto min-w-[200px] flex-1" type="email" autoFocus autoComplete="off" placeholder="Email of the person to invite" aria-label="Email of the person to invite" value={email} onChange={(e) => setEmail(e.target.value)} />
        {children}
        <button className="main-button h-9" disabled={!email.trim()}>Make a link</button>
      </form>
      {made && (
        <div className="mt-3" role="status">
          <p className="mb-2 text-soft">Send this to <b className="font-semibold text-ink">{made.email}</b>. It works once, for a week.</p>
          <CopyLine text={made.link} said="Link copied" />
          <a className="plain-button mt-2" href={`mailto:${encodeURIComponent(made.email)}?subject=${encodeURIComponent(made.subject)}&body=${encodeURIComponent(`${made.words}\n${made.link}\n\nThe link works once, for a week.`)}`}><Mail />Write the email</a>
        </div>
      )}
    </>
  )
}
export const Face = ({ name }: { name: string }) => <span className="grid size-8 flex-none place-items-center rounded-full text-[13px] font-bold text-white" style={{ background: tint(name) }} aria-hidden>{initials(name)}</span>
export const Who = ({ name, under, you }: { name: string; under: ReactNode; you: boolean }) => <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{name}{you && <span className="font-normal text-faint"> (you)</span>}</span><span className="block truncate text-[13px] text-faint">{under}</span></span>

/** Asked before something that can't be taken back. */
export function Sure({ children, act, go, stop }: { children: ReactNode; act: string; go: () => void; stop: () => void }) {
  return (
    <div className="mb-2 rounded-lg bg-sunk p-3 ring-1 ring-line ring-inset" role="alertdialog" aria-label={`${act}?`}>
      <p>{children}</p>
      <div className="mt-2.5 flex gap-2"><button autoFocus className="main-button" onClick={go}>{act}</button><button className="tool !px-3" onClick={stop}>Cancel</button></div>
    </div>
  )
}
/** Links nobody has used yet. `to` says what one is for, where there is more than one kind. */
export function Waiting<T extends Invite>({ invites, take, to }: { invites: T[]; take: (i: T) => void; to?: (i: T) => string }) {
  if (!invites.length) return null
  return (
    <div className="mt-4">
      <h3 className="mb-1 font-semibold">Invited, not here yet</h3>
      {invites.map((i) => (
        <div key={i.code} className={line}>
          <span className="min-w-0 flex-1"><span className="block truncate">{i.email}</span><span className="block text-[13px] text-faint">{to && `${to(i)} · `}{days(i.until)}</span></span>
          <button className="plain-button" onClick={() => void copy(joinLink(i.code), 'Link copied')}>Copy link</button>
          <button className="tool" aria-label={`Take back the invite for ${i.email}`} onClick={() => take(i)}><X /></button>
        </div>
      ))}
    </div>
  )
}
/** Who is in a company, for its owner and admins. In the window People, and in the admin's panel. */
export function Team({ slug, name, role, stamp, changed }: { slug: string; name: string; role: Role; stamp?: number; changed?: () => void }) {
  const { me } = useShelf()
  const at = useMemo(() => team(slug), [slug])
  const [list, setList] = useState<{ people: Listed[]; invites: Invite[] } | null>(null)
  const [made, setMade] = useState<Made | null>(null)
  const [ask, setAsk] = useState<{ p: Listed; what: 'remove' | 'hand' } | null>(null)
  const load = useCallback(() => { at.list().then(setList, sorry) }, [at])
  useEffect(load, [load, stamp, made])
  const act = (f: Promise<unknown>, said?: string) => { setAsk(null); f.then(() => { if (said) toast.success(said); load(); changed?.() }, sorry) }
  return (
    <>
      <InviteForm ask={at.invite} made={made} setMade={setMade} words={wordsFor(name)} />
      <div className="mt-5">
        {list?.people.map((p) => (
          <div key={p.id} className={line}>
            <Face name={p.name} /><Who name={p.name} under={p.email} you={p.id === me.id} />
            {p.role !== 'member' && <span className="text-[13px] text-soft">{p.role === 'owner' ? 'Owner' : 'Admin'}</span>}
            {p.role === 'owner' || p.id === me.id ? <span className="size-8 flex-none" /> : (
              <Menu align="end" width={230} trigger={<button className="tool" aria-label={`More for ${p.name}`}><MoreHorizontal /></button>}>
                <Item icon={p.role === 'admin' ? <ShieldOff /> : <Shield />} onClick={() => act(at.setRole(p.id, p.role === 'admin' ? 'member' : 'admin'))}>{p.role === 'admin' ? 'Take admin away' : 'Make an admin'}</Item>
                {role === 'owner' && <Item icon={<ArrowRightLeft />} onClick={() => setAsk({ p, what: 'hand' })}>Hand the company over</Item>}
                <Rule />
                <Item icon={<UserMinus />} danger onClick={() => setAsk({ p, what: 'remove' })}>Remove</Item>
              </Menu>
            )}
          </div>
        ))}
      </div>
      {ask?.what === 'remove' && <Sure act="Remove" stop={() => setAsk(null)} go={() => act(at.remove(ask.p.id), `${ask.p.name} is removed`)}>Remove <b className="font-semibold">{ask.p.name}</b> from {name}? They and their agents can’t come in any more. What they wrote stays.</Sure>}
      {ask?.what === 'hand' && <Sure act="Hand it over" stop={() => setAsk(null)} go={() => act(at.setRole(ask.p.id, 'owner'), `${ask.p.name} owns ${name} now`)}>Make <b className="font-semibold">{ask.p.name}</b> the owner of {name}? You stay as an admin. Only they can give it back.</Sure>}
      <Waiting invites={list?.invites ?? []} take={(i) => { if (made?.email === i.email) setMade(null); act(at.uninvite(i.code)) }} />
    </>
  )
}

/** The window from the list on the left. Only the company's owner and admins get here. */
export function People() {
  const { place, peopleAt } = useShelf()
  return (
    <Dialog open onOpenChange={() => panel.set(null)}>
      <DialogContent className="max-h-[90dvh] gap-0 overflow-y-auto p-6 sm:max-w-[560px]">
        <DialogTitle className="text-xl font-bold tracking-tight">People in {place.name}</DialogTitle>
        <DialogDescription className="mt-1.5 text-[14px] text-soft">Everyone here can read and change every page of this company.</DialogDescription>
        <Team {...place} stamp={peopleAt} />
      </DialogContent>
    </Dialog>
  )
}
