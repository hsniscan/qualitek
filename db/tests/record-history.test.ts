// The form of the history (0026, decision 0019 §5): what a row of record_change and of operation may
// say, in which order the changes of a record stand, that a table row is taken out and comes back as
// a new one, and what of all that can never change. A row of the history is written once, so each
// rule is asked of the database itself. What the migration does with rows that are there already is
// in record-history-migration.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { enterScope, lockRecords, newRecords } from './helpers/records.ts'
import { buildRow, insertRow, insertStatement, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tenant: Tenant
/** Another project of the same account. */
let sibling: Tenant

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tenant = await seedTenant(owner)
  sibling = await seedTenant(owner, tenant)
  await changeable()
})

afterAll(() => teardown([app, owner], db))

/** What the changes below are about: rows of the tenant with these ids, and one of each of another record. */
const [ROW, TARGET, PARTY, GIVEN] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
const [LINK, GROUP_LINK] = [randomUUID(), randomUUID()]
const [THEIR_ROW, THEIR_LINK, THEIR_WORK] = [randomUUID(), randomUUID(), randomUUID()]
/** Taken out and ended: a change tells of them as of any other. */
const [GONE_ROW, GONE_LINK, ENDED] = [randomUUID(), randomUUID(), randomUUID()]

async function changeable(): Promise<void> {
  const [record, other] = [tenant.recordId, tenant.otherRecordId]
  const gone = { deleted_at: new Date(), deleted_by: tenant.userId }
  const insert = async (table: string, over: Row): Promise<unknown> =>
    insertRow(owner, table, { ...(await buildRow(owner, table, tenant)), ...over })
  await insert('record', { id: TARGET })
  await insert('party', { id: PARTY })
  for (const row of [
    { id: LINK, from_id: record, field: 'crew', to_id: TARGET },
    { id: GONE_LINK, from_id: record, field: 'crew', to_id: TARGET, ...gone },
    { id: GROUP_LINK, from_id: record, field: 'paper', to_id: TARGET },
    { id: THEIR_LINK, from_id: other, field: 'crew', to_id: TARGET },
  ])
    await insert('record_link', row)
  for (const row of [
    { id: ROW, record_id: record },
    { id: GONE_ROW, record_id: record, ...gone },
    { id: THEIR_ROW, record_id: other },
  ])
    await insert('record_row', { ...row, field: 'readings' })
  for (const row of [
    { id: GIVEN, record_id: record, deleted_at: null, deleted_by: null },
    { id: ENDED, record_id: record, ...gone },
    { id: THEIR_WORK, record_id: other, deleted_at: null, deleted_by: null },
  ])
    await insert('record_assignment', { ...row, party_id: PARTY })
}

const asTenant = <T>(body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: tenant.accountId, projectId: tenant.projectId }, body)

const done = { ok: true, rowCount: 1 }
const refused = (code: string): object => ({ ok: false, code })

async function add(
  table: string,
  over: Row,
): Promise<{ readonly id: string; readonly outcome: Outcome }> {
  const row: Row = { ...(await buildRow(app, table, tenant)), ...over }
  return {
    id: String(row['id']),
    outcome: await attempt(app, ...insertStatement(app, table, row)),
  }
}

/** A value of a change as JSON text; null: SQL null. */
type Json = string | null
const change = async (over: Row, before: Json, after: Json): Promise<Outcome> =>
  (await add('record_change', { ...over, old_value: before, new_value: after })).outcome

/** The name of the constraint that refused. */
const constraintOf = ({ message }: Outcome): string =>
  /constraint "(\w+)"/.exec(message ?? '')?.[1] ?? 'none'

const LINK_VALUE = JSON.stringify({ id: TARGET, position: 0 })
const PARTY_VALUE = JSON.stringify(PARTY)

