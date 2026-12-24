// Opening records over HTTP on a real database and the repository's own packages (decision 0019 §1, §4):
// the answers and their codes, the same request again, and that a write which waits for a row keeps no
// connection. What is written and who is in the way is tested in the engine (records-write*.db.test.ts).
import { randomUUID } from 'node:crypto'
import { withClient } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, captureLogger } from '../test-support/fakes.ts'
import { failure, installed, ownedProject, postInstall } from '../test-support/installs.ts'
import {
  newMember,
  newParty,
  personOf,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { asOwner } from '../test-support/projects.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
const { logger, text: logged } = captureLogger()
let app: Hono
let place: Place
let builder: Person
let sub: Person
let us: string
let staff: string

const member = (role: string, partyId: string): Promise<Person> =>
  newMember(app, harness().db, place, { roleKeys: [role], partyId })

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: packagesDeps(loadCatalog()), logger }).app
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  place = { ...own, page: personOf(app, own.user).page }
  us = await newParty(place, 'subcontractor')
  staff = await newParty(place, 'main_contractor')
  builder = await member('construction_engineer', staff)
  sub = await member('subcon_quality', us)
})
afterAll(async () => {
  await h?.close()
})

interface Sent {
  readonly requestId?: string
  readonly person?: string
  readonly columns?: readonly string[]
}
type Answer = Readonly<Record<string, unknown>>

async function send(
  { user }: Pick<Person, 'user'>,
  path: string,
  body: object,
  { requestId = randomUUID(), person = user.id, columns }: Sent = {},
): Promise<readonly [status: number, answer: Answer]> {
  const res = await call(app, `/api/projects/${place.projectId}/records/${path}`, {
    body: { requestId, person, ...body, ...(columns === undefined ? {} : { columns }) },
    cookie: user.cookie,
  })
  return [res.status, (await res.json()) as Answer]
}
const create = (
  who: Pick<Person, 'user'>,
  type: string,
  values: object,
  { id = randomUUID(), ...more }: Sent & { readonly id?: string } = {},
): ReturnType<typeof send> => send(who, `${type}/create`, { id, values }, more)

/** What an answer that is no refusal carries. */
const dataIn = ([status, answer]: readonly [number, Answer]): Answer => {
  if (status >= 300) throw new Error(`${String(status)} ${JSON.stringify(answer)}`)
  return answer['data'] as Answer
}
/** A record of the builder; its id. */
async function there(type: string, values: object): Promise<string> {
  const id = randomUUID()
  dataIn(await create(builder, type, values, { id }))
  return id
}
const drawing = (iso_no: string): Promise<string> =>
  there('isometric', { iso_no, revision: '0', fabrication_company: us })
const weldOn = (iso: string, weld_no: string, more: object = {}): object => ({
  ...{ company: us, iso: { id: iso }, weld_no, weld_type: 'bw', ...more },
})
const count = async (table: string): Promise<number> =>
  (
    await query(harness().db, `select 1 as n from ${table} where project_id = $1`, [
      place.projectId,
    ])
  ).length

