/** Who is asking, and for which company. Every request passes here; nothing goes on without an account or an agent's key. */
import { Hono, type Context } from 'hono'
import type { Account, Accounts, Place, Said } from './accounts'
import { Desk, Refused } from './desk'
import { enterPage, joinPage, lostPage, newPage } from './door'
import type { Env, Who } from './env'
import { isEmail, tidyEmail } from './names'
import { holds, KEEP, makePass, openPass, type Kind } from './pass'
import { shell } from './shell'
import { welcome } from './welcome'

export type App = { Bindings: Env; Variables: { slug: string; account: Account; kind: Kind; desk: Desk; fresh: boolean } }
export type C = Context<App>

const COOKIE = 'nock'
const LAST = 'nock-at'
const AGENTS: [RegExp, string][] = [[/claude|anthropic/i, 'Claude'], [/codex|openai|gpt/i, 'Codex'], [/cursor/i, 'Cursor'], [/gemini|google/i, 'Gemini']]
export const wantsText = (r: Request) => { const a = r.headers.get('accept') ?? ''; return !a.includes('text/html') || a.includes('markdown') }

export const register = (env: Env) => env.Accounts.get(env.Accounts.idFromName('main')) as unknown as Accounts

// ——— a short memory, so not every request asks the register ———
type Seen = { account: Account; place: Place | null }
const memory = new Map<string, { seen: Seen | null; at: number }>()
let secret = ''
export const forget = () => memory.clear()
async function recall(env: Env, how: 'person' | 'member' | 'key', v: string, atMost: number): Promise<Seen | null> {
  const k = `${how} ${v}`
  const old = memory.get(k)
  if (old && Date.now() - old.at < atMost) return old.seen
  const reg = register(env)
  const account = how === 'person' ? await reg.account(v) : null
  const seen = how === 'person' ? account && { account, place: null } : await (how === 'key' ? reg.byKey(v) : reg.byMember(v))
  if (memory.size > 2000) memory.clear()
  memory.set(k, { seen, at: Date.now() })
  return seen
}
/** Looks again when the first answer is no: they may have joined a moment ago, in front of another copy of this Worker. */
async function find(env: Env, how: 'person' | 'member' | 'key', v: string, fits: (s: Seen) => boolean | Promise<boolean>): Promise<Seen | null> {
  for (const age of [10_000, 1000]) { const s = await recall(env, how, v, age); if (s && (await fits(s))) return s }
  return null
}

const from = (c: C) => c.req.header('cf-connecting-ip') ?? 'local'
const elsewhere = (c: C) => { const o = c.req.header('origin'); return !!o && o !== new URL(c.req.url).origin }
const cookie = (c: C, name: string) => new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(c.req.header('cookie') ?? '')?.[1]
const put = (c: C, name: string, v: string, age = KEEP) => c.header('Set-Cookie', `${name}=${v}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`, { append: true })
const stampOf = (kind: Kind, a: Account, place: Place | null) => (kind === 'p' ? String(a.person.round) : `${a.person.round}\n${place?.agentKey}`)
const passSecret = async (env: Env) => (secret ||= await register(env).secret())

async function letIn(c: C, person: string) {
  forget()
  const a = await register(c.env).account(person)
  if (a) put(c, COOKIE, await makePass(await passSecret(c.env), 'p', person, stampOf('p', a, null)))
}
/** An agent's browser got here with a key in the address. The next requests come without it. */
export async function remember(c: C) {
  const { place, who } = c.get('desk')
  if (who.agent) { if (c.get('fresh')) put(c, COOKIE, await makePass(await passSecret(c.env), 'k', place.id, stampOf('k', c.get('account'), place))) }
  else if (cookie(c, LAST) !== place.slug) put(c, LAST, place.slug)
}
async function signedIn(c: C): Promise<(Seen & { kind: Kind }) | null> {
  const pass = openPass(cookie(c, COOKIE))
  if (!pass) return null
  const key = await passSecret(c.env)
  const s = await find(c.env, pass.kind === 'p' ? 'person' : 'member', pass.id, (x) => holds(key, pass, stampOf(pass.kind, x.account, x.place)))
  return s && { ...s, kind: pass.kind }
}

export const gate = new Hono<App>()

