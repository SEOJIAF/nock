import { expect, test } from 'vitest'
import { without } from '../src/shared/without'

const before = '# A\n\nThe reminder goes out.\n\nAfter a week we call them on the phone and ask if all is well.\n'
const after = '# A\n\nThe email reminder goes out.\n\nAfter a week we call and ask if all is well.\n'
test('takes one change back and keeps what was written since', () => {
  expect(without(after + '\nNew line.\n', after, before)).toBe(before + '\nNew line.\n')
})
test('even when both are in the same sentence', () => {
  expect(without(after.replace('well.', 'well. I added this.'), after, before)).toBe(before.replace('well.', 'well. I added this.'))
})
test('gives up when the place is gone', () => {
  expect(without('# A\n\nSomething else altogether.\n', after, before)).toBe(null)
})
