// What 0032_column_labels.sql promises even if the server is wrong (decision 0031, "6b-2'nin tarifi",
// Adım 2; K26, order 1): that two definitions differ by the name of one field and nothing else, that a
// name can be taken back from a column somebody wrote into, and that nothing but the last change of a
// table goes back the way of the tables. What 0031 promises is asked in table-design.test.ts, of the
// same function. Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { User } from './helpers/accounts.ts'
import { beginScope, install } from './helpers/install.ts'
import { newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, memberOf, plainRole } from './helpers/people.ts'
import { activate, currentDefinition, writeChange, writeUndo } from './helpers/role-change.ts'
import type { ChangeForm, ChangeRows } from './helpers/role-change.ts'
import { buildRow, insertRow } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'
import {
  FIELD,
  LABEL_HELPERS,
  TABLE,
  TYPE,
  activateTable,
  currentDocument,
  tableFlow,
  withField,
  withLabel,
  withTable,
  writeColumn,
} from './helpers/table-change.ts'
import type { Document, TableChanged } from './helpers/table-change.ts'
import { createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})
afterAll(() => teardown([app, owner], db))

const NEXT = 'field_ba9876543210'
const NAME = { tr: 'Kaplama', en: 'Coating' }
const START = withTable({
  ...ROLES,
  inspector: plainRole({ party_kind: 'main_contractor' }),
  hides_some: plainRole({ hidden_fields: { [TYPE]: ['area'] } }),
})

async function firm(): Promise<Firm> {
  const at = await newFirm(app)
  await install(app, at.boss, at, START)
  return at
}
/** Any change of a table: what the document is after it. */
const change = (
  at: Firm,
  to: (now: Document) => Document,
  by: User = at.boss,
): Promise<TableChanged> =>
  tableFlow(app, by, at, async (c) =>
    writeColumn(c, by, at, { document: to(await currentDocument(c, at.projectId)) }),
  )
const takeBack = (at: Firm, rows: ChangeRows, form: ChangeForm = {}): Promise<TableChanged> =>
  tableFlow(app, at.boss, at, (c) => writeUndo(c, at.boss, at, rows, { aboutTable: true, ...form }))
const documentOf = (at: Firm): Promise<Document> => currentDocument(owner, at.projectId)

/** A record of the type in which something was written into each of these since they were there. */
async function writtenInto(at: Firm, ...fields: readonly string[]): Promise<void> {
  const tenant = {
    ...{ accountId: at.accountId, projectId: at.projectId, userId: at.boss.id },
    definitionVersionId: await currentDefinition(owner, at.projectId),
  } as unknown as Tenant
  const record = randomUUID()
  const values = Object.fromEntries(fields.map((field) => [field, 'x']))
  await insertRow(owner, 'record', {
    ...(await buildRow(owner, 'record', tenant)),
    ...{ id: record, type: TYPE, data: values },
  })
  const operation = await buildRow(owner, 'operation', tenant)
  await insertRow(owner, 'operation', operation)
  await owner.query(
    `insert into record_change (account_id, project_id, operation_id, record_id, record_type, path,
                                new_value, created_by)
     select $1, $2, $3, $4, $5, f, '"x"', $6 from unnest($7::text[]) f`,
    [at.accountId, at.projectId, operation['id'], record, TYPE, at.boss.id, fields],
  )
}

