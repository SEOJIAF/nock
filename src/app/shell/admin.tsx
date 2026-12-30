/** The panel at /admin: everyone's accounts, and the companies. Only the site's one admin gets here. Nobody's documents are in it. */
import { ArrowLeft, Check, ChevronDown, KeyRound, Menu as Lines, MoreHorizontal, Plus, UserMinus, Users } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import type { Known, Site } from '../../worker/accounts'
import { Item, Menu, Rule } from '../components/kit'
import { api, team } from '../lib/api'
import { go, usePath, useShelf } from '../lib/shelf'
import { useStore } from '../lib/store'
import { cx, drawer, sorry } from '../lib/ui'
import { Face, InviteForm, line, Sure, Team, Waiting, Who, wordsFor, type Made, type Words } from './people'
import { column } from './sidebar'

type Firm = Site['companies'][number]
/** The admin may invite into the companies they own or are an admin of, nowhere else. */
const runs = (c: Firm) => c.role === 'owner' || c.role === 'admin'
const inside = (site: Site, slug: string) => site.people.flatMap((p) => p.companies.filter((c) => c.slug === slug).map((c) => ({ ...p, role: c.role })))
const ALONE: Words = ['Your invite to Nock', 'Make your account here, then start your own company:']

const Head = ({ title, about, children }: { title: string; about: ReactNode; children?: ReactNode }) => (
  <header className="flex flex-wrap items-start justify-between gap-4">
    <div className="min-w-0"><h1 className="text-[34px] leading-tight font-bold tracking-[-.025em] break-words">{title}</h1><p className="mt-1.5 max-w-[56ch] text-[16px] text-soft">{about}</p></div>
    {children}
  </header>
)

function Everyone({ site, load }: { site: Site; load: () => Promise<unknown> }) {
  const { me } = useShelf()
  const [made, setMade] = useState<Made | null>(null)
  const [into, setInto] = useState('')
  const [going, setGoing] = useState<Known | null>(null)
  const mine = site.companies.filter(runs)
  const target = mine.find((c) => c.slug === into)
  const lost = going?.companies.filter((c) => c.alone).map((c) => c.name) ?? []
  useEffect(() => { if (made) void load() }, [made, load])
  return (
    <>
      <Head title="People" about="Everyone with an account here. Invite someone to start a company of their own, or into one of yours." />
      <InviteForm ask={(email) => (target ? team(target.slug).invite(email) : api.inviteAccount(email))} made={made} setMade={setMade} words={target ? wordsFor(target.name) : ALONE}>
        <Menu align="end" width={250} trigger={<button type="button" className="plain-button !h-9 max-w-full" aria-label="What the invite is for"><span className="truncate">{target ? `Joins ${target.name}` : 'Starts their own company'}</span><ChevronDown /></button>}>
          <Item icon={!target && <Check />} onClick={() => setInto('')}>Starts their own company</Item>
          {mine.length > 0 && <Rule />}
          {mine.map((c) => <Item key={c.slug} icon={target === c && <Check />} onClick={() => setInto(c.slug)}>Joins {c.name}</Item>)}
        </Menu>
      </InviteForm>
      <div className="mt-6">
        {site.people.map((p) => (
          <div key={p.id} className={line}>
            <Face name={p.name} /><Who name={p.name} under={<>{p.email}<span className="sm:hidden">{p.companies.map((c) => ` · ${c.name}`)}</span></>} you={p.id === me.id} />
            <span className="hidden w-[38%] truncate text-soft sm:block">{p.companies.map((c) => c.name).join(', ') || <span className="text-faint">No company yet</span>}</span>
            {p.admin ? <span className="size-8 flex-none" /> : (
              <Menu align="end" width={230} trigger={<button className="tool" aria-label={`More for ${p.name}`}><MoreHorizontal /></button>}>
                <Item icon={<KeyRound />} onClick={() => { api.passwordLink(p.id).then((link) => setMade({ link, email: p.email, subject: 'Your new password for Nock', words: 'Choose a new password here:' }), sorry) }}>New password link</Item>
                <Rule />
                <Item icon={<UserMinus />} danger onClick={() => setGoing(p)}>Remove the account</Item>
              </Menu>
            )}
          </div>
        ))}
      </div>
      {going && <Sure act="Remove" stop={() => setGoing(null)} go={() => { const p = going; setGoing(null); api.removeAccount(p.id).then(() => { toast.success(`${p.name} is removed`); load() }, sorry) }}>
        Remove <b className="font-semibold">{going.name}</b> from the whole site?{lost.length > 0 && <> Nobody else is in <b className="font-semibold">{lost.join(', ')}</b>, so {lost.length > 1 ? 'those companies and their documents are' : 'that company and its documents are'} deleted for good.</>}{going.companies.length > lost.length && ' What they wrote in shared companies stays.'}
      </Sure>}
      <Waiting
        invites={site.invites} to={(i) => (i.into ? `Joins ${site.companies.find((c) => c.slug === i.into)?.name}` : 'Starts their own company')}
        take={(i) => { if (made?.email === i.email) setMade(null); (i.into ? team(i.into).uninvite(i.code) : api.uninviteAccount(i.code)).then(load, sorry) }}
      />
    </>
  )
}

