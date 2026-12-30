import { expect, test } from 'vitest'
import { schema } from '../src/shared/schema'

test('the schema builds without a browser', () => {
  expect(Object.keys(schema.nodes)).toEqual(expect.arrayContaining(['image', 'chart', 'diagram', 'callout', 'columns', 'table', 'details', 'taskList', 'page']))
  expect(Object.keys(schema.marks)).toEqual(expect.arrayContaining(['anchor', 'note', 'textStyle', 'link', 'code', 'underline']))
})
