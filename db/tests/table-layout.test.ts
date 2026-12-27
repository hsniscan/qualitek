// What 0034_table_layout.sql promises even if the server is wrong (decision 0031, "6b-6'nın tarifi", Adım 2;
// K37, K38): that two definitions differ by how one table is arranged for everybody and by nothing else, and
// that only the last change is taken back, all of it. What 0031 to 0033 promise is asked in the tests of
// those, of the same function. Every value is made up (rule 9).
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
import {
  LAYOUT,
  LAYOUT_HELPERS,
  TABLE,
  activateTable,
  currentDocument,
  tableFlow,
  withField,
  withLabel,
  withLayout,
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

const OTHER_ID = 'ba9876543210'
const START = withTable({ ...ROLES, inspector: plainRole({ party_kind: 'main_contractor' }) })
const ARRANGED = withLayout(START)
/** Arranged once more: another order, nothing hidden. */
const AGAIN = withLayout(START, { id: OTHER_ID, order: ['number', 'area'], hidden: [] })
/** As the table was made: the part stays, with two empty lists. */
const READY = withLayout(START, { id: OTHER_ID, order: [], hidden: [] })

async function firm(document: Document = START): Promise<Firm> {
  const at = await newFirm(app)
  await install(app, at.boss, at, document)
  return at
}
const change = (at: Firm, document: unknown, by: User = at.boss): Promise<TableChanged> =>
  tableFlow(app, by, at, (c) => writeColumn(c, by, at, { document: document as Document }))
const takeBack = (at: Firm, rows: ChangeRows, form: ChangeForm = {}): Promise<TableChanged> =>
  tableFlow(app, at.boss, at, (c) => writeUndo(c, at.boss, at, rows, { aboutTable: true, ...form }))
const documentOf = (at: Firm): Promise<Document> => currentDocument(owner, at.projectId)

const arrangedIn = async (before: unknown, after: unknown): Promise<unknown> => {
  const { rows } = await owner.query('select * from app_table_arranged($1, $2)', [
    JSON.stringify(before),
    JSON.stringify(after),
  ])
  return rows
}

describe('an arrangement goes in force and is taken back', () => {
  it('the first one, a second, and the table as it was made; the id of before comes back', async () => {
    const at = await firm()
    const first = await change(at, ARRANGED)
    expect(first.outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(ARRANGED)
    const second = await change(at, AGAIN)
    expect(second.outcome).toBe('activated')
    expect((await takeBack(at, second.rows)).outcome).toBe('activated')
    // K37: with the id it had, by which what people arranged upon it counts again
    expect(await documentOf(at)).toEqual(ARRANGED)
    expect((await change(at, READY)).outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(READY)
  })

  it('the first one goes back to a table without any; what that brought back is no change', async () => {
    const at = await firm()
    const { rows } = await change(at, ARRANGED)
    const back = await takeBack(at, rows)
    expect(back.outcome).toBe('activated')
    expect(await currentDefinition(owner, at.projectId)).toBe(back.rows.versionId)
    expect(await documentOf(at)).toEqual(START)
    expect((await takeBack(at, back.rows)).outcome).toBe('invalid_patch')
  })

  it('by a manager, and not by whoever may not change the roles', async () => {
    const at = await firm()
    const lead = await memberOf(app, owner, at, { roles: ['lead'] })
    const answer = await inSession(app, at, async () => {
      const { patchId } = await writeColumn(app, lead, at, { document: ARRANGED })
      return activateTable(app, lead.token, at.projectId, patchId)
    })
    expect(answer).toBe('forbidden')
    const manager = await memberOf(app, owner, at, { roles: ['boss'] })
    expect((await change(at, ARRANGED, manager)).outcome).toBe('activated')
  })

  it('nor the way of the roles, there or back', async () => {
    const at = await firm()
    const { rows } = await change(at, ARRANGED)
    const answers = await inSession(app, at, async () => {
      const { token } = at.boss
      const next = await writeColumn(app, at.boss, at, { document: AGAIN })
      const undo = await writeUndo(app, at.boss, at, rows, { aboutTable: true })
      return [
        (await activate(app, token, at.projectId, next.patchId)).outcome,
        (await activate(app, token, at.projectId, undo.patchId)).outcome,
      ]
    })
    expect(answers).toEqual(['invalid_patch', 'invalid_patch'])
  })

  it('beside the other changes of a table: a column and a name are added and taken back', async () => {
    const at = await firm(ARRANGED)
    const added = await change(at, withField(ARRANGED))
    expect(added.outcome).toBe('activated')
    expect((await takeBack(at, added.rows)).outcome).toBe('activated')
    const named = await change(at, withLabel(ARRANGED))
    expect(named.outcome).toBe('activated')
    expect((await takeBack(at, named.rows)).outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(ARRANGED)
  })
})

type Part = Readonly<Record<string, unknown>>
const inView =
  (id: string, over: Part) =>
  (d: Document): unknown => ({ ...d, views: { ...d.views, [id]: { ...d.views[id], ...over } } })
const layout = (over: Part) => (): unknown => withLayout(START, { ...LAYOUT, ...over })
const lists = (key: 'order' | 'hidden'): Readonly<Record<string, (d: Document) => unknown>> => ({
  [`no ${key}`]: layout({ [key]: undefined }),
  [`${key} that is null`]: layout({ [key]: null }),
  [`${key} that is a text`]: layout({ [key]: 'area' }),
  [`${key} that is an object`]: layout({ [key]: { area: 1 } }),
  [`a name twice in ${key}`]: layout({ [key]: ['area', 'number', 'area'] }),
  [`a number in ${key}`]: layout({ [key]: ['area', 7] }),
  [`null in ${key}`]: layout({ [key]: ['area', null] }),
  [`a list in ${key}`]: layout({ [key]: [['area']] }),
  [`an empty name in ${key}`]: layout({ [key]: [''] }),
  [`a group in ${key}`]: layout({ [key]: ['group:places'] }),
  [`a name with a line break in ${key}`]: layout({ [key]: ['area\n'] }),
  [`401 names in ${key}`]: layout({
    [key]: Array.from({ length: 401 }, (_v, i) => `name_${String(i)}`),
  }),
})

/** Beside the arrangement one thing more, or the arrangement in another form. */
const REFUSED: Readonly<Record<string, (d: Document) => unknown>> = {
  'the list the table is written with, in another order': inView(TABLE, {
    columns: ['area', { group: 'places' }, 'number'],
  }),
  'a column less in that list': inView(TABLE, { columns: ['number', { group: 'places' }] }),
  'a column more in that list': inView(TABLE, {
    columns: ['number', { group: 'places' }, 'area', 'note'],
  }),
  'the filters of the table': inView(TABLE, { filters: [] }),
  'how the table is filled': inView(TABLE, { edit: 'form' }),
  'the records of the table': inView(TABLE, { record_type: 'other_record' }),
  'the kind of the table': inView(TABLE, { type: 'form' }),
  'the same of a second table': inView('second_table', { layout: LAYOUT }),
  'the columns of another table': inView('other_table', { columns: [] }),
  'a table more': inView('new_table', { type: 'grid' }),
  'a table less': (d) => ({
    ...d,
    views: Object.fromEntries(Object.entries(d.views).filter(([id]) => id !== 'other_table')),
  }),
  'a field more': withField,
  'the name of a field': (d) => withLabel(d),
  'a right of a role': (d) => ({ ...d, roles: { ...d.roles, inspector: plainRole() } }),
  'who approves an import': (d) => ({ ...d, imports: {} }),
  'the languages of the project': (d) => ({ ...d, project: { languages: ['tr'] } }),
  'a part that was not there': (d) => ({ ...d, metrics: {} }),

  'no arrangement': () => START,
  'an arrangement that is null': () => withLayout(START, null),
  'an arrangement that is a list': () => withLayout(START, []),
  'an empty arrangement': () => withLayout(START, {}),
  'something more in it': layout({ note: 'x' }),
  'no id': layout({ id: undefined }),
  'an id that is null': layout({ id: null }),
  'an id that is a number': layout({ id: 123_456_789_012 }),
  'an id of eleven digits': layout({ id: LAYOUT.id.slice(1) }),
  'an id of thirteen': layout({ id: `${LAYOUT.id}0` }),
  'an id in capitals': layout({ id: LAYOUT.id.toUpperCase() }),
  'an id with a line break': layout({ id: `${LAYOUT.id}\n` }),
  ...lists('order'),
  ...lists('hidden'),
}

describe('two definitions that differ by how one table is arranged and nothing else', () => {
  it('for the first time, another time, as it was made, and with as many names as it takes', async () => {
    const found = [{ view: TABLE }]
    expect(await arrangedIn(START, ARRANGED)).toEqual(found)
    expect(await arrangedIn(ARRANGED, AGAIN)).toEqual(found)
    expect(await arrangedIn(ARRANGED, READY)).toEqual(found)
    // the same order and nothing else but the id: whether that is a change the server asks
    expect(await arrangedIn(ARRANGED, layout({ id: OTHER_ID })())).toEqual(found)
    const names = Array.from({ length: 400 }, (_v, i) => `side_${String(i)}.crew[10].heat_no`)
    expect(await arrangedIn(START, layout({ order: names, hidden: names })())).toEqual(found)
  })

  it.each(Object.entries(REFUSED))('not %s', async (_name, more) => {
    expect(await arrangedIn(START, more(ARRANGED))).toEqual([])
  })

  it('nor under the id of before, nor by the arrangement being gone', async () => {
    expect(await arrangedIn(ARRANGED, layout({ hidden: [] })())).toEqual([])
    expect(await arrangedIn(ARRANGED, ARRANGED)).toEqual([])
    expect(await arrangedIn(ARRANGED, START)).toEqual([])
  })

  it('nor of a view that is no table', async () => {
    for (const id of ['sample_form', 'no_type']) {
      const before = inView(id, id === 'no_type' ? { record_type: 'x' } : {})(START) as Document
      expect(await arrangedIn(before, inView(id, { layout: LAYOUT })(before)), id).toEqual([])
    }
  })

  it('nor nothing at all, nor what is no definition', async () => {
    expect(await arrangedIn(START, START)).toEqual([])
    const nothings = [{}, [], null, 'x', 7, { views: [] }, { views: null }, { views: {} }]
    for (const nothing of nothings) {
      expect(await arrangedIn(START, nothing)).toEqual([])
      expect(await arrangedIn(nothing, ARRANGED)).toEqual([])
      expect(await arrangedIn(nothing, nothing)).toEqual([])
    }
    const bare = { ...START, views: { ...START.views, [TABLE]: null } }
    expect(await arrangedIn(bare, ARRANGED)).toEqual([])
    expect(await arrangedIn(ARRANGED, bare)).toEqual([])
    const { rows } = await owner.query('select * from app_table_arranged(null, null)')
    expect(rows).toEqual([])
  })

  it.each([
    'the list the table is written with, in another order',
    'a column less in that list',
    'the same of a second table',
    'a right of a role',
    'a field more',
    'no order',
  ])('and the activation asks it: %s', async (name) => {
    const at = await firm()
    const more = REFUSED[name]
    expect((await change(at, more?.(ARRANGED))).outcome).toBe('invalid_patch')
    expect(await documentOf(at)).toEqual(START)
  })

  it('and the activation asks it of the id of before too', async () => {
    const at = await firm(ARRANGED)
    expect((await change(at, layout({ hidden: [] })())).outcome).toBe('invalid_patch')
    expect(await documentOf(at)).toEqual(ARRANGED)
  })
})

describe('what is taken back is the last change of a table, and all of it', () => {
  it('nothing but the definition of before comes out', async () => {
    const at = await firm(ARRANGED)
    const { rows } = await change(at, AGAIN)
    // each differs from the current one by an arrangement alone, or by one and something more
    for (const document of [START, READY, inView(TABLE, { columns: ['area'] })(ARRANGED)])
      expect(
        (await takeBack(at, rows, { document: document as Document })).outcome,
        JSON.stringify(document),
      ).toBe('invalid_patch')
    expect((await takeBack(at, rows)).outcome).toBe('activated')
  })

  it('not one that is followed by another', async () => {
    const at = await firm()
    const first = await change(at, ARRANGED)
    await change(at, withLabel(ARRANGED))
    expect((await takeBack(at, first.rows)).outcome).toBe('invalid_patch')
  })

  /** The result is the definition of before, and still the step that is undone was none of a table. */
  it('nor a change of the roles that somebody calls one of a table', async () => {
    const at = await firm(ARRANGED)
    await beginScope(app, at)
    const roles = { ...START.roles, inspector: plainRole() }
    const document = { ...ARRANGED, roles }
    const { versionId, baseId, patchId } = await writeChange(app, at.boss, at, {}, { document })
    const { outcome } = await activate(app, at.boss.token, at.projectId, patchId)
    expect(outcome).toBe('activated')
    await app.query('commit')
    const answer = await inSession(app, at, async () => {
      const forged = randomUUID()
      await app.query(
        `insert into definition_patch (id, account_id, project_id, base_version_id, result_version_id,
                                       patch, status, impact, decided_by, decided_at, created_by,
                                       about_table)
         values ($1, $2, $3, $4, $5, '{"ops": []}', 'applied', '{}', $6, now(), $6, true)`,
        [forged, at.accountId, at.projectId, baseId, versionId, at.boss.id],
      )
      const rows = { patchId: forged, versionId, baseId }
      const undo = await writeUndo(app, at.boss, at, rows, { aboutTable: true })
      return activateTable(app, at.boss.token, at.projectId, undo.patchId)
    })
    expect(answer).toBe('invalid_patch')
  })
})

describe('the routines in the catalog', () => {
  it('nobody but the owner runs the one of this step; the activation is as it was', async () => {
    const { rows } = await owner.query(
      `select proname as name, pg_get_function_identity_arguments(oid) as args, prosecdef as definer,
              proconfig as config, provolatile as volatility,
              has_function_privilege($2, oid, 'EXECUTE') as app,
              has_function_privilege('public', oid, 'EXECUTE') as pub
         from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1::text[])
        order by proname desc`,
      [[...Object.keys(LAYOUT_HELPERS), 'app_definition_activate_table'], db.settings.app.user],
    )
    const config = ['search_path=""']
    expect(rows).toEqual([
      ...Object.entries(LAYOUT_HELPERS).map(([name, args]) => ({
        ...{ name, args, definer: false, config, volatility: 'i', app: false, pub: false },
      })),
      {
        ...{ name: 'app_definition_activate_table', definer: true, config, volatility: 'v' },
        ...{
          args: 'p_token_hash bytea, p_project_id uuid, p_patch_id uuid',
          app: true,
          pub: false,
        },
      },
    ])
  })
})
