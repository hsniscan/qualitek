// What 0031_table_columns.sql promises even if the server is wrong (decision 0031 §7): who may put a
// column in force, that a change of a table and one of the roles do not pass for each other, that two
// definitions differ by one field and nothing else, and that a column somebody wrote into stays. The
// functions are called with rows a faulty server would write. Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  READ_COMMITTED_REQUIRED,
  newProject,
  newUserWithSession,
  setProjectMemberActive,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { INVALID_ARGUMENT, codeOf, key32 } from './helpers/auth.ts'
import { APP_OBJECT_ALLOWLIST } from './helpers/exposure.ts'
import { beginScope, install } from './helpers/install.ts'
import { addSecondOwner, newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, memberOf, newParty, plainRole } from './helpers/people.ts'
import {
  activate,
  currentDefinition,
  refusedChange,
  writeChange,
  writeUndo,
} from './helpers/role-change.ts'
import type { ChangeForm, ChangeRows, Roles } from './helpers/role-change.ts'
import { buildRow, insertRow } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'
import {
  FIELD,
  TABLE,
  TABLE_CHANGE_FUNCTIONS,
  TABLE_CHANGE_HELPERS,
  TYPE,
  activateTable,
  currentDocument,
  tableFlow,
  withField,
  withTable,
  writeColumn,
} from './helpers/table-change.ts'
import type { Document } from './helpers/table-change.ts'
import { createScratchDatabase, inSession, teardown, withClient } from '../src/testing/scratch.ts'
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

const inside = (over: object = {}): object => plainRole({ party_kind: 'main_contractor', ...over })

/** Those of ROLES are for a party of any kind: whoever has one may be of another company. */
const START: Roles = {
  ...ROLES,
  inspector: inside(),
  inside_names: inside({ visible_fields: { [TYPE]: ['number'] } }),
  inside_shown_nothing: inside({ visible_fields: { [TYPE]: [] } }),
  own_only: inside({ party_scope: 'own' }),
  laboratory: plainRole({ party_kind: 'third_party', visible_fields: { [TYPE]: ['number'] } }),
  hides_some: plainRole({ hidden_fields: { [TYPE]: ['area'], other_record: ['number'] } }),
  hides_elsewhere: plainRole({ hidden_fields: { other_record: ['number'] } }),
  hides_nothing: plainRole({ hidden_fields: {} }),
  spender: plainRole({ ai_spend: true }),
}

async function firm(roles: Roles = START): Promise<Firm> {
  const at = await newFirm(app)
  await install(app, at.boss, at, withTable(roles))
  return at
}

const add = (at: Firm, by: User = at.boss): Promise<{ outcome: string; rows: ChangeRows }> =>
  tableFlow(app, by, at, (c) => writeColumn(c, by, at))
const takeBack = (at: Firm, rows: ChangeRows): Promise<{ outcome: string; rows: ChangeRows }> =>
  tableFlow(app, at.boss, at, (c) => writeUndo(c, at.boss, at, rows, { aboutTable: true }))

const NEXT = 'field_ba9876543210'
/** A second column, on top of the first. */
const addNext = (at: Firm): Promise<{ outcome: string; rows: ChangeRows }> =>
  tableFlow(app, at.boss, at, async (c) => {
    const document = withField(await currentDocument(c, at.projectId), undefined, NEXT)
    return writeColumn(c, at.boss, at, { document })
  })
const undoOf = (at: Firm, rows: ChangeRows, form: ChangeForm = {}): Promise<ChangeRows> =>
  writeUndo(app, at.boss, at, rows, { aboutTable: true, ...form })

describe('a column goes in force and is taken back', () => {
  it('by the application role alone; what is there afterwards is what was there before', async () => {
    const at = await firm()
    const before = await currentDocument(owner, at.projectId)
    const { outcome, rows } = await add(at)
    expect(outcome).toBe('activated')
    expect(await currentDefinition(owner, at.projectId)).toBe(rows.versionId)
    const now = await currentDocument(owner, at.projectId)
    expect(now.record_types[TYPE]?.fields).toHaveProperty(FIELD)

    const undone = await takeBack(at, rows)
    expect(undone.outcome).toBe('activated')
    expect(await currentDefinition(owner, at.projectId)).toBe(undone.rows.versionId)
    expect(await currentDocument(owner, at.projectId)).toEqual(before)
  })

  it('a manager too, although it hides the column from a role with power over the project', async () => {
    const at = await firm()
    const manager = await memberOf(app, owner, at, { roles: ['boss'] })
    expect((await add(at, manager)).outcome).toBe('activated')
    const { roles } = await currentDocument(owner, at.projectId)
    expect(roles['spender']).toMatchObject({ hidden_fields: { [TYPE]: [FIELD] } })
    // the way of the roles does not let them do that
    const other = { ...roles, spender: plainRole({ ai_spend: true }) }
    const refused = await inSession(app, at, async () => {
      const { patchId } = await writeChange(app, manager, at, other)
      return activate(app, manager.token, at.projectId, patchId)
    })
    expect(refused).toEqual(refusedChange('forbidden'))
  })
})