describe('a change says what it is about', () => {
  it('the type of its record: there is no change without one, and none is filled in', async () => {
    await asTenant(async () => {
      const missing = refused(PG.notNullViolation)
      expect(await change({ record_type: null }, '1', null)).toMatchObject(missing)
      const row = await buildRow(app, 'record_change', tenant)
      const without = Object.fromEntries(
        Object.entries(row).filter(([name]) => name !== 'record_type'),
      )
      expect(await attempt(app, ...insertStatement(app, 'record_change', without))).toMatchObject(
        missing,
      )
    })
  })

  it('a person wrote it unless it says that the engine did', async () => {
    await asTenant(async () => {
      const ids = [
        (await add('record_change', {})).id,
        (await add('record_change', { by_engine: true })).id,
      ]
      const { rows } = await app.query<{ by_engine: boolean }>(
        `select by_engine from record_change where id = any ($1) order by by_engine`,
        [ids],
      )
      expect(rows).toEqual([{ by_engine: false }, { by_engine: true }])
      expect(await change({ by_engine: null }, '1', null)).toMatchObject(
        refused(PG.notNullViolation),
      )
    })
  })

  it.each([
    ['mark_no', null],
    ['a', null],
    ['tests.share', 'k1'],
    ['a1_2.b_3', 'c_4'],
  ])('path %s is one', async (path, item) => {
    await asTenant(async () => {
      expect(await change({ path, item }, '1', '2')).toMatchObject(done)
    })
  })

  it.each([
    ...['', ' mark_no', 'mark_no ', 'mark_no\n', 'Mark_no', 'ı', 'açı', '1a', '_a', 'mark-no'],
    ...[
      'a.',
      '.a',
      'a.b.c',
      'a..b',
      'crew[0]',
      '@',
      '@moved',
      '@created.at',
      '@CREATED',
      'created@',
    ],
  ])('path %j is none', async (path) => {
    await asTenant(async () => {
      const outcome = await change({ path, item: path.includes('.') ? 'k1' : null }, '1', '2')
      expect(outcome).toMatchObject(refused(PG.checkViolation))
      expect(constraintOf(outcome)).toBe('record_change_path')
    })
  })

  it('a link it names is one of its own record', async () => {
    await asTenant(async () => {
      const of = (link_id: unknown, record_id = tenant.recordId): Promise<Outcome> =>
        change({ path: 'crew', link_id, record_id }, LINK_VALUE, null)
      expect(await of(LINK)).toMatchObject(done)
      for (const other of [THEIR_LINK, sibling.rows['record_link'], randomUUID()])
        expect(await of(other)).toMatchObject(refused(PG.foreignKeyViolation))
      // the record the link points at: the change belongs to the one it starts from
      expect(await of(LINK, TARGET)).toMatchObject(refused(PG.foreignKeyViolation))
    })
  })

  it('an empty value is SQL null and nothing else; false, 0 and what has something in it are values', async () => {
    await asTenant(async () => {
      for (const empty of ['null', '""', '[]', '{}', ' [ ] '])
        for (const [before, after] of [
          [empty, '1'],
          ['1', empty],
        ] as const) {
          const outcome = await change({}, before, after)
          expect(outcome, empty).toMatchObject(refused(PG.checkViolation))
          expect(constraintOf(outcome), empty).toBe('record_change_empty')
        }
      for (const value of ['false', '0', '" "', '[""]', '[null]', '{"from":null}'])
        for (const [before, after] of [
          [value, null],
          [null, value],
        ] as const)
          expect(await change({}, before, after), value).toMatchObject(done)
    })
  })
})

const rowValue = (id: string, position = 1): string => JSON.stringify({ id, position })
const linkValue = (over: object): string => JSON.stringify({ id: TARGET, position: 0, ...over })

