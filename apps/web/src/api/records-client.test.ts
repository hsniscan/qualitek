import { describe, expect, it } from 'vitest'
import { PROJECT_1 } from '../test/fixtures.ts'
import { fakeApi, ok } from '../test/harness.tsx'
import { createApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import { createRecordsClient, type ReadRecord } from './records-client.ts'

// The answer of GET .../records/:type/:id (decision 0019, section 1).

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