// ——— coming in ———
gate.post('/enter', async (c) => {
  if (elsewhere(c)) return c.text('Not from there.', 403)
  const form = await c.req.formData()
  const asked = String(form.get('next') ?? '/')
  const next = /^\/(?![/\\])\S*$/.test(asked) ? asked : '/'
  const email = tidyEmail(form.get('email'))
  const answer = await register(c.env).enter(email, String(form.get('password') ?? ''), from(c))
  if (typeof answer === 'string') return c.html(enterPage({ next, email, wrong: answer }), answer === 'wait' ? 429 : 401)
  await letIn(c, answer.id)
  return c.redirect(next, 303)
})
gate.get('/join/:code', async (c) => {
  const link = await register(c.env).peek(c.req.param('code'))
  const me = await signedIn(c)
  return c.html(joinPage({ link, me: me?.kind === 'p' && me.account.person.email === link?.email }), link ? 200 : 404)
})
gate.post('/join/:code', async (c) => {
  if (elsewhere(c)) return c.text('Not from there.', 403)
  const reg = register(c.env)
  const code = c.req.param('code')
  const link = await reg.peek(code)
  if (!link) return c.html(joinPage({ link, me: false }), 404)
  const form = await c.req.formData()
  const [name, password] = [String(form.get('name') ?? ''), String(form.get('password') ?? '')]
  const seen = await signedIn(c)
  const me = seen?.kind === 'p' && seen.account.person.email === link.email
  let r: Said<{ id: string; slug: string }>
  if (link.known && link.kind !== 'setup' && link.kind !== 'password') {
    // The account is there already. Whoever made this invite must not get into it, so it takes its password.
    const who = me ? { id: seen!.account.person.id } : await reg.enter(link.email, password, from(c))
    r = typeof who === 'string' ? { ok: false, say: who === 'wait' ? 'Too many tries. Wait ten minutes and try again.' : 'That isn’t your password. Try again.' } : await reg.accept(code, who.id)
  } else r = await reg.join(code, name, password)
  if (!r.ok) { const now = await reg.peek(code); return c.html(joinPage({ link: now, me, name, wrong: r.say }), now ? 400 : 404) }
  await letIn(c, r.id)
  return c.redirect(`/${r.slug}`, 303)
})
gate.post('/leave', (c) => { if (elsewhere(c)) return c.text('Not from there.', 403); put(c, COOKIE, '', 0); return wantsText(c.req.raw) ? c.json(true) : c.redirect('/', 303) })

// ——— who ———
gate.use('*', async (c, next) => {
  const url = new URL(c.req.url)
  const slug = c.get('slug')
  const key = url.searchParams.get('key') ?? url.searchParams.get('password') ?? /^Bearer\s+(.+)$/i.exec(c.req.header('authorization') ?? '')?.[1]
  // Someone who is signed in and opens a link made for an agent stays who they are.
  let who = !key || !wantsText(c.req.raw) ? await signedIn(c) : null
  if (who && (!key || who.kind === 'p')) {
    // A page elsewhere must not be able to act with someone's pass.
    if (elsewhere(c) && (c.req.method !== 'GET' || c.req.header('upgrade'))) return c.text('Not from there.', 403)
  } else if (key) {
    const s = await find(c.env, 'key', key, () => true)
    who = s && { ...s, kind: 'k' }
    c.set('fresh', !!s)
  }
  if (!who) {
    if (wantsText(c.req.raw)) return c.text(`${key ? 'That key doesn’t work' : 'These documents need a key'}. Add ?key=… to the address, or send "Authorization: Bearer …". Whoever sent you here finds theirs under "Connect an agent".\n`, 401)
    const path = (slug ? `/${slug}` : '') + url.pathname + url.search.replace(/([?&])(key|password)=[^&]*&?/g, '$1').replace(/[?&]$/, '')
    return c.html(enterPage({ next: path, wrong: key ? 'key' : '', empty: await register(c.env).empty() }), 401)
  }
  const { account, kind } = who
  c.set('account', account)
  c.set('kind', kind)
  let place = who.place
  if (kind === 'p' && slug) place = account.places.find((p) => p.slug === slug) ?? (await find(c.env, 'person', account.person.id, (s) => s.account.places.some((p) => p.slug === slug)))?.account.places.find((p) => p.slug === slug) ?? null
  if (slug && place?.slug !== slug) {
    if (wantsText(c.req.raw)) return c.text(kind === 'k' ? `This key is for another company: ${url.origin}/${place?.slug}\n` : 'There is nothing here for you.\n', kind === 'k' ? 403 : 404)
    return c.html(lostPage({ email: account.person.email, places: kind === 'p' ? account.places : [] }), 404)
  }
  if (place) {
    const said = url.searchParams.get('as') ?? c.req.header('x-agent')
    const agent = (said ?? AGENTS.find(([re]) => re.test(c.req.header('user-agent') ?? ''))?.[1] ?? 'An agent').slice(0, 40)
    const by: Who = kind === 'p' ? { name: account.person.name, agent: false, person: account.person.id } : { name: `${agent} for ${account.person.name}`, agent: true, person: account.person.id }
    c.set('desk', new Desk(c.env, url.origin, place, by))
  }
  await next()
})