describe('who may', () => {
  it('nobody but the owner and an active member with an administrator role', async () => {
    const at = await firm()
    const partyId = await newParty(app, at, 'client')
    const elsewhere = await firm()
    const people: readonly (readonly [User, string])[] = [
      [await memberOf(app, owner, at, { roles: ['lead'] }), 'forbidden'],
      [await memberOf(app, owner, at, { roles: ['viewer'], partyId }), 'forbidden'],
      [elsewhere.boss, 'not_found'],
      [await newUserWithSession(app), 'not_found'],
      [{ ...at.boss, token: key32() }, 'not_authenticated'],
    ]
    const left = await memberOf(app, owner, at, { roles: ['boss'] })
    await setProjectMemberActive(owner, at.projectId, left.id, false)
    const before = await currentDefinition(owner, at.projectId)
    await inSession(app, at, async () => {
      for (const [person, outcome] of [...people, [left, 'not_found'] as const]) {
        const { patchId } = await writeColumn(app, at.boss, at, { decidedBy: person })
        expect(await activateTable(app, person.token, at.projectId, patchId)).toBe(outcome)
      }
      // the patch of one of them is not that of the owner either
      const { patchId } = await writeColumn(app, at.boss, at, { decidedBy: left })
      expect(await activateTable(app, at.boss.token, at.projectId, patchId)).toBe('invalid_patch')
    })
    expect(await currentDefinition(owner, at.projectId)).toBe(before)
  })
})

describe('a change of a table and one of the roles', () => {
  it('neither goes the way of the other, nor is taken back that way', async () => {
    const at = await firm()
    const roles = { ...START, viewer: plainRole({ label: { tr: 'Yeni ad', en: 'New name' } }) }
    const none = refusedChange('invalid_patch')
    const asked = await inSession(app, at, async () => {
      const { token } = at.boss
      const column = await writeColumn(app, at.boss, at)
      const asRoles = await activate(app, token, at.projectId, column.patchId)
      const renamed = await writeChange(app, at.boss, at, {}, { document: withTable(roles) })
      const asTable = await activateTable(app, token, at.projectId, renamed.patchId)
      // a column that does not say it is one
      const silent = await writeColumn(app, at.boss, at, { aboutTable: false })
      const unsaid = await activateTable(app, token, at.projectId, silent.patchId)
      return [asRoles, asTable, unsaid]
    })
    expect(asked).toEqual([none, 'invalid_patch', 'invalid_patch'])

    // taking back: whatever the undoing says it is about, what it undoes says it too
    const { rows } = await add(at)
    for (const aboutTable of [true, false]) {
      const back = await inSession(app, at, async () => {
        const undo = await writeUndo(app, at.boss, at, rows, { aboutTable })
        return activate(app, at.boss.token, at.projectId, undo.patchId)
      })
      expect(back, String(aboutTable)).toEqual(none)
    }
    expect((await takeBack(at, rows)).outcome).toBe('activated')

    await inSession(app, at, async () => {
      const { token } = at.boss
      const renamed = await writeChange(app, at.boss, at, {}, { document: withTable(roles) })
      expect((await activate(app, token, at.projectId, renamed.patchId)).outcome).toBe('activated')
      for (const aboutTable of [true, false]) {
        await app.query('savepoint before')
        const undo = await writeUndo(app, at.boss, at, renamed, { aboutTable })
        expect(await activateTable(app, token, at.projectId, undo.patchId)).toBe('invalid_patch')
        await app.query('rollback to savepoint before')
      }
      const undo = await writeUndo(app, at.boss, at, renamed)
      expect((await activate(app, token, at.projectId, undo.patchId)).outcome).toBe('activated')
    })
  })

  /** The table patch says the truth and its undoing not: only what the undoing itself says is left to ask. */
  it('the undoing of a change of roles that calls itself one of a table changes no role', async () => {
    const at = await firm()
    const answer = await inSession(app, at, async () => {
      const document = withField(withTable(START))
      const asRoles = await writeChange(app, at.boss, at, {}, { document })
      const { token } = at.boss
      expect((await activate(app, token, at.projectId, asRoles.patchId)).outcome).toBe('activated')
      const undo = await writeUndo(app, at.boss, at, asRoles, { aboutTable: true })
      return activateTable(app, token, at.projectId, undo.patchId)
    })
    expect(answer).toBe('invalid_patch')
  })
})