describe('what stands beside a path, and its values', () => {
  /** A place: the path, the item, and whether a link is named too. */
  type Place = readonly [path: string, item?: string | null, linked?: 'link' | 'gone']
  const linkOf = (path: string, linked: Place[2]): string | null => {
    if (linked === undefined) return null
    if (linked === 'gone') return GONE_LINK
    return path.startsWith('tests.') ? GROUP_LINK : LINK
  }
  const over = ([path, item = null, linked]: Place): Row => ({
    path,
    item,
    link_id: linkOf(path, linked),
  })

  it.each<[string, Place, Json, Json]>([
    ['opened', ['@created'], null, 'true'],
    ['deleted', ['@deleted'], 'false', 'true'],
    ['brought back', ['@deleted'], 'true', 'false'],
    ['given to a party', ['@assigned_party', GIVEN], null, PARTY_VALUE],
    ['the assignment ended', ['@assigned_party', ENDED], PARTY_VALUE, null],
    // texts that do not fit their fields (decision 0034 §4a)
    ['a text in a field', ['@text.day'], null, '"A"'],
    ['a text in a slot goes', ['@text.crew', '1'], '"A"', null],
    ['a text in a group', ['@text.tests.share', 'k1'], '"A"', '"B"'],
    // that a doubtful value is right (§4c there)
    ['a value approved', ['@ok.in_turn'], null, '{"day": null}'],
    ['an approval of a day goes', ['@ok.$ahead.day'], '{"day": "A"}', null],
    ['an approval in a group', ['@ok.$ahead.k1.share'], '{"a": 1}', '{"a": 2}'],
    ['a link added', ['crew', null, 'link'], null, LINK_VALUE],
    ['a link gone', ['crew', null, 'gone'], LINK_VALUE, null],
    ['a link brought back', ['crew', null, 'link'], null, linkValue({ position: 7 })],
    ['a link moved', ['crew', null, 'link'], LINK_VALUE, linkValue({ position: 2 })],
    ['an extra field of a link', ['crew.share', null, 'link'], null, '5'],
    ['an extra field of a link that is gone', ['crew.share', null, 'gone'], '5', '6'],
    ['an extra field that names a record', ['crew.share', null, 'link'], null, rowValue(ROW)],
    ['a link of a group', ['tests.paper', 'k1', 'link'], null, LINK_VALUE],
    ['a table row added', ['readings', ROW], null, rowValue(ROW)],
    ['a table row gone', ['readings', GONE_ROW], rowValue(GONE_ROW), null],
    ['a table row moved', ['readings', ROW], rowValue(ROW), rowValue(ROW, 2)],
    ['a cell', ['readings.share', ROW], '1', '2'],
    ['a cell of a row that is gone', ['readings.share', GONE_ROW], '1', null],
  ])('%s', async (_what, place, before, after) => {
    await asTenant(async () => {
      expect(await change(over(place), before, after)).toMatchObject(done)
    })
  })

  const PLACE = 'record_change_place'
  const WHOM = 'record_change_party'
  const MEMBER = 'record_change_member'
  const CHANGED = 'record_change_changed'
  it.each<[string, Place, Json, Json, string]>([
    ['opened, without a value', ['@created'], null, null, CHANGED],
    ['opened: false', ['@created'], null, 'false', PLACE],
    ['opened, with an old value', ['@created'], 'false', 'true', PLACE],
    ['opened, with an item', ['@created', ROW], null, 'true', PLACE],
    ['opened, with a link', ['@created', null, 'link'], null, 'true', PLACE],
    ['deleted, without the old value', ['@deleted'], null, 'true', PLACE],
    ['deleted, without the new value', ['@deleted'], 'false', null, PLACE],
    ['deleted twice', ['@deleted'], 'true', 'true', CHANGED],
    ['deleted, with an item', ['@deleted', ROW], 'false', 'true', PLACE],
    ['deleted, with a link', ['@deleted', null, 'link'], 'false', 'true', PLACE],
    ['given, and nobody knows which one', ['@assigned_party'], null, PARTY_VALUE, PLACE],
    ['given, named by the party', ['@assigned_party', 'firm'], null, PARTY_VALUE, PLACE],
    ['given from one to another', ['@assigned_party', ROW], PARTY_VALUE, `"${ROW}"`, PLACE],
    ['a text in a group without its item', ['@text.tests.share'], null, '"A"', PLACE],
    ['a text of a table row', ['@text.readings', ROW], null, '"A"', PLACE],
    ['a text that is a number', ['@text.day'], null, '1', PLACE],
    ['an approval with an item', ['@ok.in_turn', 'k1'], null, '{"a": 1}', PLACE],
    ['an approval with a link', ['@ok.in_turn', null, 'link'], null, '{"a": 1}', PLACE],
    ['an approval that is no copy', ['@ok.in_turn'], null, 'true', PLACE],
    ['given to a number', ['@assigned_party', ROW], null, '5', WHOM],
    ['given to a name', ['@assigned_party', ROW], null, '"Firma"', WHOM],
    ['given to a list', ['@assigned_party', ROW], `["${PARTY}"]`, null, WHOM],
    ['given to nobody', ['@assigned_party', ROW], null, null, CHANGED],
    ['given, with a link', ['@assigned_party', ROW, 'link'], null, PARTY_VALUE, PLACE],
    ['a part of nothing that is named', ['tests.share'], '1', '2', PLACE],
    ['a cell named by its text key', ['readings.share', 'K1'], '1', '2', PLACE],
    ['a cell of half an id', ['readings.share', ROW.slice(1)], '1', '2', PLACE],
    ['a link in a group named by a row', ['tests.paper', ROW, 'link'], null, LINK_VALUE, PLACE],
    ['a table row named by its key', ['readings', 'k1'], null, rowValue('k1'), MEMBER],
    ['a table row that is a link', ['readings', ROW, 'link'], null, rowValue(ROW), PLACE],
    ['a new row that names another', ['readings', ROW], null, rowValue(randomUUID()), MEMBER],
    ['a gone row that names another', ['readings', ROW], rowValue(randomUUID()), null, MEMBER],
    ['a table row without its place', ['readings', ROW], null, `{"id": "${ROW}"}`, MEMBER],
    ['a table row without a value', ['readings', ROW], null, null, CHANGED],
    ['a table row that is nobody', ['readings', ROW], null, '{"id": null, "position": 1}', MEMBER],
    ['a table row in words', ['readings', ROW], null, `{"id": "${ROW}", "position": "1"}`, MEMBER],
    ['a table row that became another', ['readings', ROW], rowValue(ROW), rowValue(TARGET), MEMBER],
    ['a link without a value', ['crew', null, 'link'], null, null, CHANGED],
    ['a link to nobody', ['crew', null, 'link'], null, '{"id": null, "position": null}', MEMBER],
    ['a link to nobody, at a place', ['crew', null, 'link'], null, linkValue({ id: null }), MEMBER],
    ['a link to a key', ['crew', null, 'link'], null, linkValue({ id: 'ISO-1' }), MEMBER],
    [
      'a link before the first place',
      ['crew', null, 'link'],
      null,
      linkValue({ position: -1 }),
      MEMBER,
    ],
    [
      'a link between two places',
      ['crew', null, 'link'],
      null,
      linkValue({ position: 1.5 }),
      MEMBER,
    ],
    ['a row between two', ['readings', ROW], rowValue(ROW, 0.5), rowValue(ROW, 1), MEMBER],
    ['a link at no place', ['crew', null, 'link'], linkValue({ position: null }), null, MEMBER],
    ['a list of the two words', ['crew', null, 'link'], null, '["id", "position"]', MEMBER],
    ['a row that is a list', ['readings', ROW], null, '["id", "position"]', MEMBER],
    ['a link that says only whom', ['crew', null, 'link'], null, `{"id": "${TARGET}"}`, MEMBER],
    ['a link moved to another', ['crew', null, 'link'], LINK_VALUE, linkValue({ id: ROW }), MEMBER],
    ['a field that did not change', ['mark_no'], '"a"', '"a"', CHANGED],
    ['a field empty before and after', ['mark_no'], null, null, CHANGED],
    ['the same number written otherwise', ['mark_no'], '1.0', '1', CHANGED],
    ['a field of a group that did not change', ['tests.share', 'k1'], '1', '1', CHANGED],
    ['a cell that did not change', ['readings.share', ROW], null, null, CHANGED],
    ['a link with a plain value', ['crew', null, 'link'], '"a"', LINK_VALUE, MEMBER],
    ['a link of a group with a plain value', ['tests.paper', 'k1', 'link'], null, '5', MEMBER],
  ])('not %s', async (_what, place, before, after, constraint) => {
    await asTenant(async () => {
      const outcome = await change(over(place), before, after)
      expect(outcome).toMatchObject(refused(PG.checkViolation))
      expect(constraintOf(outcome)).toBe(constraint)
    })
  })
})

