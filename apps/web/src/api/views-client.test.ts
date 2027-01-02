import { describe, expect, it } from 'vitest'
import { PROJECT_1 } from '../test/fixtures.ts'
import { TARIFF } from '../test/form-fixtures.ts'
import { fakeApi, ok } from '../test/harness.tsx'
import type { CellRule } from '../grid/write/cell-rule.ts'
import { changesOf, type CellSpot } from '../grid/write/cell-spot.ts'
import { readCell } from '../grid/write/read-cell.ts'
import { createApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import { createViewsClient, type TableColumn, type TableView } from './views-client.ts'

// The answer of GET .../views/:viewId (decision 0021, section 4).

const label = { tr: 'Örnek', en: 'Sample' }
const column = { path: 'sample_no', label, name: label, type: 'text' }
const table = {
  ...{ id: 'sample_table', stamp: 'a'.repeat(64), recordType: 'sample', label, edit: 'inline' },
  person: '0b7c2f7e-1a7b-4d0e-9a51-6a1d1f3c2b10',
  columns: [
    { ...column, frozen: true, sort: true, filter: true, emptyLabel: label },
    {
      ...{ ...column, path: 'made_on', type: 'date' },
      write: { field: 'made_on', required: true, happened: true },
    },
    {
      ...{ ...column, path: 'size', type: 'number', unit: 'in' },
      write: { field: 'size', required: true, min: 0.125, max: 60, decimals: 3 },
    },
    {
      ...{ ...column, path: 'part', type: 'link' },
      write: { field: 'part', required: false, link: true, key: true, within: ['plan'] },
    },
    {
      ...{ ...column, path: 'company', type: 'party' },
      write: { field: 'company', required: false, owner: true, shares: true },
    },
    {
      ...{ ...column, path: 'hands[1]', type: 'link' },
      write: { field: 'hands', slot: 1, required: false, link: true, only: 'update' },
    },
    {
      ...{ ...column, path: 'k1.result', type: 'choice', list: 'results', summary: true },
      ...{ top: { id: 'checks.k1', label, short: label }, later: 'computed', unit: '%' },
    },
  ],
  create: {
    label,
    carry: [{ path: 'sample_no' }, { path: 'part', with: ['size'] }],
    next: 'sample_no',
    preset: [{ path: 'k1.result', value: 'good', locked: true }],
  },
  others: [{ ...column, path: 'sample_owner', type: 'party', filter: true }],
  lists: { results: [{ id: 'good', label, short: label, active: true, color: 'green' }] },
  filters: ['sample_owner'],
  saved: [{ id: 'f_0123456789ab', label }],
  sort: [{ path: 'sample_no', desc: true }],
  waits: 'rules',
  appliesTo: [label],
  form: TARIFF,
  layout: '3f9a0c71be24',
  exports: { columns: ['sample_no'] },
  imports: {
    entries: [
      {
        ...{ id: 'sample_file', label, mode: 'upsert', match: ['sample_no'] },
        ...{ columns: { 'SAMPLE NO': 'sample_no', RESULT: 'k2.result' } },
        ...{ submits: false, isNumbered: false },
      },
      {
        ...{ id: 'sample_open', label, mode: 'upsert', match: ['sample_no'], columns: {} },
        ...{ submits: false, isNumbered: false },
        standIn: { sample_no: 'batch' },
        open: {
          day: null,
          links: [
            {
              ...{ path: 'batch', type: 'batch', label, key: [{ field: 'batch_no', from: null }] },
              values: [{ field: 'owner', from: 'company', label, isOwner: true }],
              asks: [{ field: 'revision', label }],
            },
          ],
        },
      },
    ],
    rights: { canCreate: false, canUpdate: true },
    others: [
      {
        ...{ ...column, path: 'k2.result', type: 'choice', list: 'results' },
        write: { field: 'checks.result', item: 'k2', required: false },
      },
    ],
  },
  arrangement: { hidden: ['k1.result'], order: [], open: ['checks.k1'], dense: true },
}

const READING = { locale: 'tr', today: '2026-12-23' } as const

const read = (answer: unknown): Promise<ApiResult<TableView>> => {
  const { fetchFn } = fakeApi({
    [`GET /api/projects/${PROJECT_1}/views/sample_table`]: ok(answer),
  })
  return createViewsClient(createApiClient({ fetchFn })).view(PROJECT_1, 'sample_table')
}
const without = (name: string): object =>
  Object.fromEntries(Object.entries(table).filter(([key]) => key !== name))

describe('a table', () => {
  it.each<[string, object]>([
    ['whole', table],
    ['without what is only there when it is needed', { ...without('others'), waits: null }],
    ['without a column', { ...table, columns: [] }],
    ['that no file is uploaded into', { ...table, imports: null }],
    ['that nobody takes out to Excel', { ...table, exports: null }],
    ['that nothing is added to', { ...table, form: null }],
    ['with a form that says no sentence', { ...table, form: { ...TARIFF, sentence: null } }],
  ])('is read as it was sent: %s', async (_name, sent) => {
    const result = await read(sent)
    expect(result.ok ? result.data : result.error).toEqual(sent)
  })

  it('of a server from before has no entry for a file', async () => {
    const result = await read(without('imports'))
    expect(result.ok && result.data.imports).toBeNull()
  })
  it('of a server from before is not taken out to Excel', async () => {
    const result = await read(without('exports'))
    expect(result.ok && result.data.exports).toBeNull()
  })

  it.each<[string, unknown]>([
    ['null', null],
    // Without it nobody would find out that the rights are others now.
    ['no stamp', without('stamp')],
    // Nor that another tab has signed in as somebody else.
    ['no person', without('person')],
    ['no word on what it waits for', without('waits')],
    ['no word on how the person arranged it', without('arrangement')],
    ['a reason to wait nobody knows', { ...table, waits: 'weather' }],
    ['no word on whether records are added', without('form')],
    ['a form without its sections', { ...table, form: { ...TARIFF, sections: undefined } }],
    ['a column without a name', { ...table, columns: [{ path: 'x', label, type: 'text' }] }],
    ['a column that waits for nothing known', { ...table, columns: [{ ...column, later: 'x' }] }],
    ['an option without a word on its use', { ...table, lists: { results: [{ id: 'a', label }] } }],
  ])('%s is refused', async (_name, sent) => {
    const result = await read(sent)
    expect(result.ok ? null : result.error.code).toBe('unknown_error')
  })
})

describe('what a cell takes', () => {
  it('is all the reader and the queue of the cells ask for', async () => {
    const answer = await read(table)
    if (!answer.ok) throw new Error('refused')
    const [, , size, part, , hand] = answer.data.columns
    // the types agree: a rule of a cell and its place are made of what the server says
    const rule = ({ type, unit, write }: TableColumn): CellRule | null => {
      if (write === undefined) return null
      const { decimals, min, max, pattern, required, many, key } = write
      const limits = { decimals, min, max, pattern, many, unit, inKey: key }
      const said = Object.entries(limits).filter(([, value]) => value !== undefined)
      return { type, required, ...Object.fromEntries(said) }
    }
    const spot = (column: TableColumn | undefined): CellSpot | undefined => column?.write
    expect(size && rule(size)).toEqual({
      ...{ type: 'number', required: true, unit: 'in', min: 0.125, max: 60, decimals: 3 },
    })
    expect(size && readCell('3/8', rule(size) as CellRule, READING)).toMatchObject({ value: 0.375 })
    expect(changesOf([{ spot: spot(hand) as CellSpot, value: 'h-1' }])).toEqual({
      hands: { set: [{ slot: 1, id: 'h-1' }] },
    })
    expect(changesOf([{ spot: spot(part) as CellSpot, value: 'p-1' }])).toEqual({
      part: { id: 'p-1' },
    })
  })
})

it('an arrangement is sent whole, with the person the page was opened by', async () => {
  const path = `POST /api/projects/${PROJECT_1}/views/sample_table/arrangement`
  const api = fakeApi({ [path]: ok({}) })
  const asked = {
    person: table.person,
    arrangement: {
      ...{ layout: '3f9a0c71be24', hidden: ['sample_no'], shown: ['k1.result'] },
      ...{ order: [], open: [], dense: false },
    },
  }
  const views = createViewsClient(createApiClient({ fetchFn: api.fetchFn }))
  expect((await views.saveArrangement(PROJECT_1, 'sample_table', asked)).ok).toBe(true)
  expect(api.calledWith(path).map(({ body }) => body)).toEqual([asked])
})