function Start({ load }: { load: () => Promise<unknown> }) {
  const [name, setName] = useState('')
  const [emails, setEmails] = useState('')
  const [busy, setBusy] = useState(false)
  async function send(e: React.FormEvent) {
    e.preventDefault()
    const list = emails.split(/[\s,;]+/).filter(Boolean)
    setBusy(true)
    try {
      const slug = await api.found(name, list)
      await load()
      go(`/admin/${slug}`)
      toast.success(list.length ? `${name.trim()} is ready. Now send each person their link.` : `${name.trim()} is ready`)
    } catch (e) { sorry(e); setBusy(false) }
  }
  return (
    <>
      <Head title="New company" about="It gets its own documents, pictures and people. Nobody from your other companies can see it." />
      <form className="mt-7 grid max-w-[460px] gap-5" onSubmit={send}>
        <label className="grid gap-1.5 font-semibold">Name<input className="field font-normal" autoFocus autoComplete="off" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="grid gap-1.5 font-semibold"><span>People to invite <span className="font-normal text-faint">if you know them already, one email on each line</span></span><textarea className="field font-normal" rows={4} spellCheck={false} value={emails} onChange={(e) => setEmails(e.target.value)} /></label>
        <button className="main-button justify-self-start" disabled={!name.trim() || busy}>Start the company</button>
      </form>
    </>
  )
}

function Company({ site, firm, load }: { site: Site; firm: Firm; load: () => void }) {
  const people = inside(site, firm.slug)
  const owner = people.find((p) => p.role === 'owner')
  return (
    <>
      <Head title={firm.name} about={firm.role ? 'Only the people below can read and change its pages.' : `${owner?.name ?? 'Somebody else'} owns this one. You see who is in it, but not its pages.`}>
        {firm.role && <a className="main-button" href={`/${firm.slug}`}>Open its pages</a>}
      </Head>
      {runs(firm) ? <Team {...firm} role={firm.role!} changed={load} /> : (
        <div className="mt-6">
          {people.map((p) => (
            <div key={p.id} className={line}>
              <Face name={p.name} /><Who name={p.name} under={p.email} you={false} />
              {p.role !== 'member' && <span className="text-[13px] text-soft">{p.role === 'owner' ? 'Owner' : 'Admin'}</span>}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

export function Admin() {
  const path = usePath()
  const show = useStore(drawer)
  const [site, setSite] = useState<Site | null>(null)
  const load = useCallback(() => api.site().then(setSite, sorry), [])
  useEffect(() => { void load(); addEventListener('focus', load); return () => removeEventListener('focus', load) }, [load])
  useEffect(() => { document.title = 'Admin' }, [])
  const slug = path.split('/')[2] ?? ''
  const firm = site?.companies.find((c) => c.slug === slug)
  const row = (c: Firm) => (
    <button key={c.slug} className={cx('side-row w-full text-left', c === firm && 'here')} aria-current={c === firm ? 'page' : undefined} onClick={() => go(`/admin/${c.slug}`)}>
      <span className="grid size-5 flex-none place-items-center rounded bg-ink text-[11px] font-bold text-page" aria-hidden>{c.name[0]?.toUpperCase()}</span>
      <span className="min-w-0 flex-1 truncate">{c.name}</span><span className="key pr-1">{inside(site!, c.slug).length}</span>
    </button>
  )
  const [mine, others] = [site?.companies.filter((c) => c.role) ?? [], site?.companies.filter((c) => !c.role) ?? []]
  const label = 'px-2 pt-5 pb-1.5 text-[13px] font-semibold text-faint'
  return (
    <div className="flex h-full">
      <nav aria-label="Admin" className={column(show)}>
        <p className="px-5 pt-[18px] pb-3 text-[15px] font-bold tracking-tight">Admin</p>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          <button className={cx('side-row w-full text-left', !slug && 'here')} aria-current={!slug ? 'page' : undefined} onClick={() => go('/admin')}><Users /><span className="flex-1">People</span>{site && <span className="key pr-1">{site.people.length}</span>}</button>
          <h2 className={label}>Your companies</h2>
          {mine.map(row)}
          <button className={cx('side-row w-full text-left', slug === 'new' && 'here')} aria-current={slug === 'new' ? 'page' : undefined} onClick={() => go('/admin/new')}><Plus /><span>New company</span></button>
          {others.length > 0 && <><h2 className={label}>Other people’s</h2>{others.map(row)}</>}
        </div>
        {mine.length > 0 && <div className="px-3 pb-3"><a className="side-row" href="/"><ArrowLeft /><span>Back to the pages</span></a></div>}
      </nav>
      {show && <button aria-label="Close the list" className="fixed inset-0 z-30 bg-black/35 md:hidden" onClick={() => drawer.set(false)} />}
      <main id="main" className="relative min-w-0 flex-1 overflow-y-auto overscroll-contain" data-scroll>
        <button className="tool fixed left-2 top-2 z-20 md:!hidden" aria-label="Open the list" onClick={() => drawer.set(true)}><Lines /></button>
        <div className="mx-auto max-w-[760px] px-6 pt-[11vh] pb-24 sm:px-10">
          {slug === 'new' ? <Start load={load} /> : !site ? null : firm ? <Company key={firm.slug} site={site} firm={firm} load={load} /> : slug ? <Head title="No such company" about="It may have been deleted." /> : <Everyone site={site} load={load} />}
        </div>
      </main>
    </div>
  )
}