// ——— signed in, no company in the address ———
const alone = (c: C) => c.get('kind') === 'p' && !c.get('slug')
gate.get('/', async (c, next) => {
  if (!alone(c)) return next()
  const { places } = c.get('account')
  const place = places.find((p) => p.slug === cookie(c, LAST)) ?? places[0]
  return c.redirect(place ? `/${place.slug}` : '/new')
})
/** Starts a company for whoever asks, with the guide and the example in it. */
async function start(c: C, name: string): Promise<Said<{ room: string; slug: string }>> {
  const { id } = c.get('account').person
  const r = await register(c.env).found(id, name)
  if (!r.ok) return r
  forget()
  const place = (await register(c.env).account(id))!.places.find((p) => p.room === r.room)!
  c.executionCtx.waitUntil(welcome(c.env, new Desk(c.env, new URL(c.req.url).origin, place, { name: 'Nock', agent: true })).catch((e) => console.error(e)))
  return r
}
gate.get('/new', (c, next) => (alone(c) ? c.html(newPage({ ...c.get('account').person, places: c.get('account').places })) : next()))
gate.post('/new', async (c, next) => {
  if (!alone(c)) return next()
  const { person, places } = c.get('account')
  const r = await start(c, String((await c.req.formData()).get('name') ?? ''))
  return r.ok ? c.redirect(`/${r.slug}`, 303) : c.html(newPage({ ...person, places, wrong: r.say }), 400)
})
/** The admin's panel is the app without a company. For everybody else there is no such page. */
gate.get('/admin/:company?', (c, next) => {
  const { person, places } = c.get('account')
  if (!alone(c) || !person.admin) return next()
  return shell(c, { title: 'Admin', boot: { me: { id: person.id, name: person.name, email: person.email, admin: true, agent: false }, place: { slug: '', name: 'Admin', role: 'member' }, places: places.map((p) => ({ slug: p.slug, name: p.name })), docs: [], agentKey: '' } })
})
/** An address inside a document has no company in it. The right one is the one that has the thing. */
gate.get('/:what{[df]}/:ref', async (c, next) => {
  if (!alone(c)) return next()
  const { what, ref } = c.req.param()
  for (const place of c.get('account').places) {
    const desk = new Desk(c.env, new URL(c.req.url).origin, place, { name: '', agent: false })
    if (what === 'd' ? (await desk.docs()).some((d) => ref.replace(/\.(md|png|json)$/, '').endsWith(d.id)) : await desk.files().info(ref)) return c.redirect(`/${place.slug}/${what}/${ref}${new URL(c.req.url).search}`)
  }
  return next()
})

// ——— accounts and companies, for the app ———

/** An agent's key reads and writes documents, nothing more. */
const self = (c: C) => { if (c.get('kind') !== 'p') throw new Refused(403, 'Only a person who is signed in can do that.'); return c.get('account').person }
/** Asks the register itself, not the short memory: somebody may have lost the right a moment ago. */
async function must(c: C, ...roles: string[]) {
  const me = self(c)
  const place = (await register(c.env).account(me.id))?.places.find((p) => p.slug === c.get('slug'))
  if (!place || !roles.includes(place.role)) throw new Refused(403, roles.length > 1 ? 'Only an admin can do that.' : 'Only the owner can do that.')
  return { me, room: place.room, reg: register(c.env) }
}
const body = async (c: C) => ((await c.req.json().catch(() => null)) ?? {}) as any
const linkTo = (c: C, r: Said<{ code: string }>) => { if (!r.ok) throw new Refused(400, r.say); return c.json(`${new URL(c.req.url).origin}/join/${r.code}`) }
const fine = (c: C, r: Said) => { if (!r.ok) throw new Refused(400, r.say); forget(); return c.json(true) }

export const meOf = (c: C) => {
  const [{ person, places }, desk, human] = [c.get('account'), c.get('desk'), c.get('kind') === 'p']
  const { slug, name, role } = desk.place
  return {
    me: { id: person.id, name: desk.who.name, email: human ? person.email : '', admin: human && person.admin, agent: !human },
    place: { slug, name, role: human ? role : 'member' }, places: human ? places.map((p) => ({ slug: p.slug, name: p.name })) : [{ slug, name }], agentKey: desk.key,
  }
}

