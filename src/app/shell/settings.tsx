import { LogOut, Monitor, Moon, Sun } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogTitle } from '../components/ui/dialog'
import { api } from '../lib/api'
import { look, type Look } from '../lib/look'
import { getShelf, setShelf, useShelf } from '../lib/shelf'
import { useStore } from '../lib/store'
import { cx, panel, sorry } from '../lib/ui'
import { CopyLine } from './connect'

const Row = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <div className="grid gap-x-6 gap-y-2 border-t border-line py-4 first:border-0 first:pt-0 sm:grid-cols-[150px_1fr]">
    <div><div className="font-semibold sm:leading-9">{label}</div>{hint && <p className="text-[13px] text-faint sm:-mt-1">{hint}</p>}</div>
    <div>{children}</div>
  </div>
)

export function Settings() {
  const { me, place: company, ...shelf } = useShelf()
  const mode = useStore(look)
  const [place, setPlace] = useState(company.name)
  const [name, setName] = useState(me.name)
  const [pass, setPass] = useState({ old: '', next: '' })
  const [sure, setSure] = useState(false)
  const [ending, setEnding] = useState<string | null>(null)

  async function change(e: React.FormEvent) {
    e.preventDefault()
    try {
      await api.password(pass.old, pass.next)
      toast.success('Password changed. You’re signed out everywhere else.')
      setPass({ old: '', next: '' })
    } catch (e) { sorry(e) }
  }
  function rename() {
    const next = name.trim()
    if (!next || next === me.name) { setName(me.name); return }
    setShelf({ me: { ...getShelf().me, name: next } })
    api.myName(next).catch(sorry)
  }
  return (
    <Dialog open onOpenChange={() => panel.set(null)}>
      <DialogContent className="max-h-[90dvh] gap-0 overflow-y-auto p-6 sm:max-w-[600px]">
        <DialogTitle className="mb-5 text-xl font-bold tracking-tight">Settings</DialogTitle>
        {!me.agent && <Row label="Your name" hint={me.email}><input className="field" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} aria-label="Your name" /></Row>}
        <Row label="Colors">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Colors">
            {([['light', 'Light', Sun], ['dark', 'Dark', Moon], ['system', 'Like my system', Monitor]] as [Look, string, any][]).map(([v, label, Icon]) => (
              <button key={v} role="radio" aria-checked={mode === v} onClick={() => look.set(v)} className={cx('plain-button', mode === v && 'border-ink ring-1 ring-ink')}><Icon />{label}</button>
            ))}
          </div>
        </Row>
        {!me.agent && <>
          <Row label="Password">
            <form onSubmit={change} className="flex flex-wrap gap-2">
              <input type="email" autoComplete="username" value={me.email} readOnly hidden />
              <input className="field min-w-0 flex-1 basis-36" type="password" autoComplete="current-password" placeholder="Present one" value={pass.old} onChange={(e) => setPass({ ...pass, old: e.target.value })} aria-label="Present password" />
              <input className="field min-w-0 flex-1 basis-36" type="password" autoComplete="new-password" placeholder="New one" value={pass.next} onChange={(e) => setPass({ ...pass, next: e.target.value })} aria-label="New password" />
              <button className="plain-button h-9" disabled={!pass.old || !pass.next}>Change</button>
            </form>
          </Row>
          <Row label="Agents’ key" hint={`Yours alone, for ${company.name}.`}>
            <CopyLine text={shelf.agentKey} said="Key copied" />
            {sure
              ? <div className="mt-2 flex flex-wrap items-center gap-2"><span className="text-soft">Your agents and links with the old key stop working.</span><button className="main-button" onClick={() => { setSure(false); api.newKey().then((agentKey) => { setShelf({ agentKey }); toast.success('New key made') }, sorry) }}>Make a new key</button><button className="tool" onClick={() => setSure(false)}>Cancel</button></div>
              : <button className="mt-1.5 text-[13px] text-soft underline decoration-line-strong underline-offset-3 hover:text-ink" onClick={() => setSure(true)}>Replace it with a new key</button>}
          </Row>
        </>}
        {company.role !== 'member' && <Row label="Company" hint={`Its address stays /${company.slug}.`}><input className="field" value={place} maxLength={40} onChange={(e) => setPlace(e.target.value)} onBlur={() => { const next = place.trim(); if (next && next !== company.name) { setShelf({ place: { ...company, name: next } }); api.rename(next).catch(sorry) } }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} aria-label="Name of the company" /></Row>}
        {!me.agent && (
          <div className="border-t border-line pt-4">
            <div className="flex flex-wrap gap-2">
              <button className="plain-button" onClick={() => void api.signOut()}><LogOut />Sign out</button>
              <button className="tool !px-3 text-(--t-red)" onClick={() => setEnding(ending === null ? '' : null)}>{company.role === 'owner' ? 'Delete this company' : 'Leave this company'}</button>
            </div>
            {ending !== null && (company.role === 'owner' ? (
              <form className="mt-3 rounded-lg bg-sunk p-3 ring-1 ring-line ring-inset" onSubmit={(e) => { e.preventDefault(); api.close(ending).catch(sorry) }}>
                <p>Every page and picture of <b className="font-semibold">{company.name}</b> goes, for everyone, for good. Type its name to go on.</p>
                <div className="mt-2.5 flex gap-2"><input autoFocus className="field min-w-0 flex-1" value={ending} onChange={(e) => setEnding(e.target.value)} aria-label="Name of the company to delete" /><button className="main-button h-9" disabled={ending.trim().toLowerCase() !== company.name.trim().toLowerCase()}>Delete</button></div>
              </form>
            ) : (
              <div className="mt-3 rounded-lg bg-sunk p-3 ring-1 ring-line ring-inset">
                <p>You need a new invite to come back to <b className="font-semibold">{company.name}</b>. What you wrote stays.</p>
                <button autoFocus className="main-button mt-2.5" onClick={() => { api.leaveCompany().catch(sorry) }}>Leave</button>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
