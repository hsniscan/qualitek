// What keeps a record of the ready packages from being deleted: the records that are linked to it (decision 0019 §4,
// decision 0023, NK-3 §5). The table is the one of the decision, written by hand; the packages are read.
import { describe, expect, it } from 'vitest'
import { compileRecords } from '../src/index.ts'
import { readRealDefinition } from './support.ts'

const { types } = compileRecords(readRealDefinition())

/** By the type that is held: the types with a link to it. */
const holdersOf = (target: string): readonly string[] =>
  [...types]
    .filter(([, { fields }]) =>
      [...fields.values()].some((field) => field.type === 'link' && field.to === target),
    )
    .map(([type]) => type)
    .toSorted()

const HELD: Readonly<Record<string, readonly string[]>> = {
  isometric: ['iso_weld_draft', 'ncr', 'punch_item', 'spool', 'weld'],
  spool: ['weld'],
  weld: ['iso_weld_draft', 'ndt_report', 'ndt_request', 'penalty_assignment', 'weld'],
  // a rate says which rule it is of by its number, which is a text and no link
  ndt_rule: [],
}

describe('the records that keep another one from being deleted', () => {
  it.each(Object.entries(HELD))('%s', (type, expected) => {
    expect(types.has(type)).toBe(true)
    expect(holdersOf(type)).toEqual(expected)
  })
})