// What stands in other rows, asked by a trigger of all rows of a statement together.
describe('a change is about its own record', () => {
  const VALID = (): readonly (readonly [Row, Json, Json])[] => {
    const at = (path: string, item: string | null = null, link_id: string | null = null): Row => ({
      ...{ path, item, link_id },
    })
    const added = [
      ...['"a"', '0', 'false', '1.25', '["x", "y"]', '{"from": 1, "to": 2}', '"2026-12-23"'].map(
        (value) => [at('mark_no'), value] as const,
      ),
      [at('tests.share', 'k1'), '5'],
      [at('readings.share', ROW), '"x"'],
      [at('crew', null, LINK), LINK_VALUE],
      [at('crew.share', null, LINK), '"root"'],
      [at('tests.paper', 'k1', GROUP_LINK), LINK_VALUE],
      [at('readings', ROW), rowValue(ROW)],
      [at('@assigned_party', GIVEN), PARTY_VALUE],
    ] as const
    return [
      // added, taken away, and taken away by the engine
      ...added.flatMap(([place, value]) => [
        [place, null, value] as const,
        [place, value, null] as const,
        [{ ...place, by_engine: true }, value, null] as const,
      ]),
      [at('crew', null, LINK), LINK_VALUE, linkValue({ position: 3 })],
      [at('crew.share', null, LINK), '"a"', '"b"'],
      [at('tests.paper', 'k1', GROUP_LINK), LINK_VALUE, linkValue({ position: 1 })],
      [at('readings', ROW), rowValue(ROW, 0), rowValue(ROW, 2)],
      [at('@created'), null, 'true'],
      [at('@deleted'), 'false', 'true'],
      [{ ...at('@deleted'), by_engine: true }, 'true', 'false'],
    ]
  }

  /** All in one statement: the trigger is asked once. */
  async function together(rows: readonly (readonly [Row, Json, Json])[]): Promise<Outcome> {
    const base = await buildRow(app, 'record_change', tenant)
    const all = rows.map(([over, old_value, new_value]) => ({
      ...{ ...base, by_engine: false, ...over, old_value, new_value },
      id: randomUUID(),
    }))
    return attempt(
      app,
      `insert into record_change (id, account_id, project_id, created_by, operation_id, record_id, record_type,
                                  path, item, link_id, old_value, new_value, by_engine)
       select id, account_id, project_id, created_by, operation_id, record_id, record_type,
              path, item, link_id, old_value, new_value, by_engine
         from jsonb_populate_recordset(null::record_change, $1::jsonb)`,
      [
        JSON.stringify(all).replaceAll(
          /"(old|new)_value":("(?:[^"\\]|\\.)*")/gu,
          (_all, side: string, text: string) => `"${side}_value":${JSON.parse(text) as string}`,
        ),
      ],
    )
  }

  it('the 49 valid forms, one by one and in one statement', async () => {
    const valid = VALID()
    expect(valid).toHaveLength(49)
    await asTenant(async () => {
      for (const [over, before, after] of valid)
        expect(
          await change(over, before, after),
          JSON.stringify([over, before, after]),
        ).toMatchObject(done)
      expect(await together(valid)).toMatchObject({ ok: true, rowCount: 49 })
    })
  })

  const WRONG: readonly (readonly [string, RegExp, () => Row, Json, Json])[] = [
    [
      ...(['a table row of another record', /not a table row/] as const),
      () => ({ path: 'readings', item: THEIR_ROW }),
      ...([null, rowValue(THEIR_ROW)] as const),
    ],
    [
      ...(['a cell of a row of another record', /not a table row/] as const),
      () => ({ path: 'readings.share', item: THEIR_ROW }),
      ...(['1', '2'] as const),
    ],
    [
      ...(['a row that is not there', /not a table row/] as const),
      () => ({ path: 'readings.share', item: randomUUID() }),
      ...(['1', '2'] as const),
    ],
    [
      ...(['a row of another table', /not a table row/] as const),
      () => ({ path: 'others.share', item: ROW }),
      ...(['1', '2'] as const),
    ],
    [
      ...(['the work given of another record', /not an assignment/] as const),
      () => ({ path: '@assigned_party', item: THEIR_WORK }),
      ...([null, PARTY_VALUE] as const),
    ],
    [
      ...(['work that was not given', /not an assignment/] as const),
      () => ({ path: '@assigned_party', item: randomUUID() }),
      ...([null, PARTY_VALUE] as const),
    ],
    [
      ...(['work given to another party', /not an assignment/] as const),
      () => ({ path: '@assigned_party', item: GIVEN }),
      ...([null, `"${randomUUID()}"`] as const),
    ],
    [
      ...(['a link to another record than the one it says', /not a link/] as const),
      () => ({ path: 'crew', link_id: LINK }),
      ...([null, `{"id": "${ROW}", "position": 0}`] as const),
    ],
    [
      ...(['a link of a group to another record', /not a link/] as const),
      () => ({ path: 'tests.paper', item: 'k1', link_id: GROUP_LINK }),
      ...([`{"id": "${ROW}", "position": 0}`, null] as const),
    ],
    [
      ...(['a link of another field', /not a link/] as const),
      () => ({ path: 'staff', link_id: LINK }),
      ...([null, LINK_VALUE] as const),
    ],
    [
      ...(['an extra field of a link of another field', /not a link/] as const),
      () => ({ path: 'staff.share', link_id: LINK }),
      ...([null, '5'] as const),
    ],
    [
      ...(['a type that is not that of the record', /not the type/] as const),
      () => ({ record_type: 'other_type' }),
      ...(['1', '2'] as const),
    ],
    [
      ...(['no type', /not the type/] as const),
      () => ({ record_type: '' }),
      ...(['1', '2'] as const),
    ],
  ]

  it.each(WRONG)(
    'not %s, alone or between right ones',
    async (_what, says, over, before, after) => {
      await asTenant(async () => {
        const wrong = {
          ok: false,
          code: PG.notOfTheRecord,
          message: expect.stringMatching(says) as string,
        }
        expect(await change(over(), before, after)).toMatchObject(wrong)
        const [first, ...rest] = VALID()
        if (first === undefined) throw new Error('no valid form')
        expect(await together([first, [over(), before, after], ...rest])).toMatchObject(wrong)
      })
    },
  )

  it('and its operation names the version of the definition', async () => {
    await asTenant(async () => {
      const { id } = await add('operation', { definition_version_id: null })
      expect(await change({ operation_id: id }, '1', '2')).toMatchObject({
        ok: false,
        code: PG.notOfTheRecord,
        message: expect.stringMatching(/no version/) as string,
      })
    })
  })

  it('what the row names may be written in the same statement', async () => {
    await asTenant(async () => {
      const [row, change] = [
        await buildRow(app, 'record_row', tenant),
        await buildRow(app, 'record_change', tenant),
      ]
      const [id, record] = [String(row['id']), tenant.recordId]
      const place = [tenant.accountId, tenant.projectId, tenant.userId]
      const outcome = await attempt(
        app,
        `with made as (
           insert into record_row (id, account_id, project_id, created_by, record_id, field, row_key)
           values ($4, $1, $2, $3, $5, 'readings', 'new') returning id, record_id)
         insert into record_change (account_id, project_id, created_by, operation_id, record_id, record_type,
                                    path, item, new_value)
         select $1, $2, $3, $6, record_id, 'sample_type', 'readings', id::text,
                jsonb_build_object('id', id, 'position', 0) from made`,
        [...place, id, record, change['operation_id']],
      )
      expect(outcome).toMatchObject(done)
    })
  })

  it('finds each row by its key, also with row level security on', async () => {
    await asTenant(async () => {
      // tables this small are read whole when they may be; a plan kept from before would not count
      await app.query('discard plans')
      await app.query('set local enable_seqscan = off')
      const read = async (): Promise<unknown> =>
        (
          await app.query(
            `select relname, seq_scan::int as whole, idx_scan > 0 as by_key from pg_stat_xact_user_tables
              where relname in ('operation', 'record', 'record_row', 'record_assignment', 'record_link')
              order by relname`,
          )
        ).rows
      const before = (await read()) as { whole: number }[]
      expect(await together(VALID())).toMatchObject({ ok: true })
      expect(await read()).toEqual(
        ['operation', 'record', 'record_assignment', 'record_link', 'record_row'].map(
          (relname, i) => ({ relname, whole: before[i]?.whole ?? 0, by_key: true }),
        ),
      )
    })
  })

  it('is asked as the caller: the trigger is no way to learn of another project', async () => {
    const { rows } = await owner.query(
      `select p.prosecdef as definer, p.proconfig as config, t.tgenabled as enabled,
              has_function_privilege($1, p.oid, 'EXECUTE') as app
         from pg_trigger t join pg_proc p on p.oid = t.tgfoid where t.tgname = 'record_change_belongs'`,
      [db.settings.app.user],
    )
    expect(rows).toEqual([{ definer: false, config: ['search_path=""'], enabled: 'A', app: false }])
    await asTenant(async () => {
      // a row that is there, in another project, and one that is nowhere: the same answer
      const answer = (item: unknown): Promise<Outcome> =>
        change({ path: 'readings.share', item }, '1', '2')
      const there = await answer(sibling.rows['record_row'])
      const nowhere = await answer(randomUUID())
      expect(there).toMatchObject({ ok: false, code: PG.notOfTheRecord })
      expect(there.message).toBe(nowhere.message)
    })
  })
})