describe('one record', () => {
  it('is answered as it is read, and whoever may see it reads the same', async () => {
    const iso = await drawing('ISO-1')
    const spool = await there('spool', { iso: { id: iso }, spool_no: 'SP01', company: us })
    const values = weldOn(iso, 'W01', { spool: { id: spool }, size_inch: 6.5 })
    const id = randomUUID()
    const answer = await create(builder, 'weld', values, { id })
    expect(answer[0]).toBe(201)
    const { record, warnings, operationId } = dataIn(answer)
    expect(warnings).toEqual([])
    expect(operationId).toMatch(/^[\da-f-]{36}$/u)
    expect(record).toMatchObject({
      ...{ id, version: 1, key: 'ISO-1 / SP01 / W01' },
      values: { weld_no: 'W01', size_inch: 6.5, rt_category: 'process', company: { id: us } },
    })
    const read = await builder.page.record(place.projectId, 'weld', id)
    expect(read).toEqual({ ok: true, data: record })
    expect(await sub.page.record(place.projectId, 'weld', id)).toMatchObject({ ok: true })
  })

  it('sent again is answered with the record and written once', async () => {
    const iso = await drawing('ISO-2')
    const [requestId, id] = [randomUUID(), randomUUID()]
    const first = await create(builder, 'weld', weldOn(iso, 'W01'), { requestId, id })
    const before = await count('operation')
    const again = await create(builder, 'weld', weldOn(iso, 'W01'), { requestId, id })
    expect([first[0], again[0]]).toEqual([201, 200])
    expect(dataIn(again)).toEqual({ ...dataIn(first), replayed: true })
    expect(await count('operation')).toBe(before)
  })

  it('is not said to be written when its request wrote another one before', async () => {
    const iso = await drawing('ISO-7')
    const [requestId, first] = [randomUUID(), randomUUID()]
    dataIn(await create(builder, 'weld', weldOn(iso, 'W01'), { requestId, id: first }))
    const before = await count('record')
    for (const [type, values] of [
      ['weld', weldOn(iso, 'W02')],
      ['line', { line_no: 'L-7' }],
    ] as const)
      expect(await create(builder, type, values, { requestId })).toEqual([
        409,
        failure('request_taken'),
      ])
    expect(await count('record')).toBe(before)
  })

  it('of a request that wrote many is answered with itself, not with the first of them', async () => {
    const [requestId, a, b] = [randomUUID(), randomUUID(), randomUUID()]
    const lines = [
      { id: a, values: { line_no: 'L-8' } },
      { id: b, values: { line_no: 'L-9' } },
    ]
    const items = lines.map((line) => ({ op: 'create', ...line }))
    dataIn(await send(builder, 'line/batch', { items }, { requestId }))
    const again = await create(builder, 'line', { line_no: 'L-9' }, { requestId, id: b })
    expect(dataIn(again)).toMatchObject({ replayed: true, record: { id: b, key: 'L-9' } })
  })

  it('shows the columns that are asked for; one that is closed or unknown stops nothing', async () => {
    const iso = await drawing('ISO-3')
    const columns = ['weld_no', 'iso.revision', 'sides.heat_no', 'no_such_field']
    const record = dataIn(await create(builder, 'weld', weldOn(iso, 'W01'), { columns }))[
      'record'
    ] as { readonly values: object }
    expect(Object.keys(record.values).toSorted()).toEqual(['iso', 'weld_no'])
    expect(record.values).toMatchObject({ iso: { items: [{ values: { revision: '0' } }] } })
  })

  it('that is refused says why, and nothing of it is written', async () => {
    const iso = await drawing('ISO-4')
    const other = await drawing('ISO-5')
    const spool = await there('spool', { iso: { id: other }, spool_no: 'SP01', company: us })
    const taken = await there('weld', weldOn(iso, 'W01'))
    const before = [await count('record'), await count('operation')]
    const told = async (
      type: string,
      values: object,
      more: Sent = {},
      who = builder,
    ): Promise<readonly [number, unknown]> => {
      const [status, { error }] = await create(who, type, values, more)
      return [status, error]
    }
    const fields = (...all: readonly (readonly [string, string])[]): object => ({
      details: { fields: all.map(([path, code]) => ({ path, code })) },
    })
    expect(await told('weld', { ...weldOn(iso, 'W02'), weld_type: 'x', nobody: 1 })).toEqual([
      400,
      {
        code: 'validation_failed',
        ...fields(['weld_type', 'unknown_option'], ['nobody', 'unknown_field']),
      },
    ])
    expect(await told('weld', weldOn(iso, 'W02', { spool: { id: spool } }))).toEqual([
      400,
      {
        code: 'validation_failed',
        ...fields(['spool', 'link_mismatch'], ['iso', 'link_mismatch']),
      },
    ])
    expect(await told('weld', weldOn(iso, 'w01'))).toEqual([
      409,
      {
        code: 'key_taken',
        details: {
          fields: ['iso', 'spool', 'weld_no'].map((path) => ({ path, code: 'duplicate' })),
          record: { id: taken, key: 'ISO-4 / W01' },
        },
      },
    ])
    expect(await told('weld', weldOn(iso, 'W03'), {}, sub)).toEqual([403, { code: 'forbidden' }])
    expect(await told('no_such_type', {})).toEqual([404, { code: 'not_found' }])
    expect(await told('weld', weldOn(iso, 'W03'), { person: sub.user.id })).toEqual([
      409,
      { code: 'person_changed' },
    ])
    expect([await count('record'), await count('operation')]).toEqual(before)
  })

  it('with an id that is taken is refused, here and in another project', async () => {
    const id = await drawing('ISO-6')
    const same = await create(builder, 'line', { line_no: 'L-1' }, { id })
    expect(same).toEqual([409, failure('id_taken')])
    const stranger = await ownedProject(app)
    await installed(app, stranger, ['core', 'welding', 'piping'])
    const res = await call(app, `/api/projects/${stranger.projectId}/records/line/create`, {
      body: {
        ...{ requestId: randomUUID(), person: stranger.user.id, id },
        values: { line_no: 'L-1' },
      },
      cookie: stranger.user.cookie,
    })
    expect([res.status, await res.json()]).toEqual([409, failure('id_taken')])
  })
})

