import { expect, test } from 'vitest'
import { isEmail, slugFor, splitPath, tidyEmail, tidyName } from '../src/worker/names'
import { holds, KEEP, makePass, openPass } from '../src/worker/pass'
import { applyMarkdown, emptyDoc } from '../src/shared/merge'
import { writeDoc } from '../src/shared/markdown/write'

const reads = async (token: string | undefined, stamp: string, secret = 'secret', now?: number) => { const p = openPass(token, now); return !!p && holds(secret, p, stamp) }

test('a pass holds until its stamp changes or its time is up', async () => {
  const pass = await makePass('secret', 'p', 'anna', '1')
  expect(openPass(pass)).toMatchObject({ kind: 'p', id: 'anna' })
  expect(await reads(pass, '1')).toBe(true)
  expect(await reads(pass, '2')).toBe(false)
  expect(await reads(pass, '1', 'other')).toBe(false)
  expect(await reads(pass, '1', 'secret', Date.now() + (KEEP + 5) * 1000)).toBe(false)
})
test('a pass can’t be turned into somebody else’s or into more than it is', async () => {
  const pass = await makePass('secret', 'k', 'anna', '1')
  for (const t of [pass.replace('k.', 'p.'), pass.replace('anna', 'boris'), pass.replace(/\.(\d+)\./, (_, n) => `.${Number(n) + 99}.`)]) expect(await reads(t, '1')).toBe(false)
  for (const t of [undefined, '', '...', 'p.a1.9999999999.', `${pass}.x`]) expect(openPass(t)).toBeNull()
})
test('emails and names are tidied', () => {
  expect(tidyEmail('  Anna@Example.COM ')).toBe('anna@example.com')
  for (const t of ['a@b.co', 'first.last+x@sub.example.org']) expect(isEmail(t)).toBe(true)
  for (const t of ['', 'a', 'a@b', 'a b@c.de', 'a@b.de,c@d.ef', '<a@b.de>', 'a@b.', 'a@.b']) expect(isEmail(t)).toBe(false)
  expect(tidyName('  Anna \n Nová ')).toBe('Anna Nová')
})
test('the first part of an address is a company, unless it means something else', () => {
  expect(splitPath('/acme/d/plan-x7k2m9pq')).toEqual({ slug: 'acme', rest: '/d/plan-x7k2m9pq' })
  expect(splitPath('/acme')).toEqual({ slug: 'acme', rest: '/' })
  for (const p of ['/', '/d/plan-x7k2m9pq', '/f/a-1.png', '/api/me', '/join/abc', '/index.md', '/agents.md', '/new', '/live/page/x', '/mcp']) expect(splitPath(p)).toEqual({ slug: '', rest: p })
})
test('a company gets an address nobody has and nothing else uses', () => {
  const used = new Set(['acme', 'acme-2'])
  const slug = (n: string) => slugFor(n, (s) => used.has(s))
  expect(slug('Žltá Ponorka, s.r.o.')).toBe('zlta-ponorka-s-r-o')
  expect(slug('Acme')).toBe('acme-3')
  expect(slug('New')).toBe('new-2')
  expect(slug('日本')).toBe('company-2')
  for (const n of ['X', 'API', 'a'.repeat(80), '-', '🙂']) expect(splitPath(`/${slug(n)}/open`)).toEqual({ slug: slug(n), rest: '/open' })
})
test('links to pages of this company are written short, others stay whole', () => {
  const back = (t: string) => writeDoc(applyMarkdown(emptyDoc(), `# T\n\n${t}`, { origin: 'https://nock.example/acme' }).next).split('\n')[2]
  expect(back('[Plan](https://nock.example/acme/d/plan-x7k2m9pq)')).toBe('[Plan](/d/plan-x7k2m9pq)')
  expect(back('[Plan](/acme/d/plan-x7k2m9pq)')).toBe('[Plan](/d/plan-x7k2m9pq)')
  expect(back('[Plan](https://nock.example/other/d/plan-x7k2m9pq)')).toBe('[Plan](/other/d/plan-x7k2m9pq)')
  expect(back('[Plan](https://nock.example.evil.com/acme/d/x)')).toBe('[Plan](https://nock.example.evil.com/acme/d/x)')
})