describe('the order of the changes', () => {
  it('is that of writing them, also when the clock was set back', async () => {
    await asTenant(async () => {
      // the id and the time a server gives at this millisecond
      const at = (ms: number): Row => ({
        id: `0190a000-${ms.toString(16).padStart(4, '0')}-7000-8000-${randomUUID().slice(-12)}`,
        changed_at: new Date(Date.UTC(2026, 11, 23) + ms),
      })
      const deleted = { path: '@deleted' }
      const gone = await add('record_change', {
        ...{ ...deleted, ...at(2000) },
        ...{ old_value: 'false', new_value: 'true' },
      })
      const back = await add('record_change', {
        ...{ ...deleted, ...at(0) },
        ...{ old_value: 'true', new_value: 'false' },
      })
      expect([gone.outcome, back.outcome]).toMatchObject([done, done])
      const ids = [gone.id, back.id]
      expect(ids.toSorted()).toEqual([back.id, gone.id])
      const { rows } = await app.query<{ id: string }>(
        'select id from record_change where record_id = $1 and id = any ($2) order by seq',
        [tenant.recordId, ids],
      )
      expect(rows.map(({ id }) => id)).toEqual(ids)
    })
  })

  it('is that of the rows of one statement', async () => {
    await asTenant(async () => {
      const row = await buildRow(app, 'record_change', tenant)
      await app.query(
        `insert into record_change (account_id, project_id, operation_id, record_id, created_by,
                                    record_type, path, item, new_value)
         select $1, $2, $3, $4, $5, 'sample_type', 'tests.share', 'k' || n, '1'
           from generate_series(1, 500) n order by n`,
        ['account_id', 'project_id', 'operation_id', 'record_id', 'created_by'].map((c) => row[c]),
      )
      const { rows } = await app.query<{ item: string }>(
        `select item from record_change where record_id = $1 and item like 'k%' order by seq`,
        [tenant.recordId],
      )
      expect(rows.map(({ item }) => item)).toEqual(
        Array.from({ length: 500 }, (_v, i) => `k${String(i + 1)}`),
      )
    })
  })

  it('two transactions that lock the record write in the order they had it', async () => {
    const other = await db.app()
    const [record = ''] = await newRecords(owner, tenant, 1)
    const write = async (client: pg.ClientBase, item: string): Promise<void> => {
      const row = await buildRow(client, 'record_change', tenant)
      const over = { record_id: record, path: 'tests.share', item }
      await insertRow(client, 'record_change', { ...row, ...over })
    }
    const start = async (client: pg.ClientBase): Promise<void> => {
      await client.query('begin')
      await enterScope(client, tenant)
    }
    try {
      // the second one begins first, and waits
      await start(other)
      await start(app)
      await lockRecords(app, [[record, 'no key update']])
      const waiting = lockRecords(other, [[record, 'no key update']], true).then(() =>
        write(other, 'second'),
      )
      await write(app, 'first')
      await write(app, 'first_again')
      await app.query('commit')
      await waiting
      await other.query('commit')
      const { rows } = await owner.query<{ item: string }>(
        'select item from record_change where record_id = $1 order by seq',
        [record],
      )
      expect(rows.map(({ item }) => item)).toEqual(['first', 'first_again', 'second'])
    } finally {
      await app.query('rollback')
      await other.end()
    }
  })

  it('is given by the database: the application can neither choose a number nor move the next one', async () => {
    await asTenant(async () => {
      for (const seq of [1, -5, 9_000_000_000])
        expect((await add('record_change', { seq })).outcome).toMatchObject(
          refused(PG.insufficientPrivilege),
        )
      const [sql, values] = insertStatement(app, 'record_change', {
        ...(await buildRow(app, 'record_change', tenant)),
        seq: 7,
      })
      const overriding = sql.replace(' values ', ' overriding system value values ')
      expect(await attempt(app, overriding, values)).toMatchObject(
        refused(PG.insufficientPrivilege),
      )
      for (const move of [
        `select setval('record_change_seq_seq', 1)`,
        `select nextval('record_change_seq_seq')`,
        'alter table record_change alter column seq restart with 1',
      ])
        expect(await attempt(app, move), move).toMatchObject(refused(PG.insufficientPrivilege))
    })
  })

  it('only the owner can give one, and not one the record has', async () => {
    await owner.query('begin')
    try {
      const row = async (seq: number): Promise<Outcome> => {
        const change = { ...(await buildRow(owner, 'record_change', tenant)), seq }
        return attempt(owner, ...insertStatement(owner, 'record_change', change))
      }
      expect(await row(9_000_000)).toMatchObject(done)
      expect(await row(9_000_000)).toMatchObject(refused(PG.uniqueViolation))
      expect(await row(8_999_999)).toMatchObject(done)
    } finally {
      await owner.query('rollback')
    }
  })

  it('one number at a time: a session with some in store would give an older one later', async () => {
    const { rows } = await owner.query(
      `select seqcache::int as cache, seqincrement::int as step, seqcycle as cycle
         from pg_sequence where seqrelid = 'record_change_seq_seq'::regclass`,
    )
    expect(rows).toEqual([{ cache: 1, step: 1, cycle: false }])
  })

  it('has its index, by record, in place of the one by time', async () => {
    const { rows } = await owner.query<{ def: string }>(
      `select indexdef as def from pg_indexes where tablename = 'record_change' order by indexname`,
    )
    expect(rows.map(({ def }) => def.replace(/ INDEX .* USING btree /, ' '))).toEqual([
      'CREATE (operation_id)',
      'CREATE UNIQUE (id)',
      'CREATE UNIQUE (record_id, seq)',
      // only the few rows of texts that do not fit (0045); every other change writes nothing into it
      "CREATE (project_id, record_type, path, item) WHERE (path ~~ '@text.%'::text)",
    ])
  })
})