describe('the conditions of the patch', () => {
  const tried = (at: Firm, write: () => Promise<ChangeRows>): Promise<string> =>
    inSession(app, at, async () =>
      activateTable(app, at.boss.token, at.projectId, (await write()).patchId),
    )

  it('each broken alone', async () => {
    const at = await firm()
    const co = await addSecondOwner(app, owner, at.accountId)
    const first = await currentDefinition(owner, at.projectId)
    const cases: readonly (readonly [string, object])[] = [
      ['another person decided it', { decidedBy: co }],
      ['decided at another time', { decidedAt: '2026-01-01T00:00:00Z' }],
      ['only proposed', { status: 'proposed' }],
      ['refused', { status: 'rejected' }],
      ['its version is on top of none', { parent: null }],
      ['its version is one of an undoing', { source: 'revert' }],
      ['its version came from elsewhere', { source: 'ai' }],
    ]
    for (const [name, form] of cases)
      expect(await tried(at, () => writeColumn(app, at.boss, at, form)), name).toBe('invalid_patch')
    expect(await tried(at, () => writeColumn(app, at.boss, at))).toBe('activated')

    const { rows } = await add(at)
    if (first === null) throw new Error('not installed')
    const document = withField(withTable(START), undefined, 'field_ba9876543210')
    const onOld = { base: first, parent: first, document }
    expect(await tried(at, () => writeColumn(app, at.boss, at, onOld))).toBe('invalid_patch')
    const undo = (form: object) => () =>
      writeUndo(app, at.boss, at, rows, { aboutTable: true, ...form })
    expect(await tried(at, undo({ source: 'screen' }))).toBe('invalid_patch')
    // a column that was added by somebody else's way of saying "undone"
    const more = withField(
      await currentDocument(owner, at.projectId),
      undefined,
      'field_ba9876543210',
    )
    expect(await tried(at, undo({ document: more }))).toBe('invalid_patch')
    expect(await tried(at, undo({}))).toBe('activated')
  })

  it('an archived project, a patch of another project, one that is not there', async () => {
    const at = await firm()
    const elsewhere = { ...at, projectId: await newProject(app, at.boss, at.accountId) }
    await install(app, at.boss, elsewhere, withTable(START))
    await inSession(app, elsewhere, async () => {
      const { patchId } = await writeColumn(app, at.boss, elsewhere)
      const { token } = at.boss
      expect(await activateTable(app, token, at.projectId, patchId)).toBe('invalid_patch')
      expect(await activateTable(app, token, at.projectId, randomUUID())).toBe('invalid_patch')
      expect(await activateTable(app, token, elsewhere.projectId, patchId)).toBe('activated')
      // in force already
      expect(await activateTable(app, token, elsewhere.projectId, patchId)).toBe('invalid_patch')
    })
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await tried(at, () => writeColumn(app, at.boss, at))).toBe('invalid_patch')
  })

  it('a column is not taken back in the name of the one before it', async () => {
    const at = await firm()
    const { rows: first } = await add(at)
    const { rows: second } = await addNext(at)
    // only the change it says it takes back is a wrong one
    expect(await tried(at, () => undoOf(at, second, { reverts: first.patchId }))).toBe(
      'invalid_patch',
    )
    expect(await tried(at, () => undoOf(at, second))).toBe('activated')
  })

  it('only the last change is taken back, and once', async () => {
    const at = await firm()
    const { rows } = await add(at)
    const roles = { ...(await currentDocument(owner, at.projectId)).roles, fresh: inside() }
    await beginScope(app, at)
    const document = { ...(await currentDocument(app, at.projectId)), roles }
    const later = await writeChange(app, at.boss, at, {}, { document })
    expect((await activate(app, at.boss.token, at.projectId, later.patchId)).outcome).toBe(
      'activated',
    )
    await app.query('commit')
    expect((await takeBack(at, rows)).outcome).toBe('invalid_patch')
  })
})

type Break = (d: Document) => unknown
const role =
  (id: string, over: (role: Record<string, unknown>) => object): Break =>
  (d) => {
    const now = d.roles[id] as Record<string, unknown>
    return { ...d, roles: { ...d.roles, [id]: { ...now, ...over(now) } } }
  }
const lists = (d: Record<string, unknown>, name: string): Record<string, readonly string[]> =>
  (d[name] ?? {}) as Record<string, readonly string[]>
const type =
  (id: string, over: (type: Document['record_types'][string]) => object): Break =>
  (d) => {
    const now = d.record_types[id]
    if (now === undefined) throw new Error(id)
    return { ...d, record_types: { ...d.record_types, [id]: { ...now, ...over(now) } } }
  }
const view =
  (id: string, over: (view: Readonly<Record<string, unknown>>) => object): Break =>
  (d) => ({ ...d, views: { ...d.views, [id]: { ...d.views[id], ...over(d.views[id] ?? {}) } } })
/** The new field with something more, or another value. */
const field = (over: object): Break =>
  type(TYPE, ({ fields }) => ({
    fields: { ...fields, [FIELD]: { ...(fields[FIELD] as object), ...over } },
  }))
const without = (o: Readonly<Record<string, unknown>>, key: string): object =>
  Object.fromEntries(Object.entries(o).filter(([name]) => name !== key))
