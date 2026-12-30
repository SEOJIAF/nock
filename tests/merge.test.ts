import { expect, test } from 'vitest'
import { addArrow, applyMarkdown, emptyDoc, EditError, markWords, prune, quoteOf, replaceText, summary } from '../src/shared/merge'
import { writeDoc } from '../src/shared/markdown/write'
import type { DocData } from '../src/shared/types'

const SOURCE = `# Recording

![Home](/f/a.webp){#home}

Hold [the button](#home@62,18 "Here") to talk.

Untouched paragraph.

- one
- two

::arrow home@1,2 -> home@3,4
`
const start = (): DocData => {
  const { next } = applyMarkdown(emptyDoc(), SOURCE)
  next.doc.content![0].attrs!.nw = 1200
  return next
}

test('unchanged blocks are the very same blocks', () => {
  const cur = start()
  const { next, changed } = applyMarkdown(cur, writeDoc(cur).replace('- two', '- two\n- three'))
  expect(changed).toBe(1)
  for (const i of [0, 1, 2]) expect(next.doc.content![i]).toBe(cur.doc.content![i])
  expect(next.arrows).toEqual(cur.arrows)
  expect(writeDoc(next)).toContain('- three')
})

test('rewording the text around an arrow keeps the arrow', () => {
  const cur = start()
  const id = Object.values(cur.arrows).find((a) => a.label)!.id
  const { next } = applyMarkdown(cur, writeDoc(cur).replace('Hold [the button]', 'Press and hold [the red button]'))
  expect(next.arrows[id]).toEqual(cur.arrows[id])
  expect(quoteOf(next.doc, (next.arrows[id].from as any).text)).toBe('the red button')
  const gone = applyMarkdown(cur, writeDoc(cur).replace(/\[the button\]\(.*?\)/, 'the button'))
  expect(Object.keys(gone.next.arrows)).toHaveLength(1)
})

test('a rewritten picture keeps its size', () => {
  const cur = start()
  const { next } = applyMarkdown(cur, writeDoc(cur).replace('{#home}', '{#home w=50}'))
  expect(next.doc.content![0].attrs).toMatchObject({ w: 50, nw: 1200 })
})

test('edits must match once', () => {
  expect(replaceText('a b c', [{ old: 'b', new: 'x' }])).toBe('a x c')
  expect(() => replaceText('a b b', [{ old: 'b', new: 'x' }])).toThrow(/2 times/)
  expect(() => replaceText('The price is high', [{ old: 'price was', new: 'x' }])).toThrow(/closest line is: The price is high/)
  expect(replaceText('a b b', [{ old: 'b', new: 'x', all: true }])).toBe('a x x')
})

test('an arrow can be asked for by quoting words', () => {
  const cur = start()
  const { next, arrow } = addArrow(cur, { from: 'home@10,20,30,40', to: '"Untouched"', label: 'New' })
  expect(quoteOf(next.doc, (arrow.to as any).text)).toBe('Untouched')
  expect(writeDoc(next)).toContain('[Untouched](#home@10,20,30,40 "New"){back} paragraph.')
  expect(() => addArrow(cur, { from: 'hoem@1,2', to: 'Untouched' })).toThrow(EditError)
  expect(() => markWords(cur.doc, 'o', { type: 'note', id: 'n' })).toThrow(/times/)
})

test('open questions, to-dos and links are found', () => {
  const { next } = applyMarkdown(emptyDoc(), '# T\n\n> [!QUESTION]\n> Who pays?\n\n- [ ] Ask Peter\n- [x] Done\n\n[@Plan](/d/plan-abcd2345) [there](/d/efgh6789#x)')
  expect(summary(next)).toEqual({ items: [{ kind: 'question', text: 'Who pays?' }, { kind: 'todo', text: 'Ask Peter' }], links: ['abcd2345', 'efgh6789'] })
})

test('what points at nothing is dropped, and split words grow back together', () => {
  const text = (t: string, ...ids: string[]) => ({ type: 'text', text: t, ...(ids.length && { marks: ids.map((id) => ({ type: 'anchor', attrs: { id } })) }) })
  const next = prune({
    meta: { title: 'x' }, notes: {},
    doc: { type: 'doc', content: [{ type: 'paragraph', content: [text('Tap '), text('he', 'gone'), text('re'), text(' now', 'ok')] }, { type: 'image', attrs: { id: 'home', src: '/f/a.png' } }] },
    arrows: { a: { id: 'a', from: { text: 'ok' }, to: { block: 'home' } }, b: { id: 'b', from: { text: 'gone' }, to: { block: 'deleted' } } },
  })
  expect(Object.keys(next.arrows)).toEqual(['a'])
  expect(next.doc.content![0].content!.map((c) => c.text)).toEqual(['Tap here', ' now'])
})