it('every other column of a change is given with the row, by name', async () => {
  const { rows } = await owner.query<{ name: string; given: boolean }>(
    `select attname::text as name, has_column_privilege($1, attrelid, attname, 'INSERT') as given
       from pg_attribute where attrelid = 'record_change'::regclass and attnum > 0 and not attisdropped`,
    [db.settings.app.user],
  )
  expect(rows.length).toBeGreaterThan(14)
  expect(rows.filter(({ given }) => !given).map(({ name }) => name)).toEqual(['seq'])
})

describe('an operation', () => {
  it('is asked for once by a person in a project', async () => {
    const request_id = randomUUID()
    await asTenant(async () => {
      expect((await add('operation', { request_id })).outcome).toMatchObject(done)
      const again = (await add('operation', { request_id })).outcome
      expect(again).toMatchObject(refused(PG.uniqueViolation))
      expect(constraintOf(again)).toBe('operation_request_once')
      // the same number of somebody else is another request
      const [someone] = tenant.spareUserIds
      const other = await add('operation', { request_id, actor_id: someone })
      expect(other.outcome).toMatchObject(done)
      for (let i = 0; i < 2; i += 1)
        expect((await add('operation', {})).outcome, 'without a number').toMatchObject(done)
    })
    // and so is that of the same person in another project
    await owner.query('begin')
    try {
      for (const t of [tenant, sibling]) {
        const row = { ...(await buildRow(owner, 'operation', t)), request_id }
        expect(await attempt(owner, ...insertStatement(owner, 'operation', row))).toMatchObject(
          done,
        )
      }
    } finally {
      await owner.query('rollback')
    }
  })

  it('is undone at most once, and the undoing may be undone', async () => {
    await asTenant(async () => {
      const first = await add('operation', {})
      const undo = { kind: 'revert', reverts_operation_id: first.id }
      const undoing = await add('operation', undo)
      expect(undoing.outcome).toMatchObject(done)
      const again = (await add('operation', undo)).outcome
      expect(again).toMatchObject(refused(PG.uniqueViolation))
      expect(constraintOf(again)).toBe('operation_reverted_once')
      const redo = await add('operation', { ...undo, reverts_operation_id: undoing.id })
      expect(redo.outcome).toMatchObject(done)
    })
  })

  it('says what it undoes when it is an undoing, and only then', async () => {
    await asTenant(async () => {
      const first = await add('operation', {})
      const itself = randomUUID()
      for (const over of [
        { kind: 'revert' },
        { kind: 'edit', reverts_operation_id: first.id },
        { kind: 'membership', reverts_operation_id: first.id },
        { id: itself, kind: 'revert', reverts_operation_id: itself },
      ]) {
        const { outcome } = await add('operation', over)
        expect(outcome, JSON.stringify(over)).toMatchObject(refused(PG.checkViolation))
        expect(constraintOf(outcome)).toBe('operation_undoes')
      }
    })
  })

  it('names the version of the definition its records were written under: one of the project', async () => {
    await asTenant(async () => {
      for (const definition_version_id of [tenant.definitionVersionId, null])
        expect((await add('operation', { definition_version_id })).outcome).toMatchObject(done)
      for (const definition_version_id of [sibling.definitionVersionId, randomUUID()])
        expect((await add('operation', { definition_version_id })).outcome).toMatchObject(
          refused(PG.foreignKeyViolation),
        )
    })
  })

  it('on people or on the definition names no company', async () => {
    await asTenant(async () => {
      for (const kind of ['membership', 'definition_change']) {
        const { outcome } = await add('operation', { kind, actor_party_id: tenant.partyId })
        expect(outcome, kind).toMatchObject(refused(PG.checkViolation))
        expect(constraintOf(outcome)).toBe('operation_party_of_records')
        expect((await add('operation', { kind })).outcome).toMatchObject(done)
      }
      for (const kind of ['bulk_edit', 'import', 'rule_apply'])
        expect(
          (await add('operation', { kind, actor_party_id: tenant.partyId })).outcome,
          kind,
        ).toMatchObject(done)
    })
  })

  it('names the company of the person that day: one of the project, or none', async () => {
    await asTenant(async () => {
      for (const actor_party_id of [tenant.partyId, null])
        expect((await add('operation', { actor_party_id })).outcome).toMatchObject(done)
      for (const actor_party_id of [sibling.partyId, randomUUID()])
        expect((await add('operation', { actor_party_id })).outcome).toMatchObject(
          refused(PG.foreignKeyViolation),
        )
    })
  })
})