const columnsOf = (v: Readonly<Record<string, unknown>>): readonly unknown[] =>
  (v['columns'] ?? []) as readonly unknown[]

/** Every type of the schema but those somebody may add; a choice says of which options (table-column-kinds.test.ts). */
const NOT_OFFERED = [
  ...['long_text', 'datetime', 'choice', 'link', 'file', 'photo', 'sequence'],
  ...['computed', 'rollup', 'drawing', 'location', 'table', 'range', 'select', 'TEXT', ''],
]
const LABEL = { tr: 'Boya', en: 'Paint' }
const number = (over: object): Break => field({ type: 'number', ...over })
/** A key that may be there, with a value the server would not write. */
const VALUES: Readonly<Record<string, Break>> = {
  'no name': (d) =>
    type(TYPE, ({ fields }) => ({
      fields: { ...fields, [FIELD]: without(fields[FIELD] as Record<string, unknown>, 'label') },
    }))(d),
  'a name that is null': field({ label: null }),
  'a name that is no list of languages': field({ label: 'Paint' }),
  'names in a row': field({ label: ['tr', 'en'] }),
  'a name in no language': field({ label: {} }),
  'a name in one language of two': field({ label: { tr: 'Boya' } }),
  'a name in a language the project does not have': field({ label: { ...LABEL, de: 'Farbe' } }),
  'an empty name': field({ label: { ...LABEL, en: '' } }),
  'a name of 61 letters': field({ label: { ...LABEL, en: 'x'.repeat(61) } }),
  'a name that is a number': field({ label: { ...LABEL, en: 7 } }),
  'a name with something inside': field({ label: { ...LABEL, en: { deep: ['x'] } } }),
  'a unit that is not offered': number({ unit: 'furlong' }),
  'a unit in capitals': number({ unit: 'MM' }),
  'a unit with something inside': number({ unit: { mm: 1 } }),
  'a unit that is null': number({ unit: null }),
  'four decimals': number({ decimals: 4 }),
  'less than no decimals': number({ decimals: -1 }),
  'half a decimal': number({ decimals: 1.5 }),
  'decimals in words': number({ decimals: '1' }),
  'decimals that are null': number({ decimals: null }),
  'a date that says it did not happen': field({ type: 'date', happened: false }),
  'a date that says so in words': field({ type: 'date', happened: 'true' }),
}

