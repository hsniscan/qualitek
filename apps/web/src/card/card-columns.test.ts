import { describe, expect, it } from 'vitest'
import type { CardBox, CardField, CardTab } from '../api/card-schemas.ts'
import { writtenColumns } from './card-columns.ts'
import { boxesToDraw, unmetWithout, type RecordOnCard } from './card-lines.ts'
import { CARE, fieldOf } from './test-card.ts'

// Which values of a card can be written, by the names a table has for them (Y1), and what is drawn whatever its
// condition says while somebody writes it (Y7).

const written = (field: CardField, write: object): CardField => ({
  ...field,
  write: { field: field.path, required: false, ...write },
})
const boxOf = (box: object): CardBox => ({ id: 'box', label: null, ...box }) as unknown as CardBox
const tabOf = (...boxes: CardBox[]): CardTab => ({ id: 'general', label: null, boxes })
const [column] = CARE.columns
if (column === undefined) throw new Error('the group has no column')

describe('the columns of a card', () => {
  it('are the fields of the boxes that take something, and no others', () => {
    const tab = tabOf(
      boxOf({
        kind: 'facts',
        fields: [written(fieldOf('soil', 'Toprak'), {}), fieldOf('age', 'Yaş')],
      }),
      boxOf({
        kind: 'links',
        fields: [written(fieldOf('crew', 'Ekip', 'link'), { link: true, through: true })],
      }),
    )
    expect(writtenColumns({ tabs: [tab] }).map(({ path }) => path)).toEqual(['soil'])
  })

  it('name a place of a link by its heading too', () => {
    const top = { id: 'crew:root', label: { tr: 'Kök', en: 'Root' } }
    const field = written(fieldOf('crew[1]', 'Kişi 2', 'link'), { field: 'crew', slot: 1 })
    const box = boxOf({ kind: 'places', field: 'crew', fields: [{ ...field, top }] })
    const [found] = writtenColumns({ tabs: [tabOf(box)] })
    expect(found?.name['tr']).toBe('Kök, Kişi 2')
    expect(found?.write).toMatchObject({ field: 'crew', slot: 1 })
  })

  it('are one for each row of a group, with its item, but not where the row has none', () => {
    const own = { ...column, write: { field: `${CARE.group}.${column.path}`, required: false } }
    const rows = CARE.rows.map((row, at) => (at === 0 ? { ...row, without: [column.path] } : row))
    const found = writtenColumns({ tabs: [tabOf({ ...CARE, columns: [own], rows })] })
    const items = CARE.rows.slice(1).map(({ item }) => item)
    expect(found.map(({ path }) => path)).toEqual(items.map((item) => `${item}.${column.path}`))
    expect(found.map(({ write }) => write?.item)).toEqual(items)
  })
})

describe('a value somebody is writing', () => {
  const record: RecordOnCard = {
    ...{ id: 'tree-1', version: 1, key: null, closed: [], unmet: [] },
    values: { [CARE.group]: {} },
  }
  const box = { ...CARE, onlyFilled: true as const }

  it('keeps its row in a group, though nothing stands in it any more', () => {
    const item = CARE.rows[1]?.item ?? ''
    const held = new Set([`${item}.${column.path}`])
    const rowsOf = (all?: ReadonlySet<string>): readonly string[] =>
      boxesToDraw(tabOf(box), record, [], all).flatMap((one) =>
        one.kind === 'group' ? one.rows.map((row) => row.item) : [],
      )
    expect(rowsOf()).toEqual([])
    expect(rowsOf(held)).toEqual([item])
  })

  it('stays when its condition does not hold, also as a place of a link', () => {
    expect(unmetWithout(['crew', 'reason', 'k1.why'], new Set(['crew[1]', 'k1.why']))).toEqual([
      'reason',
    ])
  })
})
