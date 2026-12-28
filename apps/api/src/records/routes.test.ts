// The address of one record (decision 0019 §1): what cannot be one never opens the project, and how
// many of them one person may read at the same time.
import { describe, expect, it } from 'vitest'
import { call } from '../test-support/fakes.ts'
import { failure } from '../test-support/installs.ts'
import { COOKIE, inProject, peopleFixture } from '../test-support/people.ts'
import { SAMPLE_TYPE, sampleDefinition } from '../test-support/sample-definition.ts'
import { oneRecordParams } from './record-params.ts'
import { READS_AT_ONCE } from './routes.ts'

const ID = '0190a000-0000-7000-8000-0000000000aa'
const read = (path: Readonly<Record<string, string>>): unknown =>
  oneRecordParams({ path, query: {} })

describe('the address', () => {
  it('has the id of a record type and the id of a record, in small letters', () => {
    expect(read({ type: SAMPLE_TYPE, id: ID.toUpperCase() })).toEqual({
      ok: true,
      value: { type: SAMPLE_TYPE, id: ID },
    })
    // a name every object has is well formed, and no type of the project
    expect(read({ type: 'constructor', id: ID })).toMatchObject({ ok: true })
  })

  it.each([
    [{ type: 'Sample', id: ID }, ['type']],
    [{ type: 'a-b', id: ID }, ['type']],
    [{ type: `a${'b'.repeat(64)}`, id: ID }, ['type']],
    [{ type: SAMPLE_TYPE, id: '1' }, ['id']],
    [{ type: SAMPLE_TYPE, id: `${ID}0` }, ['id']],
    [{ type: '', id: '' }, ['type', 'id']],
    [{}, ['type', 'id']],
  ])('%j is refused', (path, wrong) => {
    const fields = wrong.map((field) => ({ field, rule: 'invalid' }))
    expect(read(path)).toEqual({ ok: false, fields })
  })

  it('that is wrong is answered with 400 before anything is asked', async () => {
    const f = peopleFixture({})
    const res = await call(f.app, inProject(`/records/${SAMPLE_TYPE}/1`), { cookie: COOKIE })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual(
      failure('validation_failed', { fields: [{ field: 'id', rule: 'invalid' }] }),
    )
    expect(f.statements).toEqual([])
  })
})

describe('a list', () => {
  const address = (rest: string): string => inProject(`/records/${rest}`)
  it.each([
    ['Sample/query', {}, 'type'],
    [`${SAMPLE_TYPE}/query`, { limit: 0 }, 'limit'],
    [`${SAMPLE_TYPE}/count`, { limit: 5 }, 'body'],
  ])('%s with %j is answered with 400 before the project is opened', async (rest, body, field) => {
    const f = peopleFixture({})
    const res = await call(f.app, address(rest), { cookie: COOKIE, body })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual(
      failure('validation_failed', { fields: [{ field, rule: 'invalid' }] }),
    )
    expect(f.statements).toEqual([])
  })
})

it('one person reads three at the same time; one more is told so at once', async () => {
  expect(READS_AT_ONCE).toBe(3)
  const f = peopleFixture({
    scope: { accountRole: 'owner' },
    answers: [
      {
        when: /^select document from definition_version/,
        rows: [{ document: sampleDefinition() }],
      },
      { when: /from record r/, rows: [] },
    ],
  })
  const ask = (): Promise<Response> =>
    call(f.app, inProject(`/records/${SAMPLE_TYPE}/${ID}`), { cookie: COOKIE })
  const statuses = (await Promise.all([ask(), ask(), ask(), ask()])).map(({ status }) => status)
  expect(statuses.toSorted()).toEqual([404, 404, 404, 503])
  // a list is one of them as well
  const list = (): Promise<Response> =>
    call(f.app, inProject(`/records/${SAMPLE_TYPE}/query`), { cookie: COOKIE, body: {} })
  const mixed = (await Promise.all([ask(), list(), list(), ask()])).map(({ status }) => status)
  expect(mixed.filter((status) => status === 503)).toHaveLength(1)
  // the places are given back
  expect((await ask()).status).toBe(404)
})