/** Beside the column that is added, one thing more or one thing else. */
const REFUSED: Readonly<Record<string, Break>> = {
  'a right of a role': role('inspector', () => ({ records: { [TYPE]: ['delete'] } })),
  'who a role is for': role('hides_some', () => ({ party_kind: 'main_contractor' })),
  'the scope of a role': role('own_only', () => ({ party_scope: 'all' })),
  'a role more': (d) => ({ ...d, roles: { ...d.roles, fresh: inside() } }),
  'a role less': (d) => ({ ...d, roles: without(d.roles, 'inspector') }),
  'no roles': (d) => without(d as unknown as Record<string, unknown>, 'roles'),
  'another field opened in the same list': role('hides_some', (r) => ({
    hidden_fields: { ...lists(r, 'hidden_fields'), [TYPE]: [FIELD] },
  })),
  'the list of another type gone': role('hides_some', (r) => ({
    hidden_fields: { [TYPE]: lists(r, 'hidden_fields')[TYPE] },
  })),
  'an empty list of another type': role('inspector', () => ({
    hidden_fields: { other_record: [] },
  })),
  'one more field shown': role('laboratory', () => ({
    visible_fields: { [TYPE]: ['number', 'area'] },
  })),
  'every field shown, where a list showed some': role('laboratory', () => ({
    visible_fields: {},
    hidden_fields: { [TYPE]: [FIELD] },
  })),
  // An empty list shows nothing and none shows everything: these two are not the same.
  'every field shown, where a list showed none': role('inside_shown_nothing', () => ({
    visible_fields: {},
  })),
  'a list where there was none': role('inspector', () => ({
    visible_fields: { [TYPE]: [FIELD] },
  })),
  'the field in a list of another type': role('hides_some', (r) => ({
    hidden_fields: { ...lists(r, 'hidden_fields'), other_record: ['number', FIELD] },
  })),
  'the field made read only': role('inspector', () => ({ readonly_fields: { [TYPE]: [FIELD] } })),
  'an outside role that sees it': role('viewer', () => ({ hidden_fields: undefined })),
  'an outside role whose list names it': role('laboratory', () => ({
    visible_fields: { [TYPE]: ['number', FIELD] },
  })),
  // Hidden all the same today; whoever takes the list away would open it.
  'an outside role that is kept from it only by what its list names': role('laboratory', () => ({
    hidden_fields: undefined,
  })),
  'a role of a part of the records that sees it': role('own_only', () => ({
    hidden_fields: undefined,
  })),

  // What a role does not say is no reason to take it for one of the house.
  'a role that does not say of which records it is': role('no_scope', () => ({
    hidden_fields: undefined,
  })),
  'a role that does not say who it is for': role('no_kind', () => ({ hidden_fields: undefined })),

  'who approves an import': (d) => ({
    ...d,
    imports: { sample_import: { ...d.imports['sample_import'], approve_roles: ['viewer'] } },
  }),
  'the languages of the project': (d) => ({ ...d, project: { languages: ['tr'] } }),
  'a part that was not there': (d) => ({ ...d, metrics: {} }),
  'the module of a type': type(TYPE, () => ({ module: 'other' })),
  'the places of a group': type(TYPE, () => ({
    field_groups: { places: { repeat_over: 'other_places' } },
  })),
  'a second field': type(TYPE, ({ fields }) => ({
    fields: { ...fields, field_ba9876543210: fields[FIELD] },
  })),
  'the same field in another type': type('other_record', ({ fields }) => ({
    fields: { ...fields, [FIELD]: { type: 'text', label: {}, custom: true } },
  })),
  'a field less': type(TYPE, ({ fields }) => ({ fields: without(fields, 'note') })),
  'a field changed': type(TYPE, ({ fields }) => ({
    fields: { ...fields, note: { type: 'text', editable_by: ['viewer'] } },
  })),
  'a type more': (d) => ({ ...d, record_types: { ...d.record_types, fresh: { fields: {} } } }),

  'a field that says who writes it': field({ editable_by: ['viewer'] }),
  'a field with a formula': field({ computed: { expression: '1' } }),
  'a field with a value of its own': field({ default: 'x' }),
  'a field that must be filled': field({ required: true }),
  'a field with a pattern': field({ pattern: '(a+)+$' }),
  'a text with a unit': field({ unit: 'mm' }),
  'a text that says it happened': field({ happened: true }),
  'a field that does not say it was added': (d) =>
    type(TYPE, ({ fields }) => ({
      fields: { ...fields, [FIELD]: without(fields[FIELD] as Record<string, unknown>, 'custom') },
    }))(d),
  'a field that says it was not added': field({ custom: false }),
  ...Object.fromEntries(
    NOT_OFFERED.map((name): [string, Break] => [
      `a field of the type ${name}`,
      field({ type: name }),
    ]),
  ),
  'a field without a type': (d) =>
    type(TYPE, ({ fields }) => ({
      fields: { ...fields, [FIELD]: without(fields[FIELD] as Record<string, unknown>, 'type') },
    }))(d),

  'another column gone': view(TABLE, (v) => ({
    columns: columnsOf(v).filter((one) => one !== 'area'),
  })),
  'another order': view(TABLE, (v) => ({ columns: columnsOf(v).toReversed() })),
  'the column twice': view(TABLE, (v) => ({ columns: [...columnsOf(v), FIELD] })),
  'the filter twice': view(TABLE, () => ({ filters: ['area', FIELD, FIELD] })),
  'another filter gone': view(TABLE, () => ({ filters: [FIELD] })),
  'another way of editing': view(TABLE, () => ({ edit: 'none' })),
  'no column': view(TABLE, (v) => ({ columns: columnsOf(v).filter((one) => one !== FIELD) })),
  'a column of a second table': view('second_table', () => ({ columns: ['number', FIELD] })),
  'a filter of a second table': view('second_table', () => ({ filters: [FIELD] })),
  'a column of a table of another type': (d) =>
    view('other_table', () => ({ columns: ['number', FIELD] }))(
      view(TABLE, (v) => ({ columns: columnsOf(v).filter((one) => one !== FIELD) }))(d) as Document,
    ),
  'a column of what is no table': (d) =>
    view('sample_form', () => ({ columns: ['number', FIELD] }))(
      view(TABLE, () => ({
        columns: columnsOf(withTable({}).views[TABLE] ?? {}),
        filters: ['area'],
      }))(d) as Document,
    ),
  'a table more': (d) => ({ ...d, views: { ...d.views, fresh: {} } }),
}

