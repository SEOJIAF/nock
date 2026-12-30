/** Signing in, and the page an invite opens. Plain HTML, so it opens at once and gives nothing away. */
import type { Link } from './accounts'
import { SHORTEST } from './names'

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

const sheet = (place: string, main: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(place || 'Nock')}</title><link rel="icon" href="/icon.svg" type="image/svg+xml">
<style>
@font-face{font-family:Schibsted;src:url(/assets/door.woff2) format("woff2");font-weight:400 900;font-display:swap}
*{box-sizing:border-box;margin:0}
html{background:#ffcd1c;color:#141414;-webkit-font-smoothing:antialiased}
body{min-height:100dvh;font:500 17px/1.45 Schibsted,system-ui,sans-serif;display:grid;grid-template-rows:auto 1fr;padding:clamp(20px,4vw,44px);overflow-x:hidden}
svg.sign{position:fixed;inset:0;width:100%;height:100%;pointer-events:none}
svg.sign path{fill:none;stroke:#141414;stroke-width:14;stroke-linecap:butt;stroke-linejoin:round}
.name{font-weight:700;font-size:19px}
main{align-self:center;justify-self:start;width:min(400px,100%);margin-left:clamp(0px,12vw,220px);position:relative;padding:32px 0}
@media(max-width:640px){main{margin-left:0}}
h1{font-size:clamp(34px,5vw,54px);line-height:1.02;font-weight:700;letter-spacing:-.03em;margin-bottom:26px;text-wrap:balance}
h1+p{margin:-12px 0 24px}
form{display:grid;gap:8px}
label{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.row{display:flex;background:#141414;border-radius:10px;padding:5px;transition:box-shadow .15s}
.row:focus-within{box-shadow:0 0 0 4px #fff}
.row.set{background:none;box-shadow:inset 0 0 0 2px #141414}.row.set input{color:inherit}
input{flex:1;min-width:0;height:46px;border:0;background:none;color:#fff;font:inherit;padding:0 14px;outline:0;caret-color:#ffcd1c}
input::placeholder{color:#b9b4a4;opacity:1}
input:-webkit-autofill{-webkit-text-fill-color:#fff;box-shadow:inset 0 0 0 99px #141414}
button{border:0;border-radius:6px;background:#ffcd1c;color:#141414;font:inherit;font-weight:700;padding:0 20px;cursor:pointer}
button:hover{background:#ffdb57}button:focus-visible{outline:3px solid #fff;outline-offset:2px}
.plain{background:none!important;color:inherit;padding:0;text-decoration:underline;text-underline-offset:3px}ul{list-style:none;padding:0;font-size:22px;line-height:1.7}form.hint{display:block}
.row.set button{background:#141414;color:#ffcd1c}
.say{margin-top:14px;font-weight:700}.hint{margin-top:14px;font-size:15px}a{color:inherit;font-weight:700}
@media(prefers-color-scheme:dark){html{background:#141414;color:#ffcd1c}svg.sign path{stroke:#ffcd1c}.row{background:#ffcd1c}.row.set{background:none;box-shadow:inset 0 0 0 2px #ffcd1c}input{color:#141414;caret-color:#141414}input::placeholder{color:#6b5a14}input:-webkit-autofill{-webkit-text-fill-color:#141414;box-shadow:inset 0 0 0 99px #ffcd1c}button{background:#141414;color:#ffcd1c}button:hover{background:#2b2b2b}.plain{color:#ffcd1c}.row.set button{background:#ffcd1c;color:#141414}}
</style></head><body>
<svg class="sign" aria-hidden="true"><path id="line"/><path id="tip"/></svg>
<div class="name">${esc(place || 'Nock')}</div>
<main>${main}</main>
<!-- Agents: add ?key=KEY to any address here, or send "Authorization: Bearer KEY". Start at /agents.md -->
<script>
// The sign: one line from the corner of the page to the button.
function draw(){const row=document.getElementById('row');if(!row)return
const r=row.getBoundingClientRect(),m=document.querySelector('main').getBoundingClientRect(),w=innerWidth,h=innerHeight,y=r.top+r.height/2,x=r.right+26,R=36
const wide=w-x>150,ex=wide?w-Math.min(110,(w-x)/2):r.left+r.width/2,ty=m.bottom-8
line.setAttribute('d',wide?'M'+ex+','+(h+20)+' V'+(y+R)+' Q'+ex+','+y+' '+(ex-R)+','+y+' H'+(x+4):'M'+ex+','+(h+20)+' V'+(ty+4))
tip.setAttribute('d',wide?'M'+(x+24)+','+(y-24)+' L'+x+','+y+' L'+(x+24)+','+(y+24):'M'+(ex-24)+','+(ty+24)+' L'+ex+','+ty+' L'+(ex+24)+','+(ty+24))}
const line=document.getElementById('line'),tip=document.getElementById('tip');draw();addEventListener('resize',draw);addEventListener('scroll',draw);document.fonts&&document.fonts.ready.then(draw)
</script></body></html>`

const field = (name: string, label: string, more: string, end = '') => `<div class="row"${end && ' id="row"'}><label for="${name}">${label}</label><input id="${name}" name="${name}" placeholder="${label}" ${more} required>${end}</div>`

const WRONG = { '': '', no: 'That email and password don’t match. Try again.', wait: 'Too many tries. Wait ten minutes and try again.', key: 'The key in that link doesn’t work any more.' }
const say = (t = '') => (t ? `<p class="say" role="alert">${esc(t)}</p>` : '')
const who = (email: string) => `<form method="post" action="/leave" class="hint">Signed in as ${esc(email)}. <button class="plain">Sign out</button></form>`

export const enterPage = (a: { next: string; email?: string; wrong: keyof typeof WRONG; empty?: boolean }) => sheet('Nock', a.empty
  ? '<h1>Nobody lives here yet</h1><p>The admin opens their setup link first. After that they can invite everyone else.</p>'
  : `<h1>Sign in</h1>
<form method="post" action="/enter"><input type="hidden" name="next" value="${esc(a.next)}">
${field('email', 'Email', `type="email" autocomplete="username" value="${esc(a.email ?? '')}"${a.email ? '' : ' autofocus'}`)}
${field('password', 'Password', `type="password" autocomplete="current-password"${a.email ? ' autofocus' : ''}`, '<button>Open</button>')}
</form>
${say(WRONG[a.wrong])}
<p class="hint">New here? You need an invite. Forgot your password? The admin of this site can send you a link for a new one.</p>`)

export function joinPage(a: { link: Link | null; me: boolean; name?: string; wrong?: string }) {
  const l = a.link
  if (!l) return sheet('Nock', '<h1>This link has run out</h1><p>It was used already, or it’s older than a week. Ask for a new one.</p><p class="hint"><a href="/">Sign in</a></p>')
  const invite = l.kind === 'account' || l.kind === 'company'
  const there = l.known && invite
  const name = a.name || l.name
  const title = l.kind === 'password' || (l.kind === 'setup' && l.known) ? 'Choose a new password' : l.kind === 'setup' ? 'Set up your account' : l.kind === 'company' ? `Join ${l.company}` : 'You’re invited'
  const text = l.kind === 'password' || (l.kind === 'setup' && l.known) ? 'You’ll be signed out everywhere else.'
    : l.kind === 'setup' ? 'You’re the admin. Choose a password, then name your company.'
    : l.kind === 'company' ? `${l.by || 'Someone'} invited you to write documents together.${there ? ' You have an account here already.' : ''}`
    : `${l.by || 'Someone'} invited you. Make your account, then start your own company.`
  const email = `<div class="row set"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" value="${esc(l.email)}" readonly></div>`
  return sheet('Nock', `<h1>${esc(title)}</h1>
<p>${esc(text)}</p>
<form method="post">
${there && a.me
    ? `<div class="row set" id="row"><label for="email">Email</label><input id="email" type="email" value="${esc(l.email)}" readonly><button autofocus>Join</button></div>`
    : there
    ? `${email}
${field('password', 'Your password', 'type="password" autocomplete="current-password" autofocus', '<button>Join</button>')}`
    : `${email}
${field('name', 'Your name', `autocomplete="name" maxlength="40" value="${esc(name)}"${name ? '' : ' autofocus'}`)}
${field('password', `Password, ${SHORTEST} characters or more`, `type="password" autocomplete="new-password" minlength="${SHORTEST}"${name ? ' autofocus' : ''}`, `<button>${invite ? 'Join' : 'Save'}</button>`)}`}
</form>
${say(a.wrong)}`)
}

const list = (places: { slug: string; name: string }[]) => `<ul>${places.map((p) => `<li><a href="/${esc(p.slug)}">${esc(p.name)}</a></li>`).join('')}</ul>`
export const newPage = (a: { email: string; admin: boolean; places: { slug: string; name: string }[]; wrong?: string }) => sheet('Nock', `<h1>${a.places.length ? 'Start another company' : 'Name your company'}</h1>
<p>It gets its own documents, pictures and people. Nobody sees them until you invite them.</p>
<form method="post" action="/new">
${field('name', 'Name', 'autocomplete="organization" maxlength="40" autofocus', '<button>Start</button>')}
</form>
${say(a.wrong)}${a.places.length ? `<p class="hint">Or go back to ${a.places.map((p) => `<a href="/${esc(p.slug)}">${esc(p.name)}</a>`).join(', ')}</p>` : ''}${a.admin ? '<p class="hint">You run this site: <a href="/admin">open the admin panel</a></p>' : ''}
${who(a.email)}`)

export const lostPage = (a: { email: string; places: { slug: string; name: string }[] }) => sheet('Nock', `<h1>This page isn’t here</h1>
<p>${a.places.length ? 'It may be in one of your companies:' : 'Ask for an invite, or start a company of your own.'}</p>
${a.places.length ? list(a.places) : '<p><a href="/new">Start a company</a></p>'}
${a.email ? who(a.email) : ''}`)
