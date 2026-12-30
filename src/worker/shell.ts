/** The app's page, with what it needs to start already in it. */
import type { C } from './gate'

export async function shell(c: C, a: { title: string; boot: unknown; readable?: string }): Promise<Response> {
  const page = await c.env.ASSETS.fetch(new URL('/index.html', c.req.url))
  const boot = JSON.stringify(a.boot).replace(/</g, '\\u003c')
  const safe = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return new HTMLRewriter()
    .on('title', { element: (e) => { e.setInnerContent(a.title) } })
    .on('#boot', { element: (e) => { e.setInnerContent(boot, { html: true }) } })
    // The same page for a reader without scripts: agents that fetch the address get the whole text.
    .on('#readable', { element: (e) => { if (a.readable) e.setInnerContent(`<pre>${safe(a.readable)}</pre>`, { html: true }) } })
    .transform(new Response(page.body, { status: 200, headers: { ...Object.fromEntries(c.res.headers), 'Content-Type': 'text/html; charset=utf-8' } }))
}
