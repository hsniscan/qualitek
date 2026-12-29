import { describe, expect, it } from 'vitest'
import { PROJECT_1 } from '../test/fixtures.ts'
import { fail, fakeApi, ok } from '../test/harness.tsx'
import { createApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import {
  createRecordsClient,
  type ReadRecord,
  type RecordsClient,
  LONG_REQUEST_TIMEOUT_MS,
} from './records-client.ts'

// The answers of .../records/:type (decision 0019, section 1).

const ID = '0190a000-0000-7000-8000-0000000000aa'
const LINKER = { type: 'sample_thing', label: { tr: 'Örnek', en: 'Sample' }, id: ID, key: null }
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

  it('and a cell: with the rest of the row, and what tells two of them apart', async () => {
    const key = `POST /api/projects/${PROJECT_1}/records/sample_thing/options`
    const label = { tr: 'Örnek', en: 'Sample' }
    const sent = {
      options: [
        { id: ID, label: 'S-1', values: { zone: 'north' } },
        { id: PROJECT_1, label: 'S-2', shares: true },
      ],
      ...{ hasMore: true, stamp: 's' },
      describe: {
        columns: [{ path: 'zone', label, type: 'choice', list: 'zones' }],
        lists: { zones: [{ id: 'north', label, active: true }] },
      },
    }
    const api = fakeApi({ [key]: ok(sent) })
    const client = createRecordsClient(createApiClient({ fetchFn: api.fetchFn }))
    const asked = { field: 'part', for: 'write', search: 'S', with: { plan: ID } } as const
    expect(await client.options(PROJECT_1, 'sample_thing', asked)).toEqual({ ok: true, data: sent })
    expect(api.calledWith(key).map(({ body }) => body)).toEqual([asked])
  })
})

describe('the rules of a table and the records that stand', () => {
  const USED = [{ id: ID, records: 2 }]
  const FILLS = `/api/projects/${PROJECT_1}/fills/sample_rule`
  const clientOf = (key: string, sent: object): RecordsClient => {
    const { fetchFn } = fakeApi({ [key]: ok(sent) })
    return createRecordsClient(createApiClient({ fetchFn }))
  }

  it.each<[string, object]>([
    [
      'how many',
      { types: [{ ...{ type: 'sample_thing', changes: 3, kept: 1 }, used: USED }], seen: 's' },
    ],
    ['too many', { tooMany: true, seen: 's' }],
  ])('are counted, and read as they were sent: %s', async (_name, sent) => {
    const client = clientOf(`GET ${FILLS}`, sent)
    expect(await client.countFills(PROJECT_1, 'sample_rule')).toEqual({ ok: true, data: sent })
  })

  it('are written, and the answer to a request that came before is read too', async () => {
    const sent = {
      ...{ operationId: ID, replayed: true },
      types: [{ type: 'sample_thing', changed: 3 }],
    }
    const client = clientOf(`POST ${FILLS}/apply`, sent)
    const asked = { requestId: ID, person: ID, seen: 's' }
    expect(await client.applyFills(PROJECT_1, 'sample_rule', asked)).toEqual({
      ...{ ok: true, data: sent },
    })
  })
})

