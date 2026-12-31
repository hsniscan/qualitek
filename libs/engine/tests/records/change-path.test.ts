// Where a change happened (decision 0019 §5): each form is read back as it was written, and nothing else is written.
// What the database takes of it is in change-path.db.test.ts.
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { readChange, writeChange, rolePathOf } from '../../src/index.ts'
import type { ChangePlace } from '../../src/index.ts'
import { madeUpIds, noPlaces, places, wrongColumns, textPlaces } from './change-places.ts'

const ids = madeUpIds()

describe('a place in a record', () => {
  it.each(places(ids).map(([place, columns]) => [place.at, place, columns] as const))(
    '%s: is written as the table says, and read back the same',
    (_at, place, columns) => {
      expect(writeChange(place)).toEqual(columns)
      expect(readChange(columns)).toEqual(place)
    },
  )

  it.each(textPlaces)('a text: %o', (place, columns) => {
    expect(writeChange(place)).toEqual(columns)
    expect(readChange(columns)).toEqual(place)
    expect(`@text.${rolePathOf(columns)}`).toBe(columns.path)
  })

  it('no two are written alike', () => {
    const written = [...places(ids), ...textPlaces].map(([place]) =>
      JSON.stringify(writeChange(place)),
    )
    expect(new Set(written).size).toBe(written.length)
  })

  it.each([...noPlaces(ids), ...wrongColumns(ids)])('%s: is none', (_what, columns) => {
    expect(readChange(columns)).toBeNull()
  })

  it('a table row is named by its id, not by its key: a key may come twice', () => {
    const [before, after] = [randomUUID(), randomUUID()]
    const row = (rowId: string): ChangePlace => ({ at: 'row', field: 'readings', rowId })
    expect(writeChange(row(before)).item).toBe(before)
    expect(writeChange(row(before))).not.toEqual(writeChange(row(after)))
    // the key of a row that belongs to an option is the id of that option
    expect(() => writeChange(row('k1'))).toThrow('not a place')
    expect(() =>
      writeChange({ at: 'cell', field: 'readings', rowId: 'k1', part: 'share' }),
    ).toThrow('not a place')
  })

  it.each<[string, ChangePlace]>([
    ['a path with a dot in it', { at: 'field', field: 'tests.share' }],
    ['a mark', { at: 'field', field: '@created' }],
    ['a group item that is a row id', { at: 'group', field: 't', groupItem: ids.rowId, part: 'p' }],
    ['no link', { at: 'link', field: 'crew', linkId: '' }],
    ['a link by the key of its record', { at: 'link', field: 'crew', linkId: 'ISO-1' }],
    ['a part with a dot in it', { at: 'linkPart', field: 'crew', linkId: ids.linkId, part: 'a.b' }],
    ['an assignment by its party', { at: 'assignment', assignmentId: 'firm' }],
  ])('%s is not written', (_what, place) => {
    expect(() => writeChange(place)).toThrow('not a place')
  })

  it('what it throws does not repeat what it was given', () => {
    const secret = 'FIRMA-1'
    expect(() => writeChange({ at: 'field', field: secret })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(secret) as string }),
    )
  })
})
