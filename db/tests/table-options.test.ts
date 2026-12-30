// What 0040_option_lists.sql promises even if the server is wrong (decision 0031, "6b-4'ün tarifi", Parça B; K60, K61,
// K67, K68, K71): that two definitions differ by the options of one list and by nothing else, that no option leaves it or
// becomes another one, and that an option somebody wrote into a record is not taken back. What 0031 to 0036 promise is
// asked in the tests of those, of the same function. Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { User } from './helpers/accounts.ts'
import { APP_OBJECT_ALLOWLIST } from './helpers/exposure.ts'
import { beginScope, install } from './helpers/install.ts'
import { newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, memberOf, plainRole } from './helpers/people.ts'
import { activate, currentDefinition, writeUndo } from './helpers/role-change.ts'
import type { ChangeForm, ChangeRows } from './helpers/role-change.ts'
import { buildRow, insertRow } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'
import {
  OPTION_FUNCTIONS,
  OPTION_HELPERS,
  TABLE,
  TYPE,
  activateTable,
  currentDocument,
  tableFlow,
  withCard,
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

type Part = Readonly<Record<string, unknown>>
type Items = readonly unknown[]
interface Listed extends Document {
  readonly option_lists: Readonly<Record<string, Part>>
}

const both = (name: string): Part => ({ tr: name, en: name })
const ID = 'option_0123456789ab'
const NEXT = 'option_ba9876543210'
const [LIST, OTHER, GROUPED, ROWS] = ['sample_kinds', 'other_kinds', 'sample_places', 'row_kinds']
const list = (items: unknown, over: Part = {}): Part => ({
  ...{ label: { tr: 'Türler', en: 'Kinds' }, module: 'sample', items },
  ...over,
})
const ONE: Part = {
  ...{ id: 'one', label: { tr: 'Bir', en: 'One' }, short: { tr: 'B', en: 'O' }, order: 10 },
}
const TWO: Part = { id: 'two', label: { tr: 'İki', en: 'Two' }, order: 20, color: 'red' }
const OFF: Part = { id: 'off', label: { tr: 'Eski', en: 'Old' }, order: 5, active: false }
const ITEMS: Items = [ONE, TWO, OFF]
/** Without a place in the list, as one that was written in the project. */
const PLAIN: Items = [
  { id: 'option_1', label: both('Gündüz') },
  { id: 'option_2', label: both('Gece') },
]

const TABLES = withTable({ ...ROLES, inspector: plainRole({ party_kind: 'main_contractor' }) })
const START: Listed = {
  ...TABLES,
  record_types: {
    ...TABLES.record_types,
    other_record: {
      ...{ module: 'sample' },
      fields: {
        number: { type: 'text' },
        checks: { type: 'table', rows: { over: ROWS }, columns: {} },
      },
    },
  },
  option_lists: {
    [LIST]: list(ITEMS),
    [OTHER]: list(PLAIN, { custom: true }),
    [GROUPED]: list(ITEMS),
    [ROWS]: list(ITEMS),
  },
}
const withItems = (items: unknown, id: string = LIST, d: Document = START): Listed => {
  const { option_lists: lists } = d as Listed
  return { ...d, option_lists: { ...lists, [id]: { ...lists[id], items } } }
}

const without = (node: Part, key: string): Part =>
  Object.fromEntries(Object.entries(node).filter(([name]) => name !== key))
const RENAMED: Part = { ...without(ONE, 'short'), label: both('Tek') }
const NEW: Part = { id: ID, label: both('Üç'), order: 21 }
const OPENED = without(OFF, 'active')
/** All four at once. */
const EDITED = withItems([RENAMED, { ...TWO, active: false }, OPENED, NEW])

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

const editedIn = async (before: unknown, after: unknown): Promise<unknown> => {
  const { rows } = await owner.query('select * from app_table_options_edited($1, $2)', [
    JSON.stringify(before),
    JSON.stringify(after),
  ])
  return rows
}
const found = (added: readonly string[] = [], of: string = LIST): unknown => [{ list: of, added }]

describe('the options of a list go in force and are taken back', () => {
  it('a name, one that is added, one closed and one opened: all at once, there and back', async () => {
    const at = await firm()
    const { outcome, rows } = await change(at, EDITED)
    expect(outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(EDITED)
    const back = await takeBack(at, rows)
    expect(back.outcome).toBe('activated')
    expect(await currentDefinition(owner, at.projectId)).toBe(back.rows.versionId)
    expect(await documentOf(at)).toEqual(START)
    // what an undoing brought back is no change of its own
    expect((await takeBack(at, back.rows)).outcome).toBe('invalid_patch')
  })

  it('by a manager, and not by whoever may not change the roles', async () => {
    const at = await firm()
    const lead = await memberOf(app, owner, at, { roles: ['lead'] })
    const answer = await inSession(app, at, async () => {
      const { patchId } = await writeColumn(app, lead, at, { document: EDITED })
      return activateTable(app, lead.token, at.projectId, patchId)
    })
    expect(answer).toBe('forbidden')
    const manager = await memberOf(app, owner, at, { roles: ['boss'] })
    expect((await change(at, EDITED, manager)).outcome).toBe('activated')
  })

  it('nor the way of the roles, there or back', async () => {
    const at = await firm()
    const { rows } = await change(at, EDITED)
    const answers = await inSession(app, at, async () => {
      const { token } = at.boss
      const next = await writeColumn(app, at.boss, at, { document: withItems(ITEMS) })
      const undo = await writeUndo(app, at.boss, at, rows, { aboutTable: true })
      return [
        (await activate(app, token, at.projectId, next.patchId)).outcome,
        (await activate(app, token, at.projectId, undo.patchId)).outcome,
      ]
    })
    expect(answers).toEqual(['invalid_patch', 'invalid_patch'])
  })

  it.each([
    ['a column that is added', withField(EDITED)],
    ['the name of a column', withLabel(EDITED)],
    ['the arrangement of a table', withLayout(EDITED)],
    ['the arrangement of a card', withCard(EDITED)],
    ['another list', withItems([...PLAIN, { id: NEXT, label: both('Ara') }], OTHER, EDITED)],
  ])('beside the other changes of a table: %s', async (_name, after) => {
    const at = await firm(EDITED)
    const { outcome, rows } = await change(at, after)
    expect(outcome).toBe('activated')
    expect((await takeBack(at, rows)).outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(EDITED)
  })
})

/** Beside the options one thing more. */
const MORE: Readonly<Record<string, (d: Listed) => unknown>> = {
  'the options of another list': (d) =>
    withItems([...PLAIN, { id: NEXT, label: both('Ara') }], OTHER, d),
  'a list more': (d) => ({ ...d, option_lists: { ...d.option_lists, new_kinds: list(ITEMS) } }),
  'a list less': (d) => ({ ...d, option_lists: without(d.option_lists, ROWS) }),
  'the name of the list': (d) => ({
    ...d,
    option_lists: { ...d.option_lists, [LIST]: { ...d.option_lists[LIST], label: both('Başka') } },
  }),
  'the module of the list': (d) => ({
    ...d,
    option_lists: { ...d.option_lists, [LIST]: { ...d.option_lists[LIST], module: 'other' } },
  }),
  'that the list was written here': (d) => ({
    ...d,
    option_lists: { ...d.option_lists, [LIST]: { ...d.option_lists[LIST], custom: true } },
  }),
  'a column more': (d) => withField(d),
  'the name of a column': (d) => withLabel(d),
  'the arrangement of a table': (d) => withLayout(d),
  'the arrangement of a card': (d) => withCard(d),
  'the columns of a table': (d) => ({
    ...d,
    views: { ...d.views, [TABLE]: { ...d.views[TABLE], columns: ['number'] } },
  }),
  'a right of a role': (d) => ({ ...d, roles: { ...d.roles, inspector: plainRole() } }),
  'a rule': (d) => ({ ...d, rules: [] }),
  'who approves an import': (d) => ({ ...d, imports: {} }),
  'the languages of the project': (d) => ({ ...d, project: { languages: ['tr'] } }),
}

const made = (items: unknown) => (): unknown => withItems(items)
const first = (over: Part): (() => unknown) => made([{ ...ONE, ...over }, TWO, OFF])
const added = (over: Part, ...more: Items): (() => unknown) =>
  made([...ITEMS, { ...NEW, ...over }, ...more])
const hex = (i: number): string => i.toString(16).padStart(12, '0')
const many = (count: number): Items =>
  Array.from({ length: count }, (_v, i) => ({
    ...{ id: `option_${hex(i)}`, label: both(`Ad ${String(i)}`) },
  }))

/** The options alone, in a way none may have. */
const FORMS: Readonly<Record<string, () => unknown>> = {
  'an option less': made([ONE, TWO]),
  'an option less and one more': made([ONE, TWO, NEW]),
  'no option at all': made([]),
  'items that are null': made(null),
  'items that are an object': made({}),
  "two options in each other's place": made([TWO, ONE, OFF]),
  'one that is added first': made([NEW, ...ITEMS]),
  'one that is added in between': made([ONE, NEW, TWO, OFF]),
  'an option that is null': made([ONE, TWO, null]),
  'an option that is a text': made([ONE, TWO, OFF, ID]),

  'another id': first({ id: 'uno' }),
  'an id that is null': first({ id: null }),
  'another color': first({ color: 'blue' }),
  'a color that is gone': made([ONE, without(TWO, 'color'), OFF]),
  'another place': first({ order: 11 }),
  'a place that is gone': made([without(ONE, 'order'), TWO, OFF]),
  'something more in an option': first({ note: 'x' }),
  'another short name': first({ short: { tr: 'X', en: 'X' } }),
  'a short name that is gone, but not the name': made([without(ONE, 'short'), TWO, OFF]),
  'a short name where there was none': made([ONE, { ...TWO, short: both('2') }, OFF]),
  'another name, and the short one of before': first({ label: both('Tek') }),
  'a name that is gone': made([without(without(ONE, 'label'), 'short'), TWO, OFF]),
  'closed with null': first({ active: null }),
  'closed with a text': first({ active: 'false' }),
  'closed with a number': first({ active: 0 }),
  'nothing that can be chosen': made([{ ...ONE, active: false }, { ...TWO, active: false }, OFF]),

  'an id of its own choosing': added({ id: 'three' }),
  'an id as those of a new column': added({ id: 'option_3' }),
  'an id in capitals': added({ id: 'option_0123456789AB' }),
  'an id with a line break': added({ id: `${ID}\n` }),
  'an id that is a number': added({ id: 7 }),
  'no id': made([...ITEMS, without(NEW, 'id')]),
  'an id twice': added({}, { ...NEW, label: both('Dört'), order: 22 }),
  'an added one that is closed': added({ active: false }),
  'an added one that is said to be open': added({ active: true }),
  'an added one with a color': added({ color: 'red' }),
  'an added one with a short name': added({ short: both('Ü') }),
  'an added one in a place of before': added({ order: 20 }),
  'an added one further on': added({ order: 22 }),
  'an added one without a place': made([...ITEMS, without(NEW, 'order')]),
  'an added one with a text for a place': added({ order: '21' }),
  'two that are added in one place': added({}, { ...NEW, id: NEXT, label: both('Dört') }),
  'an added one without a name': made([...ITEMS, without(NEW, 'label')]),
}

/** Asked of an option that is there and of one that is added. */
const NAMES: Readonly<Record<string, unknown>> = {
  'a name that is null': null,
  'a name that is a text': 'Tek',
  'an empty name': {},
  'a name in one language of two': { tr: 'Tek' },
  'a name in a language more': { ...both('Tek'), de: 'Eins' },
  'a name without a letter': { tr: 'Tek', en: '' },
  'a number for a name': { tr: 'Tek', en: 7 },
  'a name of 61 letters': both('x'.repeat(61)),
}

describe('two definitions that differ by the options of one list and nothing else', () => {
  it('each of the four alone, with the ids of those that are added', async () => {
    expect(await editedIn(START, EDITED)).toEqual(found([ID]))
    for (const items of [
      [RENAMED, TWO, OFF],
      [ONE, { ...TWO, active: false }, OFF],
      [ONE, TWO, OPENED],
      // that it can be chosen may be written too
      [ONE, TWO, { ...OFF, active: true }],
    ])
      expect(await editedIn(START, withItems(items)), JSON.stringify(items)).toEqual(found())
    const two = [NEW, { ...NEW, id: NEXT, label: both('Dört'), order: 22 }]
    expect(await editedIn(START, withItems([...ITEMS, ...two]))).toEqual(found([ID, NEXT]))
  })

  it('a list that was written here, whose options have no place in it', async () => {
    const more = { id: ID, label: both('Ara') }
    expect(await editedIn(START, withItems([...PLAIN, more], OTHER))).toEqual(found([ID], OTHER))
    const placed = withItems([...PLAIN, { ...more, order: 1 }], OTHER)
    expect(await editedIn(START, placed)).toEqual([])
  })

  it('two names that change places, the longest name, and one the packages gave as it was', async () => {
    const swapped = [
      { ...without(ONE, 'short'), label: both('Two') },
      { ...TWO, label: both('One') },
      OFF,
    ]
    expect(await editedIn(START, withItems(swapped))).toEqual(found())
    const long = [{ ...RENAMED, label: both('𝛼'.repeat(60)) }, TWO, OFF]
    expect(await editedIn(START, withItems(long))).toEqual(found())
    // a name in a language more is no name somebody may write, and stays where it is
    const german = { ...TWO, label: { tr: 'İki', en: 'Two', de: 'Zwei' } }
    const before = withItems([ONE, german, OFF])
    expect(await editedIn(before, withItems([RENAMED, german, OFF]))).toEqual(found())
  })

  /** K61: the limit stops adding, and nothing else. */
  it('200 options in all, and one more than that only when none is added', async () => {
    const [most, full] = [many(200), many(199)]
    expect(await editedIn(withItems(full), withItems(most))).toEqual(found([`option_${hex(199)}`]))
    const over = many(201)
    expect(await editedIn(withItems(most), withItems(over))).toEqual([])
    const closed = [{ ...(over[0] as Part), active: false }, ...over.slice(1)]
    expect(await editedIn(withItems(over), withItems(closed))).toEqual(found())
  })

  /** K60. */
  it.each([
    ['a group with a part for each', GROUPED],
    ['a table with a row for each', ROWS],
  ])('of a list that has %s only the names', async (_name, id) => {
    expect(await editedIn(START, withItems([RENAMED, TWO, OFF], id))).toEqual(found([], id))
    for (const items of [
      [...ITEMS, NEW],
      [ONE, { ...TWO, active: false }, OFF],
      [ONE, TWO, OPENED],
      [RENAMED, { ...TWO, active: false }, OFF],
    ])
      expect(await editedIn(START, withItems(items, id)), JSON.stringify(items)).toEqual([])
  })

  it.each(Object.entries(MORE))('not with %s beside it', async (_name, more) => {
    expect(await editedIn(START, more(EDITED))).toEqual([])
    expect(await editedIn(START, more(withItems([RENAMED, TWO, OFF])))).toEqual([])
  })

  it.each(Object.entries(FORMS))('nor %s', async (_name, form) => {
    expect(await editedIn(START, form())).toEqual([])
  })

  it.each(Object.entries(NAMES))('nor %s', async (_name, label) => {
    const renamed = withItems([{ ...without(ONE, 'short'), label }, TWO, OFF])
    expect(await editedIn(START, renamed)).toEqual([])
    expect(await editedIn(START, added({ label })())).toEqual([])
  })

  it('nor nothing at all, nor what is no definition', async () => {
    expect(await editedIn(START, START)).toEqual([])
    const nothings = [{}, [], null, 'x', 7, { option_lists: [] }, { option_lists: null }]
    for (const nothing of nothings) {
      expect(await editedIn(START, nothing)).toEqual([])
      expect(await editedIn(nothing, EDITED)).toEqual([])
      expect(await editedIn(nothing, nothing)).toEqual([])
    }
    for (const one of [null, [], 'x', {}]) {
      const bare = { ...START, option_lists: { ...START.option_lists, [LIST]: one } }
      expect(await editedIn(bare, EDITED)).toEqual([])
      expect(await editedIn(EDITED, bare)).toEqual([])
    }
    const { rows } = await owner.query('select * from app_table_options_edited(null, null)')
    expect(rows).toEqual([])
  })

  it('nor with a name when the project says no languages', async () => {
    for (const project of [{}, { languages: null }, { languages: 'tr' }])
      expect(await editedIn({ ...START, project }, { ...EDITED, project })).toEqual([])
  })

  it.each([
    'the options of another list',
    'the name of the list',
    'a right of a role',
    'a column more',
    'a list less',
  ])('and the activation asks it: %s', async (name) => {
    const at = await firm()
    expect((await change(at, MORE[name]?.(EDITED))).outcome).toBe('invalid_patch')
    expect(await documentOf(at)).toEqual(START)
  })

  it.each(['an option less', 'another id', 'nothing that can be chosen', 'an id twice'])(
    'and of the form: %s',
    async (name) => {
      const at = await firm()
      expect((await change(at, FORMS[name]?.())).outcome).toBe('invalid_patch')
      expect(await documentOf(at)).toEqual(START)
    },
  )
})

describe('what is taken back is the last change, and all of it', () => {
  it('nothing but the definition of before comes out', async () => {
    const at = await firm()
    const { rows } = await change(at, EDITED)
    // each differs from the current one by the options alone, or by one of them and something more
    const others = [
      withItems([ONE, { ...TWO, active: false }, OPENED, NEW]),
      withItems([...ITEMS, NEW]),
      withLabel(START),
    ]
    for (const document of others)
      expect((await takeBack(at, rows, { document })).outcome, JSON.stringify(document)).toBe(
        'invalid_patch',
      )
    expect(await documentOf(at)).toEqual(EDITED)
    expect((await takeBack(at, rows)).outcome).toBe('activated')
  })

  it.each([
    ['the name of a column', withLabel(EDITED)],
    ['the options once more', withItems([RENAMED, TWO, OPENED, NEW])],
  ])('not one that is followed by another: %s', async (_name, next) => {
    const at = await firm()
    const { rows } = await change(at, EDITED)
    expect((await change(at, next)).outcome).toBe('activated')
    expect((await takeBack(at, rows)).outcome).toBe('invalid_patch')
    expect(await documentOf(at)).toEqual(next)
  })
})

/** K67. */
describe('an option somebody wrote into a record', () => {
  interface Written {
    readonly at: Firm
    readonly rows: ChangeRows
    readonly tenant: Tenant
  }
  /** `before`: what was there; `item`: which part of a group. */
  type Wrote = readonly [path: string, value: unknown, before?: unknown, item?: string]
  async function withChange(document: Document = EDITED): Promise<Written> {
    const at = await firm()
    const { outcome, rows } = await change(at, document)
    expect(outcome).toBe('activated')
    const tenant = {
      ...{ accountId: at.accountId, projectId: at.projectId, userId: at.boss.id },
      definitionVersionId: rows.versionId,
    } as unknown as Tenant
    return { at, rows, tenant }
  }
  /** A record, and what its history says was written: the record itself says nothing of it. */
  async function writes(
    { tenant }: Written,
    values: readonly Wrote[],
    { type = TYPE, ago = 0 }: { readonly type?: string; readonly ago?: number } = {},
  ): Promise<string> {
    const record = randomUUID()
    const { rows } = await owner.query<{ at: Date }>(
      'select now() - make_interval(secs => $1) as at',
      [ago],
    )
    await insertRow(owner, 'record', {
      ...(await buildRow(owner, 'record', tenant)),
      ...{ id: record, type, updated_at: rows[0]?.at },
    })
    const operation = await buildRow(owner, 'operation', tenant)
    await insertRow(owner, 'operation', operation)
    const json = (value: unknown): string | null => (value === null ? null : JSON.stringify(value))
    for (const [path, value, before = null, item = null] of values)
      await owner.query(
        `insert into record_change (account_id, project_id, operation_id, record_id, record_type, path,
                                    new_value, old_value, item, created_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          ...[tenant.accountId, tenant.projectId, operation['id'], record, type, path],
          ...[json(value), json(before), item, tenant.userId],
        ],
      )
    return record
  }

  it.each([
    ['in a field that takes one', [['area', ID]], TYPE],
    ['in one that takes several', [['area', ['one', ID]]], TYPE],
    ['in one part of a group', [['places.kind', ID, null, 'side_1']], TYPE],
    ['in a record of another type', [['number', ID]], 'other_record'],
    [
      'and taken out of it again',
      [
        ['area', ID],
        ['area', null, ID],
      ],
      TYPE,
    ],
  ] as readonly [string, readonly Wrote[], string][])('stays: %s', async (_name, values, type) => {
    const s = await withChange()
    await writes(s, values, { type })
    expect((await takeBack(s.at, s.rows)).outcome).toBe('option_in_use')
    expect(await documentOf(s.at)).toEqual(EDITED)
  })

  it('stays when the record lies in the bin, and when the clock was set back a little', async () => {
    const s = await withChange()
    const record = await writes(s, [['area', ID]], { ago: 30 })
    await owner.query('update record set deleted_at = now(), deleted_by = $2 where id = $1', [
      record,
      s.at.boss.id,
    ])
    expect((await takeBack(s.at, s.rows)).outcome).toBe('option_in_use')
  })

  it('stays when one of two that were added was written', async () => {
    const two = { ...NEW, id: NEXT, label: both('Dört'), order: 22 }
    const s = await withChange(withItems([...ITEMS, NEW, two]))
    await writes(s, [['area', NEXT]])
    expect((await takeBack(s.at, s.rows)).outcome).toBe('option_in_use')
  })

  it('goes when others were written, and a text or a name that only holds its id', async () => {
    const s = await withChange()
    await writes(s, [
      ['area', 'one'],
      ['note', `see ${ID}`],
      ['note', [`${ID}x`]],
      ['number', { id: 'x', at: ID }],
    ])
    expect((await takeBack(s.at, s.rows)).outcome).toBe('activated')
    expect(await documentOf(s.at)).toEqual(START)
  })

  it('names, closing and opening go back whatever was written', async () => {
    const s = await withChange(withItems([RENAMED, { ...TWO, active: false }, OPENED]))
    await writes(s, [['area', ['one', 'two', 'off']]])
    expect((await takeBack(s.at, s.rows)).outcome).toBe('activated')
  })

  it('the question itself: as the application only of its own project', async () => {
    const s = await withChange()
    await writes(s, [['area', ID]])
    const other = await firm()
    const ask = async (
      at: Firm,
      options: readonly string[],
      since = '2026-06-01T00:00:00Z',
    ): Promise<unknown> => {
      await beginScope(app, at)
      const { rows } = await app.query<{ is: boolean }>(
        'select app_option_is_written($1, $2, $3) as is',
        [s.at.projectId, options, since],
      )
      await app.query('rollback')
      return rows[0]?.is
    }
    expect(await ask(s.at, [NEXT, ID])).toBe(true)
    expect(await ask(other, [ID])).toBe(false)
    expect(await ask(s.at, [NEXT])).toBe(false)
    expect(await ask(s.at, [])).toBe(false)
    expect(await ask(s.at, [ID], '2100-01-01T00:00:00Z')).toBe(false)
  })
})

describe('the routines in the catalog', () => {
  it('the application asks whether an option was written, and runs nothing else of this step', async () => {
    const { rows } = await owner.query(
      `select proname as name, pg_get_function_identity_arguments(oid) as args, prosecdef as definer,
              proconfig as config, provolatile as volatility,
              has_function_privilege($2, oid, 'EXECUTE') as app,
              has_function_privilege('public', oid, 'EXECUTE') as pub
         from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1::text[])
        order by proname`,
      [
        [
          ...Object.keys({ ...OPTION_FUNCTIONS, ...OPTION_HELPERS }),
          'app_definition_activate_table',
        ],
        db.settings.app.user,
      ],
    )
    const all = { config: ['search_path=""'], pub: false }
    expect(rows).toEqual([
      {
        ...{ ...all, name: 'app_definition_activate_table', definer: true, volatility: 'v' },
        ...{ args: 'p_token_hash bytea, p_project_id uuid, p_patch_id uuid', app: true },
      },
      ...Object.entries(OPTION_FUNCTIONS).map(([name, args]) => ({
        ...{ ...all, name, args, definer: false, volatility: 's', app: true },
      })),
      ...Object.entries(OPTION_HELPERS).map(([name, args]) => ({
        ...{ ...all, name, args, definer: false, volatility: 'i', app: false },
      })),
    ])
    for (const [name, args] of Object.entries(OPTION_FUNCTIONS))
      expect(APP_OBJECT_ALLOWLIST[`${name}(${args})`], name).toBeTruthy()
  })

  it('QK010 names the argument', async () => {
    const [project, since] = [randomUUID(), new Date().toISOString()]
    for (const [values, argument] of [
      [[null, [ID], since], 'p_project_id'],
      [[project, null, since], 'p_options'],
      [[project, [ID], null], 'p_since'],
    ] as const) {
      const asked = app.query('select app_option_is_written($1, $2, $3)', [...values])
      await expect(asked).rejects.toMatchObject({
        ...{ code: 'QK010', message: `app: invalid argument ${argument}` },
      })
    }
  })
})