// The whole site: only its one admin.
const site = new Hono<App>()
site.use('*', async (c, next) => { if (!self(c).admin) throw new Refused(403, 'Only the admin of this site can do that.'); await next() })
site.get('/people', async (c) => c.json(await register(c.env).everyone(self(c).id)))
site.post('/invite', async (c) => linkTo(c, await register(c.env).inviteAccount(String((await body(c)).email ?? ''), self(c).id)))
site.delete('/invite/:code', async (c) => { await register(c.env).uninviteAccount(c.req.param('code')); return c.json(true) })
site.post('/people/:id/link', async (c) => linkTo(c, await register(c.env).passwordLink(c.req.param('id'), self(c).id)))
site.delete('/people/:id', async (c) => fine(c, await register(c.env).removeAccount(c.req.param('id'))))
site.post('/company', async (c) => {
  const [me, b] = [self(c), await body(c)]
  const emails = [...new Set((Array.isArray(b.emails) ? b.emails : []).map(tidyEmail).filter(Boolean))] as string[]
  const odd = emails.find((e) => !isEmail(e))
  if (odd) throw new Refused(400, `“${odd.slice(0, 80)}” isn’t an email address.`)
  if (emails.length > 50) throw new Refused(400, 'Invite up to 50 people at once.')
  const r = await start(c, String(b.name ?? ''))
  if (!r.ok) throw new Refused(400, r.say)
  for (const e of emails) if (e !== me.email) await register(c.env).invite(r.room, e, me.id)
  return c.json(r.slug)
})
gate.route('/api/site', site)

// Everything from here on is inside one company.
gate.use('*', async (c, next) => {
  if (c.get('desk')) return next()
  return wantsText(c.req.raw) ? c.text('Which company? Its address starts with its name, like /acme/…\n', 404) : c.html(lostPage({ email: c.get('account').person.email, places: c.get('account').places }), 404)
})

gate.get('/api/me', async (c) => c.json(meOf(c)))
gate.post('/api/me/name', async (c) => { await register(c.env).rename(self(c).id, String((await body(c)).name ?? '')); forget(); return c.json(true) })
gate.post('/api/me/password', async (c) => {
  const [me, b] = [self(c), await body(c)]
  const r = await register(c.env).setPassword(me.id, String(b.old ?? ''), String(b.next ?? ''), from(c))
  if (r.ok) await letIn(c, me.id)
  return fine(c, r)
})
gate.post('/api/me/agent-key', async (c) => { self(c); const key = await register(c.env).newAgentKey(c.get('desk').place.id); forget(); return c.json(key) })
gate.post('/api/me/leave', async (c) => { const me = self(c); return fine(c, await register(c.env).remove(c.get('desk').place.room, me.id)) })

const [ADMIN, OWNER] = [['owner', 'admin'], ['owner']]
/** Who is in the company, for everyone in it: enough to pick who does a task. */
gate.get('/api/members', async (c) => c.json(await c.get('desk').members()))
gate.get('/api/people', async (c) => { const { reg, room } = await must(c, ...ADMIN); return c.json(await reg.list(room)) })
gate.post('/api/people/invite', async (c) => { const { reg, room, me } = await must(c, ...ADMIN); return linkTo(c, await reg.invite(room, String((await body(c)).email ?? ''), me.id)) })
gate.delete('/api/people/invite/:code', async (c) => { const { reg, room } = await must(c, ...ADMIN); await reg.uninvite(room, c.req.param('code')); return c.json(true) })
gate.post('/api/people/:id/role', async (c) => {
  const role = (await body(c)).role
  if (!['owner', 'admin', 'member'].includes(role)) throw new Refused(400, 'There is no such role.')
  const { reg, room, me } = await must(c, ...(role === 'owner' ? OWNER : ADMIN))
  return fine(c, await reg.setRole(room, c.req.param('id'), role, me.id))
})
gate.delete('/api/people/:id', async (c) => { const { reg, room } = await must(c, ...ADMIN); return fine(c, await reg.remove(room, c.req.param('id'))) })
gate.post('/api/company/name', async (c) => { const { reg, room } = await must(c, ...ADMIN); await reg.renameCompany(room, String((await body(c)).name ?? '')); forget(); return c.json(true) })
gate.post('/api/company/close', async (c) => { const { reg, room } = await must(c, ...OWNER); return fine(c, await reg.close(room, String((await body(c)).name ?? ''))) })
