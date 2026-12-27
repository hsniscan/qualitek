// A column that is taken away and brought back goes in force and is taken back (0033, decision 0031,
// "6b-2'nin tarifi", Adım 6; K26, order 2): with what was written into it, by whoever may change the
// roles, and never with anything else. Which differences are let through is asked in
// column-archive.test.ts. Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { planArchiveColumn, planRestoreColumn } from '../../libs/engine/src/index.ts'
import { readRealDefinition } from '../../libs/engine/tests/support.ts'
import type { User } from './helpers/accounts.ts'
import { AREA, AWAY, ENTRY, HAD, TYPE, WHOLE, edited } from './helpers/archive-change.ts'
import type { Part } from './helpers/archive-change.ts'
import { install } from './helpers/install.ts'
import { newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { memberOf } from './helpers/people.ts'
import { activate, currentDefinition, writeChange, writeUndo } from './helpers/role-change.ts'
import type { ChangeForm, ChangeRows } from './helpers/role-change.ts'
import { buildRow, insertRow } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'
import {
  activateTable,
  currentDocument,
  FIELD,
  tableFlow,
  writeColumn,
} from './helpers/table-change.ts'
import type { TableChanged } from './helpers/table-change.ts'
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

async function firm(document: Part = WHOLE): Promise<Firm> {
  const at = await newFirm(app)
  await install(app, at.boss, at, document)
  return at
}
const change = (at: Firm, document: Part, by: User = at.boss): Promise<TableChanged> =>
  tableFlow(app, by, at, (c) => writeChange(c, by, at, {}, { document, aboutTable: true }))
const takeBack = (at: Firm, rows: ChangeRows, form: ChangeForm = {}): Promise<TableChanged> =>
  tableFlow(app, at.boss, at, (c) => writeUndo(c, at.boss, at, rows, { aboutTable: true, ...form }))
const documentOf = (at: Firm): Promise<unknown> => currentDocument(owner, at.projectId)

/** A record in which something was written into the field, long before any version of today. */
async function writtenInto(at: Firm, field: string, updatedAt?: string): Promise<string> {
  const tenant = {
    ...{ accountId: at.accountId, projectId: at.projectId, userId: at.boss.id },
    definitionVersionId: await currentDefinition(owner, at.projectId),
  } as unknown as Tenant
  const id = randomUUID()
  await insertRow(owner, 'record', {
    ...(await buildRow(owner, 'record', tenant)),
    ...{ id, type: TYPE, data: { [field]: 'x' } },
    ...(updatedAt === undefined ? {} : { created_at: updatedAt, updated_at: updatedAt }),
  })
  const operation = await buildRow(owner, 'operation', tenant)
  await insertRow(owner, 'operation', operation)
  await owner.query(
    `insert into record_change (account_id, project_id, operation_id, record_id, record_type, path,
                                new_value, created_by)
     values ($1, $2, $3, $4, $5, $6, '"x"', $7)`,
    [at.accountId, at.projectId, operation['id'], id, TYPE, field, at.boss.id],
  )
  return id
}
const recordOf = async (id: string): Promise<unknown> =>
  (await owner.query('select data, version from record where id = $1', [id])).rows[0]

const ADDED_FIELD: Part = { type: 'text', label: { tr: 'Boya', en: 'Paint' }, custom: true }
/** The definition with a column that was added in the project; `boss` alone reads it. */
const START = edited(WHOLE, ['roles'], { boss: (WHOLE['roles'] as Part)['boss'] })
const TABLE_COLUMNS = ['views', 'sample_table', 'columns']
const columnsOf = (document: Part): readonly unknown[] =>
  ((document['views'] as Part)['sample_table'] as Part)['columns'] as readonly unknown[]
const WITH_ADDED = edited(
  edited(START, ['record_types', TYPE, 'fields', FIELD], ADDED_FIELD),
  TABLE_COLUMNS,
  [...columnsOf(START), FIELD],
)
const ADDED_AWAY = edited(START, ['record_types', TYPE, 'archived_fields'], {
  [FIELD]: {
    field: ADDED_FIELD,
    places: [{ at: TABLE_COLUMNS, entry: FIELD, before: 'note' }],
    roles: { boss: HAD['boss'] },
  },
})

describe('a column goes and comes back', () => {
  it('there and back, each step taken back as well, with a value in it that nothing touches', async () => {
    const at = await firm()
    const id = await writtenInto(at, AREA)
    const was = await recordOf(id)
    const away = await change(at, AWAY)
    expect(away.outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(AWAY)

    const undone = await takeBack(at, away.rows)
    expect(undone.outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(WHOLE)

    await change(at, AWAY)
    const back = await change(at, WHOLE)
    expect(back.outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(WHOLE)
    expect((await takeBack(at, back.rows)).outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(AWAY)
    expect(await recordOf(id)).toEqual(was)
  })

  it('by a manager, and not by whoever may not change the roles', async () => {
    const at = await firm()
    const other = await memberOf(app, owner, at, { roles: ['inside_listed'] })
    const answer = await inSession(app, at, async () => {
      const { patchId } = await writeColumn(app, other, at, { document: AWAY })
      return activateTable(app, other.token, at.projectId, patchId)
    })
    expect(answer).toBe('forbidden')
    const manager = await memberOf(app, owner, at, { roles: ['boss'] })
    expect((await change(at, AWAY, manager)).outcome).toBe('activated')
    expect((await change(at, WHOLE, manager)).outcome).toBe('activated')
  })

  it('nor the way of the roles, there or back', async () => {
    const at = await firm()
    const { rows } = await change(at, AWAY)
    const answers = await inSession(app, at, async () => {
      const { token } = at.boss
      const next = await writeColumn(app, at.boss, at, { document: WHOLE })
      const undo = await writeUndo(app, at.boss, at, rows, { aboutTable: true })
      return [
        (await activate(app, token, at.projectId, next.patchId)).outcome,
        (await activate(app, token, at.projectId, undo.patchId)).outcome,
      ]
    })
    expect(answers).toEqual(['invalid_patch', 'invalid_patch'])
  })

  it('and nothing else with it', async () => {
    const at = await firm()
    const lie = edited(AWAY, ['record_types', TYPE, 'archived_fields', AREA, 'roles'], {
      ...HAD,
      outside_no_records: { sees: true, listed: false, in: [] },
    })
    expect((await change(at, lie)).outcome).toBe('invalid_patch')
    const right = edited(AWAY, ['roles', 'outside_sees', 'manage_users'], true)
    expect((await change(at, right)).outcome).toBe('invalid_patch')
    expect(await documentOf(at)).toEqual(WHOLE)
    await change(at, AWAY)
    const open = edited(WHOLE, ['roles', 'outside_hidden', 'hidden_fields', TYPE], ['note'])
    expect((await change(at, open)).outcome).toBe('invalid_patch')
    expect(await documentOf(at)).toEqual(AWAY)
  })

  it('what is taken back is the last change alone, and all of it', async () => {
    const at = await firm()
    const away = await change(at, AWAY)
    const back = await change(at, WHOLE)
    // the going is not the last change any more
    expect((await takeBack(at, away.rows)).outcome).toBe('invalid_patch')
    // the archive would hold what nobody took away: another entry, or none
    const forged = edited(AWAY, ['record_types', TYPE, 'archived_fields', AREA], {
      ...ENTRY,
      places: [],
    })
    expect((await takeBack(at, back.rows, { document: forged })).outcome).toBe('invalid_patch')
    expect((await takeBack(at, back.rows)).outcome).toBe('activated')
  })
})

describe('a column that was added in the project', () => {
  it('goes and comes back with what was written into it; its adding is taken back no more', async () => {
    const at = await firm(START)
    const added = await change(at, WITH_ADDED)
    expect(added.outcome).toBe('activated')
    await writtenInto(at, FIELD)
    const away = await change(at, ADDED_AWAY)
    expect(away.outcome).toBe('activated')
    expect((await takeBack(at, added.rows)).outcome).toBe('invalid_patch')
    // written into, and the question is not asked
    expect((await takeBack(at, away.rows)).outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(WITH_ADDED)
  })

  /**
   * K26, order 2. Between the definition that would come out and the one in force lies one added column, as when an adding
   * is taken back: but it is one that came back, with what was written into it long ago.
   */
  it('is not dropped by taking its return back without putting it into the archive', async () => {
    const at = await firm(START)
    await change(at, WITH_ADDED)
    await writtenInto(at, FIELD, '2026-01-01T00:00:00Z')
    await change(at, ADDED_AWAY)
    const back = await change(at, WITH_ADDED)
    expect(back.outcome).toBe('activated')
    expect((await takeBack(at, back.rows, { document: START })).outcome).toBe('invalid_patch')
    expect((await takeBack(at, back.rows)).outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(ADDED_AWAY)
  })

  it('is not added under the id of one in the archive of the type', async () => {
    const at = await firm(ADDED_AWAY)
    const archive = ['record_types', TYPE, 'archived_fields']
    const held = ((ADDED_AWAY['record_types'] as Part)[TYPE] as Part)['archived_fields']
    expect((await change(at, edited(WITH_ADDED, archive, held))).outcome).toBe('invalid_patch')
    // another one may be
    const other = JSON.stringify(WITH_ADDED).replaceAll(FIELD, 'field_ba9876543210')
    const next = edited(JSON.parse(other) as Part, archive, held)
    expect((await change(at, next)).outcome).toBe('activated')
  })
})

describe('the ready packages', () => {
  const real = readRealDefinition()
  // The table keeps a folded group in its list of columns; the other field is the only filter of what a
  // module has added to the table.
  it.each([
    ['weld_log_grid', 'noi_no'],
    ['welder_grid', 'first_rt_status'],
  ])('%s: %s goes, comes back, and each is taken back', async (view, field) => {
    const at = await firm(real)
    const plan = planArchiveColumn(real, { view, field })
    if (!plan.ok) throw new Error(JSON.stringify(plan))
    const without = plan.definition as unknown as Part
    const away = await change(at, without)
    expect(away.outcome).toBe('activated')
    expect((await takeBack(at, away.rows)).outcome).toBe('activated')
    expect((await change(at, without)).outcome).toBe('activated')
    const returned = planRestoreColumn(plan.definition, { view, field })
    if (!returned.ok) throw new Error(JSON.stringify(returned))
    const back = await change(at, returned.definition)
    expect(back.outcome).toBe('activated')
    expect((await takeBack(at, back.rows)).outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(without)
  })
})
