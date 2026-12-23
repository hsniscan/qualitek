import { describe, expect, it } from 'vitest'
import { PROJECT_1 } from '../test/fixtures.ts'
import { fakeApi, ok } from '../test/harness.tsx'
import { createApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import { createRecordsClient, type ReadRecord } from './records-client.ts'

// The answers of .../records/:type (decision 0019, section 1).

const ID = '0190a000-0000-7000-8000-0000000000aa'
const record = {
  ...{ id: ID, version: 3, key: 'S-1 / Örnek Firma', closed: ['sample_file'] },
  values: {
    sample_no: 'S-1',
    sample_owner: { id: ID, name: 'Örnek Firma' },
    sample_part: { items: [{ link: ID, id: ID, key: null, label: null }], hasHidden: true },
  },
  previousKeys: [['S-0', { other: true }]],
}

const read = (answer: unknown): Promise<ApiResult<ReadRecord>> => {
  const { fetchFn } = fakeApi({
    [`GET /api/projects/${PROJECT_1}/records/sample_thing/${ID}`]: ok(answer),
  })
  return createRecordsClient(createApiClient({ fetchFn })).record(PROJECT_1, 'sample_thing', ID)
}
const without = (name: string): object =>
  Object.fromEntries(Object.entries(record).filter(([key]) => key !== name))

describe('a record', () => {
  it.each<[string, object]>([
    ['whole', record],
    ['of a type that does not show earlier keys', without('previousKeys')],
    ['without a key', { ...record, key: null }],
  ])('is read as it was sent: %s', async (_name, sent) => {
    const result = await read(sent)
    expect(result.ok ? result.data : result.error).toEqual(sent)
  })

  it.each<[string, unknown]>([
    ['null', null],
    // Shown as nothing it would look as if the fields were empty.
    ['no word on what is closed', without('closed')],
    ['no version', without('version')],
    ['values that are no fields', { ...record, values: null }],
    ['an earlier key with something else in it', { ...record, previousKeys: [[{ id: ID }]] }],
  ])('%s is refused', async (_name, sent) => {
    const result = await read(sent)
    expect(result.ok ? null : result.error.code).toBe('unknown_error')
  })
})

describe('what a filter can be set to', () => {
  it('is asked for by a part of the name or by ids, and read as it was sent', async () => {
    const key = `POST /api/projects/${PROJECT_1}/records/sample_thing/options`
    const sent = { options: [{ id: ID, label: 'S-1' }], hasMore: false, stamp: 's' }
    const api = fakeApi({ [key]: ok(sent) })
    const client = createRecordsClient(createApiClient({ fetchFn: api.fetchFn }))
    for (const asked of [
      { field: 'owner', search: 'S' },
      { field: 'owner', ids: [ID] },
    ])
      expect(await client.options(PROJECT_1, 'sample_thing', asked)).toEqual({
        ...{ ok: true, data: sent },
      })
    expect(api.calledWith(key).map(({ body }) => body)).toEqual([
      { field: 'owner', search: 'S', for: 'filter' },
      { field: 'owner', ids: [ID], for: 'filter' },
    ])
  })
})

describe('a page of records', () => {
  const under = `POST /api/projects/${PROJECT_1}/records/sample_thing`
  const row = { ...record, oldKey: ['S-0', { other: true }] }

  it('is read as it was sent, and so is their number', async () => {
    const { fetchFn } = fakeApi({
      [`${under}/query`]: ok({ rows: [row, { ...record, key: null }], hasMore: true, stamp: 's' }),
      [`${under}/count`]: ok({ count: 12, stamp: 's' }),
    })
    const client = createRecordsClient(createApiClient({ fetchFn }))
    const asked = { columns: ['sample_no'], filter: { field: 'sample_no', is: 'S-1' }, limit: 2 }
    const page = await client.records(PROJECT_1, 'sample_thing', asked)
    expect(page.ok ? page.data : page.error).toEqual({
      rows: [row, { ...record, key: null }],
      hasMore: true,
      stamp: 's',
    })
    const count = await client.recordCount(PROJECT_1, 'sample_thing', { search: 'S' })
    expect(count.ok ? count.data : count.error).toEqual({ count: 12, stamp: 's' })
  })

  it.each([
    [{ rows: [row], stamp: 's' }],
    [{ rows: [{ id: ID }], hasMore: false, stamp: 's' }],
    [{ rows: null, hasMore: false, stamp: 's' }],
    // Nobody could tell whether these rows belong to the table on screen.
    [{ rows: [row], hasMore: false }],
  ])('that is not whole is refused: %j', async (sent) => {
    const { fetchFn } = fakeApi({ [`${under}/query`]: ok(sent) })
    const client = createRecordsClient(createApiClient({ fetchFn }))
    const page = await client.records(PROJECT_1, 'sample_thing', {})
    expect(page.ok ? null : page.error.code).toBe('unknown_error')
  })
})