describe('many records', () => {
  const item = (values: object, id: string = randomUUID()): object => ({ op: 'create', id, values })

  it('are written in one operation, and those that are wrong are named', async () => {
    const iso = await drawing('ISO-10')
    const [good, wrong, twice] = [randomUUID(), randomUUID(), randomUUID()]
    const items = [
      item(weldOn(iso, 'W01'), good),
      item(weldOn(iso, 'W02', { size_inch: 'six' }), wrong),
      item(weldOn(iso, 'W01'), twice),
    ]
    const requestId = randomUUID()
    const { operationId, ...answer } = dataIn(
      await send(builder, 'weld/batch', { items }, { requestId }),
    )
    expect(answer).toMatchObject({
      ...{ written: [{ id: good, version: 1 }], warnings: [] },
      skipped: [
        {
          ...{ id: wrong, code: 'validation_failed' },
          fields: [{ path: 'size_inch', code: 'wrong_type' }],
        },
        { id: twice, code: 'key_taken', record: { id: good, key: 'ISO-10 / W01' } },
      ],
    })
    const sent = { requestId, columns: ['weld_no'] }
    const again = dataIn(await send(builder, 'weld/batch', { items }, sent))
    expect(again).toMatchObject({
      ...{ operationId, replayed: true, notWritten: [wrong, twice] },
      records: [{ id: good, version: 1, key: 'ISO-10 / W01', values: { weld_no: 'W01' } }],
    })
  })

  it('need the right to open them, as one does', async () => {
    const items = [item({ iso_no: 'X', revision: '0' })]
    expect(await send(sub, 'isometric/batch', { items })).toEqual([403, failure('forbidden')])
    expect(await send(sub, 'no_such_type/batch', { items })).toEqual([404, failure('not_found')])
  })

  it('too many are refused as a whole, and more than the usual body is let through', async () => {
    const lines = (n: number, tag: string): object => ({
      items: Array.from({ length: n }, (_v, i) => item({ line_no: `${tag}-${String(i)}` })),
    })
    expect(JSON.stringify(lines(900, 'A')).length).toBeGreaterThan(64 * 1024)
    const { written } = dataIn(await send(builder, 'line/batch', lines(900, 'A')))
    expect(written).toHaveLength(900)
    expect(await send(builder, 'line/batch', lines(1001, 'B'))).toEqual([
      413,
      failure('payload_too_large'),
    ])
    const [status] = await create(builder, 'line', { line_no: 'x'.repeat(70_000) })
    expect(status).toBe(413)
  })
})

describe('a record that needs a field the person does not see', () => {
  it('is refused without a word about the field; the log says which', async () => {
    const own = await ownedProject(app)
    await installed(app, own, ['core', 'welding', 'piping'])
    const there = { ...own, page: personOf(app, own.user).page }
    const partyId = await newParty(there, 'main_contractor')
    const blind = await newMember(app, harness().db, there, {
      ...{ roleKeys: ['construction_engineer'], partyId },
    })
    const version = randomUUID()
    await asOwner(harness().db, [
      [
        `insert into definition_version (id, account_id, project_id, version_no, schema_version, document,
                                         parent_id, source, created_by)
         select $1, v.account_id, v.project_id, v.version_no + 1, v.schema_version,
                jsonb_set(v.document, '{roles,construction_engineer,hidden_fields}', '{"isometric":["revision"]}'),
                v.id, 'screen', v.created_by
           from definition_version v join project p on p.current_definition_id = v.id where p.id = $2`,
        [version, own.projectId],
      ],
      ['update project set current_definition_id = $1 where id = $2', [version, own.projectId]],
    ])
    const post = async (path: string, body: object): Promise<readonly [number, unknown]> => {
      const at = path.includes('/') ? path : `isometric/${path}`
      const res = await call(app, `/api/projects/${own.projectId}/records/${at}`, {
        body: { requestId: randomUUID(), person: blind.user.id, ...body },
        cookie: blind.user.cookie,
      })
      return [res.status, await res.json()]
    }
    const [id, values] = [randomUUID(), { iso_no: 'HID-1' }]
    const closed = { path: '', code: 'closed_to_you' }
    const from = logged().length
    expect(await post('create', { id, values })).toEqual([
      400,
      failure('validation_failed', { fields: [closed] }),
    ])
    const [status, answer] = await post('batch', { items: [{ op: 'create', id, values }] })
    expect([status, (answer as { readonly data: unknown }).data]).toEqual([
      200,
      {
        ...{ operationId: null, written: [], unchanged: [], warnings: [] },
        skipped: [{ id, code: 'validation_failed', fields: [closed] }],
      },
    ])
    // among records of another type the log names the type the item gives, not that of the address
    await post('weld/batch', { items: [{ op: 'create', type: 'isometric', id, values }] })
    const lines = logged().slice(from)
    expect(lines.match(/"type":"isometric","paths":\["revision"\]/gu)).toHaveLength(3)
    expect(lines).not.toContain('HID-1')
  })
})