describe('two definitions that differ by one field and nothing else', () => {
  const addedTo = async (before: unknown, after: unknown): Promise<unknown> => {
    const { rows } = await owner.query('select * from app_table_added_field($1, $2)', [
      JSON.stringify(before),
      JSON.stringify(after),
    ])
    return rows
  }
  const before = withTable({
    ...START,
    no_scope: inside({ party_scope: undefined }),
    no_kind: inside({ party_kind: undefined }),
  })
  const FOUND = [{ type: TYPE, field: FIELD }]

  it.each<[string, Document, Document]>([
    ['a text', before, withField(before)],
    [
      'a number with what a number has',
      before,
      withField(before, { type: 'number', label: LABEL, custom: true, unit: 'mm', decimals: 1 }),
    ],
    [
      'the day of something done',
      before,
      withField(before, { type: 'date', label: LABEL, custom: true, happened: true }),
    ],
    ['yes or no', before, withField(before, { type: 'boolean', label: LABEL, custom: true })],
  ])('%s', async (_name, from, to) => {
    expect(await addedTo(from, to)).toEqual(FOUND)
  })

  it('the first filter of a table, the first list of a role', async () => {
    const bare = withTable(ROLES)
    const table = without(bare.views[TABLE] ?? {}, 'filters') as Document['views'][string]
    const start = { ...bare, views: { ...bare.views, [TABLE]: table } }
    expect(await addedTo(start, withField(start))).toEqual(FOUND)
  })

  it('with every unit and every number of decimals that is offered, and the longest name', async () => {
    const number = { type: 'number', label: LABEL, custom: true }
    for (const unit of ['mm', 'in', 'm', 'kg', '°C', 'bar', '%'])
      expect(await addedTo(before, withField(before, { ...number, unit })), unit).toEqual(FOUND)
    for (const decimals of [0, 1, 2, 3])
      expect(await addedTo(before, withField(before, { ...number, decimals }))).toEqual(FOUND)
    // a letter beyond the first plane is one, as the server counts it
    const label = { tr: '𝛼'.repeat(60), en: 'x' }
    expect(await addedTo(before, withField(before, { ...number, label }))).toEqual(FOUND)
  })

  it.each(Object.entries({ ...REFUSED, ...VALUES }))('not %s', async (_name, change) => {
    const after = change(withField(before))
    expect(await addedTo(before, after)).toEqual([])
  })

  it('nor no field at all, nor one less, nor one with an id of its own choosing', async () => {
    expect(await addedTo(before, before)).toEqual([])
    expect(await addedTo(withField(before), before)).toEqual([])
    for (const id of ['paint', 'field_0123', 'field_0123456789AB', 'xfield_0123456789ab'])
      expect(await addedTo(before, withField(before, undefined, id)), id).toEqual([])
    expect(await addedTo(before, {})).toEqual([])
    expect(await addedTo({}, before)).toEqual([])
  })

  it('and the activation asks it, both ways', async () => {
    const at = await firm()
    const { token } = at.boss
    const change = REFUSED['a right of a role'] as Break
    await inSession(app, at, async () => {
      const document = change(withField(await currentDocument(app, at.projectId)))
      const { patchId } = await writeColumn(app, at.boss, at, { document })
      expect(await activateTable(app, token, at.projectId, patchId)).toBe('invalid_patch')
      expect(await currentDocument(app, at.projectId)).toEqual(withTable(START))
    })
    const { rows } = await add(at)
    await inSession(app, at, async () => {
      const document = change(withTable(START))
      const undo = await writeUndo(app, at.boss, at, rows, { aboutTable: true, document })
      expect(await activateTable(app, token, at.projectId, undo.patchId)).toBe('invalid_patch')
    })
  })
})