describe('a name goes in force and is taken back', () => {
  it('of a column of a package, with values in it; the definition is the one of before', async () => {
    const at = await firm()
    await writtenInto(at, 'note')
    const { outcome, rows } = await change(at, (now) => withLabel(now))
    expect(outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(withLabel(START))
    const back = await takeBack(at, rows)
    expect(back.outcome).toBe('activated')
    expect(await currentDefinition(owner, at.projectId)).toBe(back.rows.versionId)
    expect(await documentOf(at)).toEqual(START)
    // what an undoing brought back is no change of its own
    expect((await takeBack(at, back.rows)).outcome).toBe('invalid_patch')
  })

  it('of a column that was added, by a manager; its own adding is not the last change then', async () => {
    const at = await firm()
    const manager = await memberOf(app, owner, at, { roles: ['boss'] })
    const { rows: added } = await change(at, (now) => withField(now))
    await writtenInto(at, FIELD)
    const { outcome, rows } = await change(at, (now) => withLabel(now, NAME, FIELD), manager)
    expect(outcome).toBe('activated')
    expect((await takeBack(at, added)).outcome).toBe('invalid_patch')
    // somebody wrote into it, and its name goes back all the same
    expect((await takeBack(at, rows)).outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(withField(START))
  })

  it('not by whoever may not change the roles', async () => {
    const at = await firm()
    const lead = await memberOf(app, owner, at, { roles: ['lead'] })
    const answer = await inSession(app, at, async () => {
      const { patchId } = await writeColumn(app, lead, at, { document: withLabel(START) })
      return activateTable(app, lead.token, at.projectId, patchId)
    })
    expect(answer).toBe('forbidden')
  })

  it('nor the way of the roles, there or back', async () => {
    const at = await firm()
    const { rows } = await change(at, (now) => withLabel(now))
    const answers = await inSession(app, at, async () => {
      const { token } = at.boss
      const document = withLabel(withLabel(START), { tr: 'Not', en: 'Note' })
      const next = await writeColumn(app, at.boss, at, { document })
      const undo = await writeUndo(app, at.boss, at, rows, { aboutTable: true })
      return [
        (await activate(app, token, at.projectId, next.patchId)).outcome,
        (await activate(app, token, at.projectId, undo.patchId)).outcome,
      ]
    })
    expect(answers).toEqual(['invalid_patch', 'invalid_patch'])
  })
})

type Break = (d: Document) => unknown
/** The type with something else in it. */
const inType =
  (over: (type: Document['record_types'][string]) => object): Break =>
  (d) => {
    const now = d.record_types[TYPE]
    if (now === undefined) throw new Error('no type')
    return { ...d, record_types: { ...d.record_types, [TYPE]: { ...now, ...over(now) } } }
  }
const note = (over: object): Break =>
  inType(({ fields }) => ({
    fields: { ...fields, note: { ...(fields['note'] as object), ...over } },
  }))
const inRole =
  (over: object): Break =>
  (d) => ({
    ...d,
    roles: { ...d.roles, inspector: { ...(d.roles['inspector'] as object), ...over } },
  })

/** Beside the name of one field, one thing more or one thing else. */
const REFUSED: Readonly<Record<string, Break>> = {
  'the name of a second field': (d) => withLabel(d, NAME, 'area'),
  'the name of a field of another type': (d) => ({
    ...d,
    record_types: {
      ...d.record_types,
      other_record: { ...d.record_types['other_record'], fields: { number: { label: NAME } } },
    },
  }),
  'another type of value': note({ type: 'number' }),
  'who writes it': note({ editable_by: ['viewer'] }),
  'that it must be filled': note({ required: true }),
  'that it was added here': note({ custom: true }),
  'a field less': inType(({ fields }) => ({
    fields: Object.fromEntries(Object.entries(fields).filter(([name]) => name !== 'area')),
  })),
  'a field more': (d) => withField(d),
  'the name of the type': inType(() => ({ label: NAME })),
  'the module of the type': inType(() => ({ module: 'other' })),
  'a right of a role': inRole({ records: { [TYPE]: ['delete'] } }),
  'the name of a role': inRole({ label: NAME }),
  'a role more': (d) => ({ ...d, roles: { ...d.roles, fresh: plainRole() } }),
  'the name of a table': (d) => ({
    ...d,
    views: { ...d.views, [TABLE]: { ...d.views[TABLE], label: NAME } },
  }),
  'another order of the columns': (d) => ({
    ...d,
    views: { ...d.views, [TABLE]: { ...d.views[TABLE], columns: ['area', 'number'] } },
  }),
  'who approves an import': (d) => ({
    ...d,
    imports: { sample_import: { ...d.imports['sample_import'], approve_roles: ['viewer'] } },
  }),
  'the languages of the project': (d) => ({ ...d, project: { languages: ['tr'] } }),
  'a part that was not there': (d) => ({ ...d, metrics: {} }),

  'no name any more': note({ label: undefined }),
  'a name that is null': note({ label: null }),
  'a name that is no list of languages': note({ label: 'Coating' }),
  'names in a row': note({ label: ['tr', 'en'] }),
  'a name in no language': note({ label: {} }),
  'a name in one language of two': note({ label: { tr: 'Kaplama' } }),
  'a name in a language the project does not have': note({ label: { ...NAME, de: 'Farbe' } }),
  'an empty name': note({ label: { ...NAME, en: '' } }),
  'a name of 61 letters': note({ label: { ...NAME, en: 'x'.repeat(61) } }),
  'a name that is a number': note({ label: { ...NAME, en: 7 } }),
  'a name with something inside': note({ label: { ...NAME, en: { deep: ['x'] } } }),
}

describe('two definitions that differ by the name of one field and nothing else', () => {
  const renamedIn = async (before: unknown, after: unknown): Promise<unknown> => {
    const { rows } = await owner.query('select * from app_table_renamed_field($1, $2)', [
      JSON.stringify(before),
      JSON.stringify(after),
    ])
    return rows
  }

  it('its first name, another one, the longest', async () => {
    const found = [{ type: TYPE, field: 'note' }]
    expect(await renamedIn(START, withLabel(START))).toEqual(found)
    const long = { tr: '𝛼'.repeat(60), en: 'x' }
    expect(await renamedIn(withLabel(START), withLabel(START, long))).toEqual(found)
    // one that was written in a language the project has no more
    const old = withLabel(START, { ...NAME, de: 'Farbe' })
    expect(await renamedIn(old, withLabel(START))).toEqual(found)
  })

  it.each(Object.entries(REFUSED))('not %s', async (_name, more) => {
    expect(await renamedIn(START, more(withLabel(START)))).toEqual([])
  })

  it('nor a field of a group, nor nothing at all, nor what is no definition', async () => {
    const grouped = (label: object): unknown =>
      inType(() => ({ field_groups: { places: { fields: { heat: { label } } } } }))(START)
    expect(await renamedIn(grouped({ tr: 'a', en: 'a' }), grouped(NAME))).toEqual([])
    expect(await renamedIn(START, START)).toEqual([])
    for (const nothing of [{}, [], null, 'x', { record_types: [] }, { record_types: null }]) {
      expect(await renamedIn(START, nothing)).toEqual([])
      expect(await renamedIn(nothing, START)).toEqual([])
      expect(await renamedIn(nothing, nothing)).toEqual([])
    }
    const bare = { ...START, record_types: { [TYPE]: null, other_record: { fields: null } } }
    expect(await renamedIn(bare, bare)).toEqual([])
    expect(await renamedIn(START, bare)).toEqual([])
  })

  it.each([
    'a right of a role',
    'the name of a second field',
    'a name of 61 letters',
    'a field more',
  ])('and the activation asks it: %s', async (name) => {
    const at = await firm()
    const more = REFUSED[name] as (d: Document) => Document
    expect((await change(at, (now) => more(withLabel(now)))).outcome).toBe('invalid_patch')
    expect(await documentOf(at)).toEqual(START)
  })
})

describe('what is taken back is the last change of a table, and all of it', () => {
  /** A change of a table nobody made, said to have written the version. */
  async function forged(at: Firm, { versionId, baseId }: ChangeRows): Promise<ChangeRows> {
    const patchId = randomUUID()
    await app.query(
      `insert into definition_patch (id, account_id, project_id, base_version_id, result_version_id,
                                     patch, status, impact, decided_by, decided_at, created_by,
                                     about_table)
       values ($1, $2, $3, $4, $5, '{"ops": []}', 'applied', '{}', $6, now(), $6, true)`,
      [patchId, at.accountId, at.projectId, baseId, versionId, at.boss.id],
    )
    return { patchId, versionId, baseId }
  }
  /** A change of the roles, in force; then taken back as if it had been one of a table. */
  async function rolesTakenBack(at: Firm, to: (now: Document) => Document): Promise<string> {
    await beginScope(app, at)
    const document = to(await currentDocument(app, at.projectId))
    const rows = await writeChange(app, at.boss, at, {}, { document })
    const { outcome } = await activate(app, at.boss.token, at.projectId, rows.patchId)
    expect(outcome).toBe('activated')
    await app.query('commit')
    return inSession(app, at, async () => {
      const undo = await writeUndo(app, at.boss, at, await forged(at, rows), { aboutTable: true })
      return activateTable(app, at.boss.token, at.projectId, undo.patchId)
    })
  }

  it('a right that was taken from a role does not come back', async () => {
    const at = await firm()
    const narrowed = inRole({ records: {} }) as (d: Document) => Document
    expect(await rolesTakenBack(at, narrowed)).toBe('invalid_patch')
  })

  it('a role that was added does not go, with somebody who has it', async () => {
    const at = await firm()
    const more = (now: Document): Document => ({
      ...now,
      roles: { ...now.roles, fresh: plainRole({ party_kind: 'main_contractor' }) },
    })
    await beginScope(app, at)
    const rows = await writeChange(
      app,
      at.boss,
      at,
      {},
      { document: more(await currentDocument(app, at.projectId)) },
    )
    const done = await activate(app, at.boss.token, at.projectId, rows.patchId)
    expect(done.outcome).toBe('activated')
    await app.query('commit')
    await memberOf(app, owner, at, { roles: ['fresh'] })
    const back = await inSession(app, at, async () => {
      const undo = await writeUndo(app, at.boss, at, await forged(at, rows), { aboutTable: true })
      return activateTable(app, at.boss.token, at.projectId, undo.patchId)
    })
    expect(back).toBe('invalid_patch')
  })

  /**
   * The result differs from the current definition by one added column, as an honest undoing does: but it is the column of
   * before, with what was written into it, and not the one the last change has brought.
   */
  it('an older column does not go in the place of the one that was added last', async () => {
    const at = await firm()
    await change(at, (now) => withField(now))
    await writtenInto(at, FIELD)
    const { rows } = await change(at, (now) => withField(now, undefined, NEXT))
    const document = withField(START, undefined, NEXT)
    expect((await takeBack(at, rows, { document })).outcome).toBe('invalid_patch')
    expect((await takeBack(at, rows)).outcome).toBe('activated')
  })

  it('nor with it, nor with a name that is taken back', async () => {
    const at = await firm()
    await change(at, (now) => withField(now))
    await writtenInto(at, FIELD)
    const { rows } = await change(at, (now) => withLabel(now))
    // the name goes back, and the column of before with it; or the column alone; or to a third name
    for (const document of [
      START,
      withLabel(START),
      withLabel(withField(START), { tr: 'Not', en: 'Note' }),
    ])
      expect((await takeBack(at, rows, { document })).outcome).toBe('invalid_patch')
    expect((await takeBack(at, rows)).outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(withField(START))
  })
})

describe('the routines in the catalog', () => {
  it('nobody but the owner runs them', async () => {
    const { rows } = await owner.query(
      `select proname as name, pg_get_function_identity_arguments(oid) as args, prosecdef as definer,
              proconfig as config, provolatile as volatility,
              has_function_privilege($2, oid, 'EXECUTE') as app,
              has_function_privilege('public', oid, 'EXECUTE') as pub
         from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1::text[])
        order by proname`,
      [Object.keys(LABEL_HELPERS), db.settings.app.user],
    )
    const line = (name: string): object => ({
      ...{ name, args: LABEL_HELPERS[name], definer: false, volatility: 'i' },
      ...{ config: ['search_path=""'], app: false, pub: false },
    })
    expect(rows).toEqual(['app_table_label_fits', 'app_table_renamed_field'].map(line))
  })

  it('a name fits or does not: never neither', async () => {
    const fits = async (label: unknown, languages: unknown): Promise<unknown> => {
      const { rows } = await owner.query<{ fits: unknown }>(
        'select app_table_label_fits($1, $2) as fits',
        [label, languages].map((one) => (one === undefined ? null : JSON.stringify(one))),
      )
      return rows[0]?.fits
    }
    expect(await fits(NAME, ['tr', 'en'])).toBe(true)
    for (const [label, languages] of [
      [undefined, ['tr']],
      [NAME, undefined],
      [NAME, null],
      [NAME, []],
      [{}, []],
      [NAME, 'tr'],
      [NAME, ['tr', 'en', 'de']],
    ] as const)
      expect(await fits(label, languages), JSON.stringify([label, languages])).toBe(false)
  })
})
