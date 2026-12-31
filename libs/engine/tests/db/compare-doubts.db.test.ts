// What is doubtful of the rows of a file (decision 0034 §4c), as the records would stand after them.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { AHEAD } from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { change } from '../support.ts'
import { COMPARE_DEFINITION, compared, put, ref, val } from './compare-world.ts'
import type { Cells, Desk } from './compare-world.ts'
import { openWriteDatabase, row } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'

const label = { tr: 'x', en: 'x' }
const DEFINITION = change(
  COMPARE_DEFINITION,
  { at: ['record_types', 'joint', 'fields', 'made_on'], set: f('date', { happened: true }) },
  { at: ['record_types', 'joint', 'fields', 'seen_on'], set: f('date') },
  {
    at: ['rules'],
    set: [
      {
        ...{ id: 'in_turn', module: 'jobs', label, message: label, record_type: 'joint' },
        ...{ on: ['create', 'update'], else: 'warn' },
        when: { all: ['seen_on', 'made_on'].map((field) => ({ field, is_not: null })) },
        check: { field: 'seen_on', gte: 'this.made_on' },
      },
    ],
  },
  { at: ['roles', 'opener', 'hidden_fields', 'joint'], set: ['made_on'] },
)
let db: WriteDatabase
beforeAll(async () => {
  db = await openWriteDatabase(DEFINITION)
})
afterAll(() => db.close())

it('is told of a new row and of one that is there, over what stands, and changes nothing else', async () => {
  const at = await db.project()
  const desk: Desk = { db, at, who: await db.person(at, ['loader']) }
  const [sheet, piece] = [randomUUID(), randomUUID()]
  await put(desk, row('sheet', { sheet_no: 'S-1' }, sheet))
  await put(desk, row('piece', { sheet: { id: sheet }, piece_no: 'P-01' }, piece))
  const joint = { sheet: { id: sheet }, piece: { id: piece }, joint_no: 'W01', kind: 'red' }
  await put(desk, row('joint', { ...joint, made_on: '2020-05-02', seen_on: '2020-05-03' }))
  const cells = (no: string, more: Cells): Cells => ({
    ...{ sheet: ref('S-1'), piece: ref('P-01'), joint_no: val(no), kind: val('red') },
    ...more,
  })
  const rows = [
    cells('W01', { seen_on: val('2020-05-01') }),
    cells('W01', { seen_on: val('2020-05-04') }),
    cells('W02', { made_on: val('2199-01-01') }),
    cells('W03', { made_on: val('2020-05-02'), seen_on: val('2020-05-01') }),
    // a day that is none is a text, and nothing is doubtful of it
    cells('W04', { made_on: val('2020-05-02'), seen_on: { text: '31.31.2020' } }),
  ]
  const told = (await compared(desk, rows)).map(({ is, doubts }) => [is, doubts])
  const late = { path: 'seen_on', rule: 'in_turn' }
  expect(told).toEqual([
    ['differs', [late]],
    ['differs', []],
    ['new', [{ path: 'made_on', rule: AHEAD }]],
    ['new', [late]],
    ['new', []],
  ])
  // the day it was made is closed to them: not a word of what it is compared with
  const blind = { ...desk, who: await db.person(at, ['opener']) }
  const [closed] = await compared(blind, rows)
  expect(closed?.doubts).toEqual([])
})