describe('a column somebody wrote into', () => {
  interface Written {
    readonly at: Firm
    readonly rows: ChangeRows
    /** Opened long before the column was added. */
    readonly record: string
    readonly tenant: Tenant
  }

  async function withRecord(): Promise<Written> {
    const at = await firm()
    const definitionVersionId = await currentDefinition(owner, at.projectId)
    const tenant = {
      ...{ accountId: at.accountId, projectId: at.projectId, userId: at.boss.id },
      definitionVersionId,
    } as unknown as Tenant
    const record = randomUUID()
    const past = '2026-01-01T00:00:00Z'
    await insertRow(owner, 'record', {
      ...(await buildRow(owner, 'record', tenant)),
      ...{ id: record, type: TYPE, created_at: past, updated_at: past },
    })
    return { at, rows: (await add(at)).rows, record, tenant }
  }

  /** As the writer of the engine does: the history, and the record with the time of the transaction. */
  async function writes(
    client: pg.ClientBase,
    { tenant, record }: Written,
    path: string,
    [from, to]: readonly [unknown, unknown] = [null, 'x'],
    /** How many seconds the clock was back. */
    late = 0,
  ): Promise<void> {
    const operation = await buildRow(client, 'operation', tenant)
    await insertRow(client, 'operation', operation)
    await client.query(
      `insert into record_change (id, account_id, project_id, operation_id, record_id, record_type,
                                  path, old_value, new_value, created_by, changed_at)
       values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, now() - make_interval(secs => $10))`,
      [
        ...[tenant.accountId, tenant.projectId, operation['id'], record, TYPE, path],
        ...[from, to].map((value) => (value === null ? null : JSON.stringify(value))),
        tenant.userId,
        late,
      ],
    )
    await client.query(
      `update record set version = version + 1, updated_at = now() - make_interval(secs => $5),
                         data = case when $2 = $3 then jsonb_strip_nulls(data || jsonb_build_object($2, $4::jsonb))
                                     else data end where id = $1`,
      [record, path, FIELD, to === null ? 'null' : JSON.stringify(to), late],
    )
  }
  const asApp = async (
    s: Written,
    work: (client: pg.ClientBase) => Promise<unknown>,
  ): Promise<void> => {
    await beginScope(app, s.at)
    await work(app)
    await app.query('commit')
  }

  it('stays: "column_in_use", and nothing is changed', async () => {
    const s = await withRecord()
    await asApp(s, (c) => writes(c, s, FIELD))
    expect((await takeBack(s.at, s.rows)).outcome).toBe('column_in_use')
    expect(await currentDefinition(owner, s.at.projectId)).toBe(s.rows.versionId)
  })

  it('stays when it was emptied again, and when the record lies in the bin', async () => {
    const s = await withRecord()
    await asApp(s, (c) => writes(c, s, FIELD))
    await asApp(s, (c) => writes(c, s, FIELD, ['x', null]))
    expect((await takeBack(s.at, s.rows)).outcome).toBe('column_in_use')
    await owner.query('update record set deleted_at = now(), deleted_by = $2 where id = $1', [
      s.record,
      s.at.boss.id,
    ])
    expect((await takeBack(s.at, s.rows)).outcome).toBe('column_in_use')
  })

  it('goes when only others were written into, of the same record and of another type', async () => {
    const s = await withRecord()
    await asApp(s, (c) => writes(c, s, 'area'))
    await owner.query('update record set type = $2 where id = $1', [s.record, TYPE])
    expect((await takeBack(s.at, s.rows)).outcome).toBe('activated')
  })

  it('stays when somebody who began before it was added wrote the record last', async () => {
    const at = await firm()
    const definitionVersionId = await currentDefinition(owner, at.projectId)
    const tenant = {
      ...{ accountId: at.accountId, projectId: at.projectId, userId: at.boss.id },
      definitionVersionId,
    } as unknown as Tenant
    const record = randomUUID()
    await insertRow(owner, 'record', {
      ...(await buildRow(owner, 'record', tenant)),
      ...{ id: record, type: TYPE, updated_at: '2026-01-01T00:00:00Z' },
    })
    await withClient(db.app, async (slow) => {
      await beginScope(slow, at)
      const { rows } = await add(at)
      const s = { at, rows, record, tenant }
      await asApp(s, (c) => writes(c, s, FIELD))
      await writes(slow, s, 'area')
      await slow.query('commit')
      const { rows: times } = await owner.query<{ older: boolean }>(
        `select r.updated_at < v.created_at as older from record r, definition_version v
          where r.id = $1 and v.id = $2`,
        [record, rows.versionId],
      )
      // what the minute is for
      expect(times).toEqual([{ older: true }])
      expect((await takeBack(at, rows)).outcome).toBe('column_in_use')
    })
  })

  it('stays when the clock was set back a little after it was added', async () => {
    const s = await withRecord()
    await asApp(s, (c) => writes(c, s, FIELD, undefined, 30))
    expect((await takeBack(s.at, s.rows)).outcome).toBe('column_in_use')
  })

  /** A change that was never made, said to have written the version, long after anything was written. */
  async function forged({ at }: Written, { versionId, baseId }: ChangeRows): Promise<ChangeRows> {
    const patchId = randomUUID()
    await app.query(
      `insert into definition_patch (id, account_id, project_id, base_version_id, result_version_id,
                                     patch, status, impact, decided_by, decided_at, created_by,
                                     about_table)
       values ($1, $2, $3, $4, $5, '{"ops": []}', 'applied', '{}', $6, '2099-01-01', $6, true)`,
      [patchId, at.accountId, at.projectId, baseId, versionId, at.boss.id],
    )
    return { patchId, versionId, baseId }
  }

  it('stays when what is taken back is a change nobody made, decided in the future', async () => {
    const s = await withRecord()
    await asApp(s, (c) => writes(c, s, FIELD))
    const back = await inSession(app, s.at, async () => {
      const { patchId } = await undoOf(s.at, await forged(s, s.rows))
      return activateTable(app, s.at.boss.token, s.at.projectId, patchId)
    })
    expect(back).toBe('column_in_use')
  })

  it('stays when that change is said to have written a version that did not bring it', async () => {
    const s = await withRecord()
    await asApp(s, (c) => writes(c, s, FIELD))
    const { rows: second } = await addNext(s.at)
    const { outcome, rows: last } = await takeBack(s.at, second)
    expect(outcome).toBe('activated')
    const back = await inSession(app, s.at, async () => {
      const document = withTable(START)
      const { patchId } = await undoOf(s.at, await forged(s, last), { document })
      return activateTable(app, s.at.boss.token, s.at.projectId, patchId)
    })
    expect(back).toBe('invalid_patch')
  })

  /** What the way of the roles lets through is a known limit (decision 0031); what it wrote is not lost here. */
  it('stays when the version that brought it was one of an undoing', async () => {
    const s = await withRecord()
    const { at } = s
    await takeBack(at, s.rows)
    await beginScope(app, at)
    const asRoles = async (rows: ChangeRows): Promise<ChangeRows> => {
      const done = await activate(app, at.boss.token, at.projectId, rows.patchId)
      expect(done.outcome).toBe('activated')
      return rows
    }
    const renamed = await asRoles(
      await writeChange(app, at.boss, at, {}, { document: withTable(START) }),
    )
    const document = withField(withTable(START))
    const brought = await asRoles(await writeUndo(app, at.boss, at, renamed, { document }))
    await app.query('commit')
    await asApp(s, (c) => writes(c, s, FIELD))
    const back = await inSession(app, at, async () => {
      const { patchId } = await undoOf(at, await forged(s, brought))
      return activateTable(app, at.boss.token, at.projectId, patchId)
    })
    expect(back).toBe('column_in_use')
  })

  it('the question itself: as the application only of its own project', async () => {
    const s = await withRecord()
    await asApp(s, (c) => writes(c, s, FIELD))
    const other = await firm()
    const ask = async (at: Firm, over: readonly unknown[] = []): Promise<unknown> => {
      await beginScope(app, at)
      const since = '2026-06-01T00:00:00Z'
      const asked = [s.at.projectId, TYPE, FIELD, since].map((value, i) => over[i] ?? value)
      const { rows } = await app.query<{ is: boolean }>(
        'select app_column_is_written($1, $2, $3, $4) as is',
        asked,
      )
      await app.query('rollback')
      return rows[0]?.is
    }
    expect(await ask(s.at)).toBe(true)
    expect(await ask(other)).toBe(false)
    expect(await ask(s.at, [undefined, 'other_record'])).toBe(false)
    expect(await ask(s.at, [undefined, undefined, 'field_ba9876543210'])).toBe(false)
    expect(await ask(s.at, [undefined, undefined, undefined, '2100-01-01T00:00:00Z'])).toBe(false)
  })
})

