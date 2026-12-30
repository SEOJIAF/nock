import { describe, expect, test } from 'vitest'
import { readDoc } from '../src/shared/markdown/read'
import { print, writeDoc } from '../src/shared/markdown/write'
import { schema } from '../src/shared/schema'
import type { DocData, Json } from '../src/shared/types'

const load = (md: string): DocData => {
  const r = readDoc(md)
  return { meta: { title: 'Untitled', ...r.meta }, doc: { type: 'doc', content: r.content }, arrows: Object.fromEntries(r.arrows.map((a) => [a.id, a])), notes: {} }
}
/** Written, read and written again: the text must not move, and the schema must accept it. */
const stays = (md: string) => {
  const data = load(md)
  schema.nodeFromJSON(data.doc).check()
  const out = writeDoc(data)
  expect(out.trim()).toBe(md.trim())
  return data
}

describe('what is written comes back the same', () => {
  test.each([
    ['text and styles', '# T\n\nPlain **bold** *it* ~~gone~~ <u>under</u> `code` ==marked== H<sub>2</sub>O x<sup>2</sup>\n\n[red words]{color=red} and [big]{color=#0a7bff size=lg font=serif} and [box]{bg=blue}\n\nCentered {align=center}\n\n## One {align=right}\n\n### Two\n\n#### Three'],
    ['lists', '# T\n\n- a\n- b\n  - c\n\n    more\n  - d\n\n1. one\n2. two\n\n- [ ] do\n- [x] done\n  - [ ] sub\n\n3. three\n4. four'],
    ['two lists in a row', '# T\n\n- a\n\n* b'],
    ['callouts', '# T\n\n> [!QUESTION]\n> Who pays?\n>\n> - us\n> - them\n\n> [!DECISION]\n> We ship **Friday**.\n\n> just a quote'],
    ['toggle and columns', '# T\n\n:::toggle More **detail**\nInside\n\n```js\n:::\n```\n:::\n\n:::columns\n:::column 40\nLeft\n:::\n:::column 60\n:::toggle Deep\nRight\n:::\n:::\n:::'],
    ['picture and arrow', '# T\n\n![Home screen](/f/a.webp "The home screen"){#home w=60 align=left frame}\n\nHold [the record button](#home@62,18 "Tap here") to talk, then [let go](#home@10,20,30,15){back color=blue}.'],
    ['one text, two arrows', '# T\n\n![A](/f/a.webp){#a}\n\n![B](/f/b.webp){#b}\n\n[both](#a@1,2){#t1}\n\n::arrow t1 -> b@3,4\n::arrow a@5,5 -> b "Opens \\"B\\"" {color=green shape=curve heads=both bend=40}'],
    ['arrow to a chart’s bar', '# T\n\n```chart {#signups type=bar title="Sign-ups by month" unit=% stacked}\nMonth, Web, Mobile\nJan, 10, 4\nFeb, 14, "1,200"\n```\n\n[February](#signups@Feb/Web) was good.'],
    ['diagram', '# T\n\n```mermaid {#flow}\nflowchart LR\n  A --> B\n```\n\n[Here](#flow@B)'],
    ['table', '# T\n\n| Plan | Price |\n| --- | --: |\n| Free | 0 € |\n| **Plus** | 8 \\| 9<br>more |\n{#prices widths=120,200}\n\n[eight](#prices@B3)'],
    ['table with merged cells', '# T\n\n| A | B | C |\n| --- | --- | --- |\n| wide {span=2} | c |  |\n| tall {rows=2 bg=yellow} | x | y |\n| p | q |  |'],
    ['embed, file, page', '# T\n\n::embed https://www.figma.com/file/x {h=480}\n\n::file [Deck.pdf](/f/d.pdf) {size=1200}\n\nSee [@Pricing plan](/d/pricing-plan-abcd2345) and [the site](https://example.com/a) and https://example.com/b'.replace('pricing-plan-', '')],
    ['notes', '# T\n\nSome [loose words]{note=n1} here'],
    ['blank lines kept on purpose', '# T\n\na\n\n<br>\n\nb'],
    ['line breaks', '# T\n\nfirst<br>second'],
  ])('%s', (_name, md) => { stays(md) })
})