describe('a table row', () => {
  const update = (id: string, sql: string, ...values: readonly unknown[]): Promise<Outcome> =>
    attempt(app, `update record_row set ${sql} where id = $1`, [id, ...values])
  const takeOut = (id: string): Promise<Outcome> =>
    update(id, 'deleted_at = now(), deleted_by = $2', tenant.userId)
  const BRING_BACK = 'deleted_at = null, deleted_by = null'

  it('taken out and added again is another row with the same key; both cannot be live', async () => {
    await asTenant(async () => {
      const row = { row_key: 'k1' }
      const first = await add('record_row', row)
      expect(first.outcome).toMatchObject(done)
      const twice = (await add('record_row', row)).outcome
      expect(twice).toMatchObject(refused(PG.uniqueViolation))
      expect(constraintOf(twice)).toBe('record_row_live')
      expect(await takeOut(first.id)).toMatchObject(done)
      const again = await add('record_row', row)
      expect(again.outcome).toMatchObject(done)
      expect(await update(first.id, BRING_BACK)).toMatchObject(refused(PG.uniqueViolation))
      expect(await takeOut(again.id)).toMatchObject(done)
      // two rows of one key are gone now; the history says of each which it was
      expect(await update(first.id, BRING_BACK)).toMatchObject(done)
    })
  })

  it('who took it out and when are filled together', async () => {
    await asTenant(async () => {
      const { id } = await add('record_row', {})
      expect(await update(id, 'deleted_at = now()')).toMatchObject(refused(PG.checkViolation))
      expect(await update(id, 'deleted_by = $2', tenant.userId)).toMatchObject(
        refused(PG.checkViolation),
      )
      expect(await update(id, 'deleted_at = now(), deleted_by = $2', randomUUID())).toMatchObject(
        refused(PG.foreignKeyViolation),
      )
    })
  })

  it('keeps its record, its field and its key, which the history reads from it', async () => {
    await asTenant(async () => {
      const { id } = await add('record_row', {})
      for (const column of ['record_id', 'field', 'row_key'])
        expect(await update(id, `${column} = ${column}`), column).toMatchObject(
          refused(PG.insufficientPrivilege),
        )
      expect(await update(id, `position = 3, data = '{"a": 1}'`)).toMatchObject(done)
      expect(await attempt(app, 'delete from record_row where id = $1', [id])).toMatchObject(
        refused(PG.insufficientPrivilege),
      )
    })
  })
})