describe('the routines in the catalog', () => {
  it('who may run them, as whom, and with which arguments', async () => {
    const { rows } = await owner.query(
      `select proname as name, pg_get_function_identity_arguments(oid) as args, prosecdef as definer,
              proconfig as config, provolatile as volatility,
              has_function_privilege($2, oid, 'EXECUTE') as app,
              has_function_privilege('public', oid, 'EXECUTE') as pub
         from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1::text[])
        order by proname`,
      [Object.keys({ ...TABLE_CHANGE_FUNCTIONS, ...TABLE_CHANGE_HELPERS }), db.settings.app.user],
    )
    const all = { config: ['search_path=""'], pub: false }
    const args = { ...TABLE_CHANGE_FUNCTIONS, ...TABLE_CHANGE_HELPERS }
    const line = (name: string, over: object): object => ({
      ...all,
      name,
      args: args[name],
      ...over,
    })
    expect(rows).toEqual([
      line('app_column_is_written', { definer: false, volatility: 's', app: true }),
      line('app_definition_activate_table', { definer: true, volatility: 'v', app: true }),
      line('app_table_added_field', { definer: false, volatility: 'i', app: false }),
    ])
    for (const [name, a] of Object.entries(TABLE_CHANGE_FUNCTIONS))
      expect(APP_OBJECT_ALLOWLIST[`${name}(${a})`], name).toBeTruthy()
  })

  it('QK010 names the argument; QK012 outside READ COMMITTED', async () => {
    const { boss, projectId } = await firm()
    const id = randomUUID()
    const since = new Date().toISOString()
    const table = 'select app_definition_activate_table($1, $2, $3)'
    const written = 'select app_column_is_written($1, $2, $3, $4)'
    for (const [sql, values, argument] of [
      [table, [null, projectId, id], 'p_token_hash'],
      [table, [Buffer.from('kisa'), projectId, id], 'p_token_hash'],
      [table, [boss.token, null, id], 'p_project_id'],
      [table, [boss.token, projectId, null], 'p_patch_id'],
      [written, [null, TYPE, FIELD, since], 'p_project_id'],
      [written, [projectId, null, FIELD, since], 'p_type'],
      [written, [projectId, TYPE, null, since], 'p_field'],
      [written, [projectId, TYPE, FIELD, null], 'p_since'],
    ] as const) {
      const error = (await app.query(sql, [...values]).catch((e: unknown) => e)) as {
        readonly code: string
        readonly message: string
      }
      expect(error.code, argument).toBe(INVALID_ARGUMENT)
      expect(error.message).toMatch(new RegExp(`^(app|auth): invalid argument ${argument}$`))
    }
    await app.query('begin isolation level repeatable read')
    expect(await codeOf(app, table, [boss.token, projectId, id])).toBe(READ_COMMITTED_REQUIRED)
    await app.query('rollback')
  })

  it('what a patch is about is said when it is written, and no more', async () => {
    const at = await firm()
    await beginScope(app, at)
    const { patchId } = await writeColumn(app, at.boss, at, { status: 'proposed' })
    expect(
      await codeOf(app, 'update definition_patch set about_table = false where id = $1', [patchId]),
    ).toBe('42501')
    await app.query('rollback')
  })
})
