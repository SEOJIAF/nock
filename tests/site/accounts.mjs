/**
 * Accounts and companies, tried from outside like a browser and an agent would.
 * Needs a running, EMPTY site: BASE=http://localhost:5190 node tests/site/accounts.mjs
 */
import { readFileSync } from 'node:fs'
const base = process.env.BASE ?? 'http://localhost:5190'
const setup = process.env.SETUP_KEY ?? /SETUP_KEY=(.+)/.exec(readFileSync(new URL('../../.dev.vars', import.meta.url), 'utf8'))[1].trim()
let bad = 0
const is = (what, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'BAD '} ${what}${ok ? '' : ` → ${JSON.stringify(got)}, not ${JSON.stringify(want)}`}`) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const web = { accept: 'text/html' }
const as = (pass) => (pass ? { cookie: `nock=${pass}` } : {})
const bearer = (key) => ({ authorization: `Bearer ${key}` })
const form = (path, data, more = {}) => fetch(base + path, { method: 'POST', redirect: 'manual', headers: { ...web, origin: base, ...more }, body: new URLSearchParams(data) })
const passOf = (r) => /nock=([^;]*)/.exec(r.headers.get('set-cookie') ?? '')?.[1] ?? ''
const status = async (path, headers = {}) => (await fetch(base + path, { headers, redirect: 'manual' })).status
const text = async (path, headers = {}) => (await fetch(base + path, { headers })).text()
/** Changes something in a company and says which of these windows still hear of it. */
const hear = async (key, id, ...windows) => {
  await wait(700)
  const before = windows.map((w) => w.heard)
  await api(bearer(key), `/d/${id}/note`, 'POST', { text: 'Anybody there?' })
  await wait(700)
  return windows.map((w, i) => w.heard > before[i])
}
/** `who` is a pass, or headers. */
const api = async (who, path, method = 'GET', body, more = {}) => { const r = await fetch(base + path, { method, headers: { ...(typeof who === 'string' ? as(who) : who), 'content-type': 'application/json', ...more }, ...(body && { body: JSON.stringify(body) }) }); const t = await r.text(); try { return { s: r.status, v: JSON.parse(t) } } catch { return { s: r.status, v: t.trim() } } }
const enter = (email, password) => form('/enter', { email, password, next: '/' })
const path = (link) => new URL(link).pathname
const codes = async (who, tries) => { const out = []; for (const t of tries) out.push((await api(who, ...t)).s); return out }

// ——— the admin of the site ———
is('nothing without an account', [await status('/', web), await status('/acme', web), await status('/index.md'), await status('/api/me'), await status('/f/x.png'), await status('/mcp'), await status('/new', web)], Array(7).fill(401))
is('a wrong setup link', await status('/join/wrong-setup-key-0000000000', web), 404)
is('looking at the setup link twice doesn’t use it up', [await status(`/join/${setup}`, web), await status(`/join/${setup}`, web)], [200, 200])
is('a short password is refused', (await form(`/join/${setup}`, { name: 'Anna', password: 'short' })).status, 400)
is('joining from another site is refused', (await form(`/join/${setup}`, { name: 'Eve', password: 'long enough' }, { origin: 'https://elsewhere.example' })).status, 403)
const both = await Promise.all(['Anna', 'Eve'].map((name) => form(`/join/${setup}`, { name, password: 'correct horse' })))
is('two at once: the link works for one', both.map((r) => r.status).sort(), [303, 404])
const anna = passOf(both.find((r) => r.status === 303))
is('the setup link is used up', (await form(`/join/${setup}`, { name: 'Eve', password: 'long enough' })).status, 404)
is('without a company, the start is the page to make one', (await fetch(`${base}/`, { headers: { ...web, ...as(anna) }, redirect: 'manual' })).headers.get('location'), '/new')
const found = async (pass, name) => (await form('/new', { name }, as(pass))).headers.get('location')
is('she starts one', await found(anna, 'Acme'), '/acme')
const A = (await api(anna, '/acme/api/me')).v
is('and is its owner', [A.place.role, A.me.admin, A.agentKey.startsWith('ak_')], ['owner', true, true])
await wait(2500)
is('it starts with a guide and an example', (await text('/index.md', bearer(A.agentKey))).match(/\]\(\/d\//g)?.length, 2)

// ——— an account for somebody else, with companies of their own ———
is('not an email', (await api(anna, '/acme/api/site/invite', 'POST', { email: 'boris' })).s, 400)
const [one, two] = [(await api(anna, '/acme/api/site/invite', 'POST', { email: 'Boris@Example.com' })).v, (await api(anna, '/acme/api/site/invite', 'POST', { email: 'boris@example.com' })).v]
is('a second invite replaces the first', [await status(path(one), web), await status(path(two), web)], [404, 200])
const boris = passOf(await form(path(two), { name: 'Boris', password: 'boris password' }))
is('he starts two companies', [await found(boris, 'Beta'), await found(boris, 'Acme')], ['/beta', '/acme-2'])
const B = (await api(boris, '/beta/api/me')).v, B2 = (await api(boris, '/acme-2/api/me')).v
is('and sees only his own', [B.me.admin, B.places.map((p) => p.slug)], [false, ['beta', 'acme-2']])
await wait(1500)

// ——— companies don't see each other ———
const mk = async (key, t) => (await (await fetch(`${base}/d`, { method: 'POST', headers: { ...bearer(key), 'user-agent': 'claude-code/2' }, body: t })).json())
const secretDoc = await mk(B.agentKey, '# Beta plan\n\nZebra launch.')
const pic = await (await fetch(`${base}/f?name=dot.png`, { method: 'POST', headers: { ...bearer(B.agentKey), 'content-type': 'image/png' }, body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') })).json()
is('the address of a new page has the company in it', secretDoc.address.startsWith(`${base}/beta/d/beta-plan-`), true)
is('the site’s admin can’t open another company', [await status('/beta', { ...web, ...as(anna) }), await status('/beta/index.md', as(anna)), await status('/beta/api/me', as(anna)), await status(`/beta/d/${secretDoc.id}`, { ...web, ...as(anna) }), await status(`/beta${pic.path}`, as(anna))], Array(5).fill(404))
is('nor through her own', [await status(`/acme/d/${secretDoc.id}.md`, as(anna)), await status(`/acme${pic.path}`, as(anna)), await status(`/d/${secretDoc.id}`, { ...web, ...as(anna) }), await status(pic.path, as(anna)), await status(`/acme/api/docs/${secretDoc.id}/versions`, as(anna))], Array(5).fill(404))
is('nor search it', (await api(anna, '/acme/api/search?q=zebra')).v, [])
is('nor with her key', [await status(`/d/${secretDoc.id}.md`, bearer(A.agentKey)), await status('/beta/index.md', bearer(A.agentKey))], [404, 403])
is('a key is for one company, even of the same person', [await status(`/d/${secretDoc.id}.md`, bearer(B2.agentKey)), await status('/beta/index.md', bearer(B2.agentKey)), await status('/beta/index.md', bearer(B.agentKey))], [404, 403, 200])
is('he opens his from an address without a company', [(await fetch(`${base}/d/${secretDoc.id}`, { headers: { ...web, ...as(boris) }, redirect: 'manual' })).headers.get('location')?.startsWith('/beta/d/'), (await fetch(base + pic.path, { headers: as(boris), redirect: 'manual' })).headers.get('location')], [true, `/beta${pic.path}`])
is('an agent’s work says for whom', (await text('/index.md', bearer(B.agentKey))).includes('by Claude for Boris'), true)

// ——— inviting into a company ———
const inv = async (pass, slug, email) => (await api(pass, `/${slug}/api/people/invite`, 'POST', { email }))
const toBeta = path((await inv(boris, 'beta', 'carl@example.com')).v)
const carlIn = await form(toBeta, { name: 'Carl', password: 'carl password' })
const carl = passOf(carlIn)
is('somebody new joins the company at once', [carlIn.headers.get('location'), (await api(carl, '/beta/api/me')).v.place.role], ['/beta', 'member'])
is('the invite is used up', (await form(toBeta, { name: 'Eve', password: 'long enough' })).status, 404)
is('he can’t be invited twice', (await inv(boris, 'beta', 'carl@example.com')).s, 400)
const toAcme = path((await inv(anna, 'acme', 'carl@example.com')).v)
is('an invite never opens an account that is there', [(await form(toAcme, { name: 'Eve', password: 'eves password' })).status, (await enter('carl@example.com', 'eves password')).status, (await enter('carl@example.com', 'carl password')).status], [400, 401, 303])
is('nor for somebody else who is signed in', (await form(toAcme, {}, as(boris))).status, 400)
is('signed in as himself he just joins', (await form(toAcme, {}, as(carl))).headers.get('location'), '/acme')
is('now he is in two', (await api(carl, '/acme/api/me')).v.places.map((p) => p.slug), ['beta', 'acme'])
const C = (await api(carl, '/beta/api/me')).v
const late = path((await inv(boris, 'beta', 'dana@example.com')).v)
const dana = passOf(await form(late, { name: 'Dana', password: 'dana password' }))
const toAcme2 = path((await inv(anna, 'acme', 'dana@example.com')).v)
is('or with the password of the account', (await form(toAcme2, { password: 'dana password' })).headers.get('location'), '/acme')
const back = (await inv(boris, 'beta', 'eve@example.com')).v
await api(boris, `/beta/api/people/invite/${back.split('/').pop()}`, 'DELETE')
is('an invite can be taken back', await status(path(back), web), 404)

// ——— what one may and may not ———
const manage = (slug, someone) => [[`/${slug}/api/people`], [`/${slug}/api/people/invite`, 'POST', { email: 'x@example.com' }], [`/${slug}/api/people/${someone}/role`, 'POST', { role: 'admin' }], [`/${slug}/api/people/${someone}`, 'DELETE'], [`/${slug}/api/company/name`, 'POST', { name: 'Mine' }], [`/${slug}/api/company/close`, 'POST', { name: 'Beta' }]]
const whole = (slug, someone) => [[`/${slug}/api/site/people`], [`/${slug}/api/site/invite`, 'POST', { email: 'x@example.com' }], [`/${slug}/api/site/people/${someone}/link`, 'POST', {}], [`/${slug}/api/site/people/${someone}`, 'DELETE']]
is('a member can’t manage the company', await codes(carl, manage('beta', C.me.id)), Array(6).fill(403))
is('an owner can’t manage the site', await codes(boris, whole('beta', A.me.id)), Array(4).fill(403))
is('an owner can’t manage another company', await codes(boris, manage('acme', C.me.id)), Array(6).fill(404))
is('an agent manages nothing, not even with the admin’s key', await codes(bearer(A.agentKey), [...manage('acme', C.me.id), ...whole('acme', C.me.id), ['/acme/api/me/password', 'POST', { old: 'correct horse', next: 'long enough' }], ['/acme/api/me/agent-key', 'POST', {}], ['/acme/api/me/name', 'POST', { name: 'X' }], ['/acme/api/me/leave', 'POST', {}]]), Array(14).fill(403))
const agentPass = passOf(await fetch(`${base}/acme?key=${A.agentKey}`, { headers: web }))
is('a browser that came with a key is an agent, in one company', [(await api(agentPass, '/acme/api/me')).v.me.agent, (await api(agentPass, '/acme/api/people')).s, (await api(agentPass, '/beta/api/me')).s, await status('/new', { ...web, ...as(agentPass) })], [true, 403, 403, 404])
is('a person who opens a link with a key stays themselves', passOf(await fetch(`${base}/beta?key=${B.agentKey}`, { headers: { ...web, ...as(boris) } })), '')
is('another site can’t use someone’s pass', (await api(boris, '/beta/api/people/invite', 'POST', { email: 'x@example.com' }, { origin: 'https://elsewhere.example' })).s, 403)
is('the owner can’t leave, be removed or lose the role', [(await api(boris, '/beta/api/me/leave', 'POST', {})).s, (await api(boris, `/beta/api/people/${B.me.id}`, 'DELETE')).s, (await api(boris, `/beta/api/people/${B.me.id}/role`, 'POST', { role: 'member' })).s], [400, 400, 400])
await api(boris, `/beta/api/people/${C.me.id}/role`, 'POST', { role: 'admin' })
const byCarl = path((await inv(carl, 'beta', 'fred@example.com')).v)
is('an admin can invite, but not take the company', [byCarl.startsWith('/join/'), (await api(carl, `/beta/api/people/${C.me.id}/role`, 'POST', { role: 'owner' })).s, (await api(carl, '/beta/api/company/close', 'POST', { name: 'Beta' })).s], [true, 403, 403])

// ——— the admin's panel ———
const panel = async (pass) => [await status('/admin', { ...web, ...as(pass) }), await status('/admin/new', { ...web, ...as(pass) }), await status('/admin/beta', { ...web, ...as(pass) }), (await api(pass, '/api/site/people')).s, (await api(pass, '/api/site/company', 'POST', { name: 'Mine' })).s]
is('the panel opens for the admin, with no company in the address', [await status('/admin', { ...web, ...as(anna) }), await status('/admin/new', { ...web, ...as(anna) }), (await api(anna, '/api/site/people')).s], [200, 200, 200])
is('and for nobody else', [await panel(boris), await panel(carl), await status('/admin', web), (await api(bearer(A.agentKey), '/api/site/people')).s, (await api(bearer(A.agentKey), '/api/site/company', 'POST', { name: 'Mine' })).s], [[404, 404, 404, 403, 403], [404, 404, 404, 403, 403], 401, 403, 403])
is('a wrong email: nothing is started', [(await api(anna, '/api/site/company', 'POST', { name: 'Harbour', emails: ['gina@example.com', 'hugo'] })).s, (await api(anna, '/api/site/people')).v.companies.some((c) => c.name === 'Harbour')], [400, false])
is('she starts another company with its own people', (await api(anna, '/api/site/company', 'POST', { name: 'Harbour', emails: ['gina@example.com', ' Boris@example.com', 'gina@example.com', 'admin@example.com'] })).v, 'harbour')
const site = (await api(anna, '/api/site/people')).v
const forHarbour = site.invites.filter((i) => i.into === 'harbour')
is('there is a link for each of them', forHarbour.map((i) => i.email).sort(), ['boris@example.com', 'gina@example.com'])
const gina = passOf(await form(`/join/${forHarbour.find((i) => i.email === 'gina@example.com').code}`, { name: 'Gina', password: 'gina password' }))
is('whoever comes in is in that one only', [(await api(gina, '/harbour/api/me')).v.places.map((p) => p.slug), await status('/acme', { ...web, ...as(gina) }), (await api(gina, '/acme/api/me')).s], [['harbour'], 404, 404])
is('people of her other company don’t see it', [(await api(carl, '/harbour/api/me')).s, (await api(carl, '/acme/api/me')).v.places.some((p) => p.slug === 'harbour')], [404, false])
is('she sees who is in other people’s companies, not their links or pages', [site.companies.find((c) => c.slug === 'beta').role, site.people.find((p) => p.name === 'Boris').companies.map((c) => c.slug), site.invites.some((i) => i.into === 'beta'), JSON.stringify(site).includes('ak_'), (await api(anna, '/beta/api/people')).s], [null, ['beta', 'acme-2'], false, false, 404])

// ——— open windows ———
const open = (pass, p) => new Promise((done) => { const w = new WebSocket(base.replace('http', 'ws') + p, { headers: { cookie: `nock=${pass}`, origin: base } }); const s = { w, heard: 0 }; w.onmessage = () => { s.heard++ }; w.onopen = () => done(s); w.onerror = () => done(null) })
is('no window without a pass, or into another company', [await open('p.nobody.9999999999.x', '/beta/live/workspace/main'), await open(anna, '/beta/live/workspace/main'), await open(anna, `/acme/live/page/${secretDoc.id}`)], [null, null, null])
const [shelf, page, other] = [await open(carl, '/beta/live/workspace/main'), await open(carl, `/beta/live/page/${secretDoc.id}`), await open(carl, '/acme/live/workspace/main')]
is('three windows are open', [!!shelf, !!page, !!other], [true, true, true])
is('and hear what happens in their company', await hear(B.agentKey, secretDoc.id, shelf, page, other), [true, true, false])
is('removed from the company', (await api(boris, `/beta/api/people/${C.me.id}`, 'DELETE')).s, 200)
is('his windows there hear nothing more', await hear(B.agentKey, secretDoc.id, shelf, page), [false, false])
const acmeDoc = await mk(A.agentKey, '# Acme plan')
is('the other company’s still does', await hear(A.agentKey, acmeDoc.id, other), [true])
is('and all of his there stops, invites too', [(await api(carl, '/beta/api/me')).s, await status('/index.md', bearer(C.agentKey)), await status(byCarl, web), (await api(carl, '/acme/api/me')).s], [404, 401, 404, 200])

// ——— passwords ———
is('signing in', [(await enter('BORIS@example.com', 'boris password')).status, (await enter('boris@example.com', 'wrong')).status, (await enter('nobody@example.com', 'wrong')).status], [303, 401, 401])
is('a wrong present password', (await api(boris, '/beta/api/me/password', 'POST', { old: 'nope', next: 'long enough' })).s, 400)
const win = await open(boris, `/beta/live/page/${secretDoc.id}`)
const changed = await fetch(`${base}/beta/api/me/password`, { method: 'POST', headers: { ...as(boris), 'content-type': 'application/json' }, body: JSON.stringify({ old: 'boris password', next: 'a new password' }) })
const boris2 = passOf(changed)
is('a new password: this browser stays, others are out', [changed.status, (await api(boris2, '/beta/api/me')).s, (await api(boris, '/beta/api/me')).s, (await enter('boris@example.com', 'boris password')).status], [200, 200, 401, 401])
await wait(1500)
is('windows opened with the old one hear nothing more', await hear(B.agentKey, secretDoc.id, win), [false])
const reset = path((await api(anna, `/acme/api/site/people/${B.me.id}/link`, 'POST', {})).v)
const again = await form(reset, { name: 'Boris', password: 'yet another one' })
const boris3 = passOf(again)
is('a password link from the site’s admin', [again.status, (await api(boris2, '/beta/api/me')).s, (await api(boris3, '/beta/api/me')).v.me.id], [303, 401, B.me.id])
const fresh = (await api(boris3, '/beta/api/me/agent-key', 'POST', {})).v
is('a new key stops the old one, here only', [await status('/index.md', bearer(B.agentKey)), await status(`/index.md?key=${fresh}`), await status(`/index.md?key=${B2.agentKey}`)], [401, 200, 200])

// ——— handing over, deleting, removing ———
const D = (await api(dana, '/beta/api/me')).v
await api(boris3, `/beta/api/people/${D.me.id}/role`, 'POST', { role: 'owner' })
is('the company is handed over', [(await api(dana, '/beta/api/me')).v.place.role, (await api(boris3, '/beta/api/me')).v.place.role], ['owner', 'admin'])
await api(dana, `/beta/api/people/${B.me.id}/role`, 'POST', { role: 'owner' })
is('a company isn’t deleted by the wrong name', (await api(boris3, '/acme-2/api/company/close', 'POST', { name: 'Beta' })).s, 400)
is('it is with the right one', [(await api(boris3, '/acme-2/api/company/close', 'POST', { name: 'acme' })).s, (await api(boris3, '/acme-2/api/me')).s, await status('/index.md', bearer(B2.agentKey))], [200, 404, 401])
is('the first Acme is still whole', (await text('/index.md', bearer(A.agentKey))).match(/\]\(\/d\//g)?.length, 3)
is('the site’s admin can’t be removed', (await api(anna, `/acme/api/site/people/${A.me.id}`, 'DELETE')).s, 400)
is('an account is removed', (await api(anna, `/acme/api/site/people/${B.me.id}`, 'DELETE')).s, 200)
is('its owner is out, the company goes to the next in line', [(await api(boris3, '/beta/api/me')).s, (await enter('boris@example.com', 'yet another one')).status, (await api(dana, '/beta/api/me')).v.place.role, (await api(dana, `/beta/d/${secretDoc.id}.md`)).s], [401, 401, 'owner', 200])

const guesses = []; for (let n = 0; n < 16; n++) guesses.push((await enter('admin@example.com', `guess ${n}`)).status)
is('guessing is stopped', [guesses[0], guesses.at(-1)], [401, 429])
is('signing out', /nock=;.*Max-Age=0/.test((await fetch(`${base}/leave`, { method: 'POST', headers: as(anna) })).headers.get('set-cookie')), true)
console.log(bad ? `\n${bad} BAD` : '\nall ok')
process.exit(bad ? 1 : 0)
