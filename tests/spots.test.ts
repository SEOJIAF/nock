import { expect, test } from 'vitest'
import { readDoc } from '../src/shared/markdown/read'
import { boxNames, spotNames } from '../src/shared/spots'

test('boxes go by their short name and by what they say', () => {
  const n = boxNames('flowchart LR\n  you[You write] -- quickly --> look{Is it ok?}\n  a-->b(["Round one"])\n  subgraph g1 [A group]\n    look --> undo-it(Undo it)\n  end')
  expect(Object.fromEntries(n)).toEqual({ you: 'You write', look: 'Is it ok?', b: 'Round one', g1: 'A group', 'undo-it': 'Undo it' })
  expect(boxNames('sequenceDiagram\n  participant A as Alice\n  A->>B: hi').get('A')).toBe('Alice')
})
test('boxes with nothing but a name count too', () => {
  const names = spotNames({ type: 'diagram', attrs: { code: 'graph TD\n  Start --> Middle & Side\n  Middle -->|yes| End' } })!
  for (const n of ['Start', 'Middle', 'Side', 'End']) expect(names).toContain(n)
})
test('an arrow to a bar or a box that is not there is told, not guessed', () => {
  const page = (at: string) => `# T\n\nSee [this](#${at}).\n\n\`\`\`chart {#paid type=bar}\nMonth, Web, Mobile\nJan, 1, 2\n\`\`\`\n\n\`\`\`mermaid {#flow}\nflowchart LR\n  a[Sent] --> b[Paid]\n\`\`\`\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n{#cells}\n`
  for (const ok of ['paid@Jan', 'paid@jan/web', 'flow@a', 'flow@Paid', 'cells@B2', 'paid']) expect(readDoc(page(ok)).problems).toEqual([])
  expect(readDoc(page('paid@Feb')).problems[0]).toMatch(/no "Feb" in paid.*Jan/)
  expect(readDoc(page('flow@Lost')).problems[0]).toMatch(/no "Lost" in flow.*Sent/)
  expect(readDoc(page('cells@C9')).problems[0]).toMatch(/B2/)
})