test('awkward characters survive', () => {
  for (const text of ['2 * 3 * 4', 'a*b*c', 'snake_case_name and _x_', '# not a heading', '- not a list', '1. not a list', '[x](y) [z]{color=red}', 'a == b == c', '==x==', '<u>no</u>', 'back\\slash \\* and `tick`', '{align=center}', 'set {a=b}', '::arrow x -> y', '::: toggle', '&amp; & &lt;', 'C:\\new', '~~no~~', '| a | b |', '---', '![no](img)', '> no', 'x < y > z', '[ ] not a task', '[!NOTE] no', 'https://a.b/c_d_e', 'ľščťžýáíé „úvodzovky“ — 😀']) {
    const doc: Json = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }] }] }
    const out = writeDoc({ meta: { title: 'T' }, doc, arrows: {}, notes: {} })
    const back = readDoc(out)
    expect(back.content.map(print), out).toEqual(doc.content!.map(print))
  }
})

test('marks that touch or overlap survive', () => {
  const t = (text: string, ...marks: any[]) => ({ type: 'text', text, ...(marks.length && { marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)) }) })
  const red = { type: 'textStyle', attrs: { color: 'red', bg: null, size: null, font: null } }
  for (const content of [
    [t('a', 'bold'), t('b', 'italic')], [t('a', 'bold'), t('b', 'bold', 'italic'), t('c', 'italic')], [t('x'), t('(y)', 'bold'), t('z')],
    [t('a ', 'bold'), t('b')], [t('a'), t(' b ', 'italic', 'bold'), t('c')], [t('x', red, 'bold'), t('y', red)], [t('run()', 'code', 'bold')], [t('a', 'code'), t('b', 'code', red)],
  ] as Json[][]) {
    const doc: Json = { type: 'doc', content: [{ type: 'paragraph', content }] }
    const out = writeDoc({ meta: { title: 'T' }, doc, arrows: {}, notes: {} })
    expect(readDoc(out).content.map(print).join().replace(/ /g, ''), out).toEqual(doc.content!.map(print).join().replace(/ /g, ''))
  }
})

test('takes what agents write', () => {
  const r = readDoc('---\ntitle: "Old"\nstatus: agreed\nupdated: x\n---\n# Real title\n\n# Part\n\n## Sub\n\n> [!IMPORTANT] Mind this\n\n![](https://x.y/z.png) then words ![Two](/f/b.webp)\n\n[jump](#part) [miss](#nope@3,4) [far](#two@120,4)\n\n```chart {type=pie}\na, 1\n```\n\n[x](javascript:alert(1))', { origin: 'https://nock.test' })
  expect(r.meta).toEqual({ title: 'Real title', status: 'agreed' })
  expect(r.content.map((n) => n.type)).toEqual(['heading', 'heading', 'callout', 'image', 'paragraph', 'image', 'paragraph', 'chart', 'paragraph'])
  expect(r.content[0].attrs!.level).toBe(1)
  expect(r.content[1].attrs!.level).toBe(2)
  expect(r.content[2].attrs!.kind).toBe('warning')
  expect(r.arrows).toHaveLength(1)
  expect(r.problems.join('\n')).toMatch(/Nothing here is called "nope"[\s\S]*outside the picture/)
  expect(JSON.stringify(r.content)).not.toMatch(/"href":"javascript/)
})

test('addresses with the key lose it', () => {
  const r = readDoc('![A](https://nock.test/f/a.webp?key=secret&grid)\n\n[p](https://nock.test/d/x-abcd2345?key=secret#part)', { origin: 'https://nock.test' })
  expect(JSON.stringify(r)).not.toContain('secret')
  expect(r.content[0].attrs!.src).toBe('/f/a.webp')
})