describe('a type that cannot be written, among records of another', () => {
  it('stops the whole request: the good record is not written either', async () => {
    const own = await ownedProject(app)
    await installed(app, own, ['core', 'welding', 'piping'])
    const there = { ...own, page: personOf(app, own.user).page }
    const partyId = await newParty(there, 'main_contractor')
    const person = await newMember(app, harness().db, there, {
      ...{ roleKeys: ['project_manager'], partyId },
    })
    const version = randomUUID()
    await asOwner(harness().db, [
      [
        `insert into definition_version (id, account_id, project_id, version_no, schema_version, document,
                                         parent_id, source, created_by)
         select $1, v.account_id, v.project_id, v.version_no + 1, v.schema_version,
                jsonb_set(v.document, '{record_types,weld,fields,weld_no,pattern}', '"("'),
                v.id, 'screen', v.created_by
           from definition_version v join project p on p.current_definition_id = v.id where p.id = $2`,
        [version, own.projectId],
      ],
      ['update project set current_definition_id = $1 where id = $2', [version, own.projectId]],
    ])
    const [line, weld] = [randomUUID(), randomUUID()]
    const res = await call(app, `/api/projects/${own.projectId}/records/line/batch`, {
      body: {
        ...{ requestId: randomUUID(), person: person.user.id },
        items: [
          { op: 'create', id: line, values: { line_no: 'NR-1' } },
          { op: 'create', type: 'weld', id: weld, values: {} },
        ],
      },
      cookie: person.user.cookie,
    })
    expect([res.status, await res.json()]).toEqual([409, failure('type_not_ready')])
    expect(
      await query(harness().db, 'select 1 from record where project_id = $1', [own.projectId]),
    ).toEqual([])
  })
})

describe('what the server says to itself', () => {
  it('names no value: of a refused record nothing but the answer to the person is left', () => {
    for (const word of ['ISO-', 'W01', 'line_no', 'weld_type']) expect(logged()).not.toContain(word)
  })
})

describe('the clock of the project', () => {
  it('that this server does not know stops the write and is told', async () => {
    const zone = (name: string): Promise<void> =>
      asOwner(harness().db, [
        ['update project set timezone = $1 where id = $2', [name, place.projectId]],
      ])
    await zone('posixrules')
    try {
      expect(await create(builder, 'line', { line_no: 'Z-1' })).toEqual([
        409,
        failure('time_zone_unknown'),
      ])
      expect(logged()).toContain('time zone')
    } finally {
      await zone('Europe/Istanbul')
    }
  })
})

describe('thirty people write on a drawing somebody holds', () => {
  it('all are written when it is free, and another company reads as always meanwhile', async () => {
    const iso = await drawing('ISO-30')
    const other = await ownedProject(app)
    // three of each at once: more would be told to come again
    const people = await Promise.all(
      Array.from({ length: 10 }, () => member('construction_engineer', staff)),
    )
    const reading: number[] = []
    const answers = await withClient(harness().db.owner, async (holder) => {
      await holder.query('begin')
      await holder.query('select 1 from record where id = $1 for update', [iso])
      const sent = people.flatMap((who, p) =>
        [1, 2, 3].map((n) => create(who, 'weld', weldOn(iso, `W${String(p)}-${String(n)}`))),
      )
      // the writes wait for five seconds at most: on a busy machine fewer reads are enough
      const until = performance.now() + 2000
      for (let i = 0; i < 40 && performance.now() < until; i += 1) {
        const path = `/api/projects/${other.projectId}`
        reading.push((await call(app, path, { cookie: other.user.cookie })).status)
      }
      // of ten connections one is the most a project may wait with in the database
      const [waiting] = await query<{ n: number }>(
        harness().db,
        `select count(*)::int as n from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'`,
      )
      expect(waiting?.n).toBeLessThanOrEqual(1)
      await holder.query('commit')
      return Promise.all(sent)
    })
    expect(new Set(reading)).toEqual(new Set([200]))
    expect(answers.map(([status]) => status)).toEqual(Array.from({ length: 30 }, () => 201))
  })
})

describe('installing', () => {
  it('two at once by one person: the second is told to wait at once', async () => {
    const own = await ownedProject(app)
    const all = await Promise.all(
      [1, 2].map(() => postInstall(app, own.user, own.projectId, ['core', 'welding', 'piping'])),
    )
    expect(all.map(({ status }) => status).toSorted()).toEqual([201, 503])
  })
})
