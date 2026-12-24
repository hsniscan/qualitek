import { describe, expect, it } from 'vitest'
import { PROJECT_1 } from '../test/fixtures.ts'
import { TARIFF } from '../test/form-fixtures.ts'
import { fakeApi, ok } from '../test/harness.tsx'
import { createApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import { createViewsClient, type TableView } from './views-client.ts'

// The answer of GET .../views/:viewId (decision 0021, section 4).

const label = { tr: 'Örnek', en: 'Sample' }
const column = { path: 'sample_no', label, name: label, type: 'text' }
const table = {
  ...{ id: 'sample_table', stamp: 'a'.repeat(64), recordType: 'sample', label, edit: 'inline' },
  person: '0b7c2f7e-1a7b-4d0e-9a51-6a1d1f3c2b10',
  columns: [
    { ...column, frozen: true, sort: true, filter: true, emptyLabel: label },
    {
      ...{ ...column, path: 'k1.result', type: 'choice', list: 'results', summary: true },
      ...{ top: { id: 'checks.k1', label }, later: 'computed', unit: '%' },
    },
  ],
  others: [{ ...column, path: 'sample_owner', type: 'party', filter: true }],
  lists: { results: [{ id: 'good', label, short: label, active: true, color: 'green' }] },
  filters: ['sample_owner'],
  saved: [{ id: 'f_0123456789ab', label }],
  sort: [{ path: 'sample_no', desc: true }],
  waits: 'rules',
  appliesTo: [label],
  form: TARIFF,
  arrangement: { hidden: ['k1.result'], order: [], open: ['checks.k1'], dense: true },
}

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
    ['that nothing is added to', { ...table, form: null }],
    ['with a form that says no sentence', { ...table, form: { ...TARIFF, sentence: null } }],
  ])('is read as it was sent: %s', async (_name, sent) => {
    const result = await read(sent)
    expect(result.ok ? result.data : result.error).toEqual(sent)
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

it('an arrangement is sent whole, with the person the page was opened by', async () => {
  const path = `POST /api/projects/${PROJECT_1}/views/sample_table/arrangement`
  const api = fakeApi({ [path]: ok({}) })
  const asked = {
    person: table.person,
    arrangement: { hidden: ['sample_no'], order: [], open: [], dense: false },
  }
  const views = createViewsClient(createApiClient({ fetchFn: api.fetchFn }))
  expect((await views.saveArrangement(PROJECT_1, 'sample_table', asked)).ok).toBe(true)
  expect(api.calledWith(path).map(({ body }) => body)).toEqual([asked])
})