describe('what somebody types', () => {
  it('into cells is asked for as something to write, and answered one by one', async () => {
    const key = `POST /api/projects/${PROJECT_1}/records/sample_thing/options`
    const sent = {
      resolved: [{ id: ID }, { missing: true }, { many: true }, { elsewhere: true }],
      stamp: 's',
    }
    const api = fakeApi({ [key]: ok(sent) })
    const client = createRecordsClient(createApiClient({ fetchFn: api.fetchFn }))
    const resolve = [{ text: 'S-1', with: { plan: ID } }, { text: 'S-2' }, { text: 'S-3' }]
    const found = await client.resolve(PROJECT_1, 'sample_thing', { field: 'part', resolve })
    expect(found).toEqual({ ok: true, data: sent })
    expect(api.calledWith(key).map(({ body }) => body)).toEqual([
      { field: 'part', for: 'write', resolve },
    ])
  })

  it('into the search gives records of every type', async () => {
    const key = `POST /api/projects/${PROJECT_1}/record-search`
    const row = { type: 'sample_thing', id: ID, key: 'S-1' }
    const sent = {
      rows: [row, { ...row, oldKey: ['S-0', { other: true }] }],
      ...{ hasMore: true, stamp: 's' },
    }
    const api = fakeApi({ [key]: ok(sent) })
    const client = createRecordsClient(createApiClient({ fetchFn: api.fetchFn }))
    const asked = { text: 'S-', limit: 2 }
    expect(await client.searchNumbers(PROJECT_1, asked)).toEqual({ ok: true, data: sent })
    expect(api.calledWith(key).map(({ body }) => body)).toEqual([asked])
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

describe('what this person may do with a record', () => {
  const under = `POST /api/projects/${PROJECT_1}/records/sample_thing`

  it('is said once for the rows that have the same rights, and read by each', async () => {
    const can = { delete: true, assign: false }
    const rows = [
      { ...record, can: { ...can, writable: 0 } },
      { ...record, can: { delete: false, assign: false, writable: 1 } },
      { ...record, can: { ...can, writable: 0 } },
      // in the bin nothing is said of it; and a list that is not there opens nothing
      record,
      { ...record, can: { ...can, writable: 7 } },
    ]
    const sent = { rows, writableSets: [['sample_no', 'sides.sample_no'], []] }
    const { fetchFn } = fakeApi({ [`${under}/query`]: ok({ ...sent, hasMore: false, stamp: 's' }) })
    const client = createRecordsClient(createApiClient({ fetchFn }))
    const page = await client.records(PROJECT_1, 'sample_thing', {})
    const lists = page.ok ? page.data.rows.map((one) => one.can?.writable) : page.error
    expect(lists).toEqual([
      ['sample_no', 'sides.sample_no'],
      [],
      ['sample_no', 'sides.sample_no'],
      undefined,
      [],
    ])
  })
})

describe('writing records', () => {
  const under = `POST /api/projects/${PROJECT_1}/records/sample_thing`
  const frame = { requestId: ID, person: ID }
  const wrote = { operationId: ID, record, warnings: [] }

  it('one record: each thing has its own address, and is answered with the record', async () => {
    const gone = { ...wrote, record: null }
    const back = { ...wrote, notRestored: [{ id: ID, path: 'sample_part' }] }
    const api = fakeApi({
      [`${under}/create`]: ok(wrote),
      [`${under}/${ID}/update`]: ok({ ...wrote, replayed: true }),
      [`${under}/${ID}/delete`]: ok(gone),
      [`${under}/${ID}/restore`]: ok(back),
    })
    const client = createRecordsClient(createApiClient({ fetchFn: api.fetchFn }))
    const at = [PROJECT_1, 'sample_thing'] as const
    const change = { ...frame, version: 3, changes: { sample_no: 'S-2' } }
    const answers = [
      await client.createRecord(...at, { ...frame, id: ID, values: { sample_no: 'S-1' } }),
      await client.updateRecord(...at, ID, change),
      await client.deleteRecord(...at, ID, { ...frame, version: 4 }),
      await client.restoreRecord(...at, ID, frame),
    ]
    expect(answers.map((a) => (a.ok ? a.data : a.error))).toEqual([
      ...[wrote, { ...wrote, replayed: true }, gone, back],
    ])
  })

  it('many: what was written, and of the same request again what became of it', async () => {
    const answer = {
      ...{ operationId: ID, written: [{ id: ID, version: 4 }], unchanged: [], warnings: [] },
      skipped: [{ id: ID, code: 'version_conflict', fields: [] }],
    }
    const can = { delete: true, assign: true, writable: 0 }
    const again = {
      ...{ operationId: ID, replayed: true, notWritten: [ID], warnings: [] },
      ...{ records: [{ ...record, can }], writableSets: [['sample_no']] },
    }
    const read = async (sent: object): Promise<unknown> => {
      const { fetchFn } = fakeApi({ [`${under}/batch`]: ok(sent) })
      const client = createRecordsClient(createApiClient({ fetchFn }))
      const items = [{ op: 'delete', id: ID, version: 1 }] as const
      const result = await client.writeRecords(PROJECT_1, 'sample_thing', { ...frame, items })
      return result.ok ? result.data : result.error.code
    }
    expect(await read(answer)).toEqual(answer)
    expect(await read(again)).toMatchObject({
      ...{ replayed: true, notWritten: [ID] },
      records: [{ id: ID, can: { ...can, writable: ['sample_no'] } }],
    })
    // nobody could tell what was written
    expect(await read({ operationId: ID, written: [], warnings: [] })).toBe('unknown_error')
  })

  it.each<[string, object, object | undefined]>([
    ['version_conflict', { record }, { now: record }],
    ['version_conflict', { record: { id: ID } }, undefined],
    [
      'key_taken',
      { fields: [{ path: 'sample_no', code: 'duplicate' }], record: { id: ID, key: 'S-1' } },
      { fields: [{ path: 'sample_no', code: 'duplicate' }], holder: { id: ID, key: 'S-1' } },
    ],
    [
      'record_linked',
      { records: [LINKER], hasHidden: true },
      { linkers: [LINKER], hasHidden: true },
    ],
    [
      'validation_failed',
      { fields: [{ path: 'sample_part', index: 1, code: 'link_not_found' }] },
      { fields: [{ path: 'sample_part', index: 1, code: 'link_not_found' }] },
    ],
    // of these the code says everything
    ['record_deleted', { record }, undefined],
  ])('%s says what else the server told: %j', async (code, details, told) => {
    const { fetchFn } = fakeApi({
      [`${under}/${ID}/update`]: fail(409, code, details),
    })
    const client = createRecordsClient(createApiClient({ fetchFn }))
    const asked = { ...frame, version: 1, changes: {} }
    const result = await client.updateRecord(PROJECT_1, 'sample_thing', ID, asked)
    expect(result.ok).toBe(false)
    if (!result.ok) expect([result.error.code, result.error.recordRefusal]).toEqual([code, told])
  })
})

describe('the history and the operations', () => {
  const operation = {
    ...{ operationId: ID, kind: 'edit', actor: { other: true }, at: '2026-12-24T09:00:00.000Z' },
    changes: [
      { path: 'sample_no', old: null, new: 'S-1', byEngine: false },
      {
        ...{ path: 'sample_part', link: ID, old: { id: ID, key: 'P', position: 0, deleted: true } },
        ...{ new: null, byEngine: true },
      },
    ],
  }
  const listed = {
    ...{ id: ID, kind: 'revert', actor: { id: ID, name: 'Örnek Kişi' }, at: operation.at },
    ...{ reverts: null, state: 'open', canRevert: true, detail: null, records: 3 },
  }
  const undone = {
    ...{ operationId: ID, reverted: 2 },
    skipped: [
      ...[{ type: 'sample_thing', id: ID, key: 'S-1', code: 'linked', whole: true, fields: [] }],
      {
        ...{ type: 'sample_thing', id: ID, key: null, code: 'changed', whole: false },
        fields: [{ path: 'sample_no' }, { path: 'sample_group.a', item: 'one' }],
      },
    ],
  }
  const client = (key: string, answer: unknown): RecordsClient => {
    const api = fakeApi({
      [`${key.split(' ')[0] ?? ''} /api/projects/${PROJECT_1}/${key.split(' ')[1] ?? ''}`]:
        ok(answer),
    })
    return createRecordsClient(createApiClient({ fetchFn: api.fetchFn }))
  }

  it('are read as they were sent, page by page', async () => {
    const label = { tr: 'örnek', en: 'sample' }
    const history = {
      operations: [{ ...operation, opened: true }],
      fields: [
        { path: 'sample_no', name: label, type: 'choice', list: 'sample_list' },
        { path: 'sample_part', position: 0, name: label, type: 'link', many: true },
        { path: 'sample_group.a', item: 'one', name: label, type: 'number', unit: 'mm' },
      ],
      lists: { sample_list: [{ id: 'one', label, active: true }] },
      ...{ next: ID, stamp: 's' },
    }
    const page = client(`GET records/sample_thing/${ID}/history?limit=20&before=${ID}`, history)
    const asked = { limit: 20, before: ID }
    expect(await page.recordHistory(PROJECT_1, 'sample_thing', ID, asked)).toEqual({
      ...{ ok: true, data: history },
    })
    const operations = { operations: [listed], next: null }
    expect(await client('GET operations', operations).operations(PROJECT_1)).toEqual({
      ...{ ok: true, data: operations },
    })
  })

  it('an undoing says what it left, and one that was sent before says only that it was done', async () => {
    const frame = { requestId: ID, person: ID }
    for (const answer of [undone, { operationId: ID, reverted: 2, skipped: [], replayed: true }]) {
      const page = client(`POST operations/${ID}/revert`, answer)
      expect(await page.revertOperation(PROJECT_1, ID, frame)).toEqual({ ok: true, data: answer })
    }
  })

  it('what the rules do to all the records, and undoing it, is waited for longer than any other request', async () => {
    const options: unknown[] = []
    const api = {
      request: (...sent: unknown[]) => {
        options.push(sent[4])
        return Promise.resolve({ ok: false, error: { code: 'network_error' } })
      },
    } as unknown as Parameters<typeof createRecordsClient>[0]
    const page = createRecordsClient(api)
    const frame = { requestId: ID, person: ID }
    await page.revertOperation(PROJECT_1, ID, frame)
    const record = { type: 'sample_thing', id: ID, columns: [] }
    await page.revertOperation(PROJECT_1, ID, { ...frame, record })
    await page.applyFills(PROJECT_1, 'sample_rule', { ...frame, seen: 's' })
    await page.countFills(PROJECT_1, 'sample_rule')
    const long = { timeoutMs: LONG_REQUEST_TIMEOUT_MS }
    expect(options).toMatchObject([long, {}, long, long])
    expect(options[1]).toEqual({})
  })

  it('an undoing that does not say whether a whole record stays is refused', async () => {
    const skipped = undone.skipped.map((one) => ({ ...one, whole: undefined }))
    const page = client(`POST operations/${ID}/revert`, { ...undone, skipped })
    const result = await page.revertOperation(PROJECT_1, ID, { requestId: ID, person: ID })
    expect(result.ok ? null : result.error.code).toBe('unknown_error')
  })

  it.each([
    ['no word on who did it', { ...listed, actor: undefined }],
    ['no word on whether it can be undone', { ...listed, canRevert: undefined }],
  ])('%s is refused', async (_name, sent) => {
    const result = await client('GET operations', { operations: [sent], next: null }).operations(
      PROJECT_1,
    )
    expect(result.ok ? null : result.error.code).toBe('unknown_error')
  })
})

// The three answers of a card (decision 0032).
describe('a card', () => {
  const CARD = {
    ...{ type: 'sample_thing', label: { tr: 'Örnek' }, stamp: 's', person: ID },
    header: { fields: [{ path: 'sample_no', label: {}, type: 'text' }], namedBy: ['sample_part'] },
    lists: { colours: [{ id: 'red', label: { tr: 'Kırmızı' }, active: true }] },
    tabs: [
      {
        ...{ id: 'general', label: null },
        boxes: [
          { kind: 'facts', id: 'rest', label: null, fields: [] },
          { kind: 'history', id: 'history', label: null },
        ],
      },
    ],
  }
  const RECORDS = `/api/projects/${PROJECT_1}/records/sample_thing/${ID}`
  const GROUP = { type: 'other_thing', field: 'part', label: {}, columns: [], lists: {} }
  const clientOf = (key: string, answer: unknown): RecordsClient => {
    const { fetchFn } = fakeApi({ [key]: ok(answer) })
    return createRecordsClient(createApiClient({ fetchFn }))
  }

  it('is asked for by the type', async () => {
    const client = clientOf(`GET /api/projects/${PROJECT_1}/cards/sample_thing`, CARD)
    expect(await client.card(PROJECT_1, 'sample_thing')).toEqual({ ok: true, data: CARD })
  })

  it('says what is written into a field as a table does, and only in the box of the field', async () => {
    const write = { field: 'sample_part', slot: 1, link: true, required: false, within: ['area'] }
    const field = { path: 'sample_part[1]', label: {}, type: 'link' }
    const typed = { ...field, write }
    const boxesOf = (own: object, other: object): readonly object[] => {
      const box = (id: string): object => ({ id, label: null })
      return [
        { kind: 'facts', ...box('rest'), fields: [own] },
        { kind: 'places', ...box('p'), field: 'sample_part', fields: [own], through: [other] },
        { kind: 'links', ...box('l'), fields: [{ ...own, through: [other] }] },
        { kind: 'group', ...box('g'), group: 'ends', columns: [own], rows: [] },
        { kind: 'rows', ...box('r'), field: 'log', columns: [other] },
      ]
    }
    const cardWith = (own: object, other: object): object => ({
      ...CARD,
      header: { fields: [other] },
      tabs: [{ id: 'general', label: null, boxes: boxesOf(own, other) }],
    })
    const url = `GET /api/projects/${PROJECT_1}/cards/sample_thing`
    const told = await clientOf(url, cardWith(typed, typed)).card(PROJECT_1, 'sample_thing')
    expect(told).toEqual({ ok: true, data: cardWith(typed, field) })
    const wrong = cardWith({ ...field, write: { field: 'sample_part' } }, field)
    expect((await clientOf(url, wrong).card(PROJECT_1, 'sample_thing')).ok).toBe(false)
  })

  it('is no card with a box nobody knows here', async () => {
    const tabs = [{ id: 'general', label: null, boxes: [{ kind: 'map', id: 'm', label: null }] }]
    const client = clientOf(`GET /api/projects/${PROJECT_1}/cards/sample_thing`, { ...CARD, tabs })
    expect((await client.card(PROJECT_1, 'sample_thing')).ok).toBe(false)
  })

  it('has the record with its stamp and what does not hold on it; without them it is none', async () => {
    const whole = { ...record, stamp: 's', unmet: ['k1.reason'] }
    const answer = await clientOf(`GET ${RECORDS}`, whole).cardRecord(PROJECT_1, 'sample_thing', ID)
    expect(answer).toEqual({ ok: true, data: whole })
    const without_ = clientOf(`GET ${RECORDS}`, record)
    expect((await without_.cardRecord(PROJECT_1, 'sample_thing', ID)).ok).toBe(false)
  })

  it('has the records that point to it, and what comes after one of them', async () => {
    const first = { stamp: 's', groups: [{ ...GROUP, count: 1000, isMore: true, hasMore: true }] }
    const groups = [{ ...first.groups[0], records: [] }]
    const all = { ...first, groups }
    expect(
      await clientOf(`GET ${RECORDS}/linked`, all).linkedRecords(PROJECT_1, 'sample_thing', ID),
    ).toEqual({ ok: true, data: all })
    const further = { stamp: 's', groups: [{ ...GROUP, hasMore: false, records: [] }] }
    const page = { group: 'other_thing.part', after: ID }
    const key = `GET ${RECORDS}/linked?group=other_thing.part&after=${ID}`
    const client = clientOf(key, further)
    expect(await client.linkedRecords(PROJECT_1, 'sample_thing', ID, page)).toEqual({
      ...{ ok: true, data: further },
    })
  })
})
