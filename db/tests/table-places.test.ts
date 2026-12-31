// What 0041_places_and_group_fields.sql promises of the places of a link even if the server is wrong (decision 0031,
// "6b-5'in tarifi", Parça B; K73, K77, K78, K84, K85): that two definitions differ by what the places of one link are
// called, by places that come after the last, or by the last one that goes, and by nothing else; and that no place goes
// into which something was ever written. What it promises of a field in a group is in table-group-fields.test.ts. Every
// value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { User } from './helpers/accounts.ts'
import { edited, editedBy, merged } from './helpers/archive-change.ts'
import type { Part } from './helpers/archive-change.ts'
import { APP_OBJECT_ALLOWLIST } from './helpers/exposure.ts'
import { beginScope, install } from './helpers/install.ts'
import { newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, memberOf, plainRole } from './helpers/people.ts'
import { activate, writeUndo } from './helpers/role-change.ts'
import type { ChangeForm, ChangeRows } from './helpers/role-change.ts'
import { buildRow, insertRow } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'
import {
  PLACE_FUNCTIONS,
  PLACE_HELPERS,
  TABLE,
  TYPE,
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

const both = (name: string): Part => ({ tr: name, en: name })
const place = (group: string | null, label: string): Part => ({
  ...(group === null ? {} : { group: both(group) }),
  label: both(label),
})
const FIELD = 'crew'
const LAST = 'crew[2]'
const NEW = 'crew[3]'
const THREE = [place('First', 'Hand 1'), place('First', 'Hand 2'), place('Last', 'Hand 1')]
const link = (names: unknown, max: unknown, over: Part = {}): Part => ({
  ...{ type: 'link', to: 'other_record', many: true, slots: true, label: both('Crew') },
  ...{ max, slot_labels: names },
  ...over,
})
const TABLES = withTable({ ...ROLES, inspector: plainRole({ party_kind: 'main_contractor' }) })
const TO: readonly string[] = ['record_types', TYPE, 'fields', FIELD]
/** The last place is in every list it can leave; of another type the same words are other places. */
const START: Part = {
  ...TABLES,
  record_types: {
    ...TABLES.record_types,
    [TYPE]: {
      ...{ module: 'sample', field_groups: { places: { repeat_over: 'sample_places' } } },
      fields: { number: { type: 'text' }, note: { type: 'text' }, [FIELD]: link(THREE, 3) },
      card_layout: {
        tabs: [
          { id: 'general', boxes: [{ id: 'rest', fields: [] }] },
          { id: 'tab_a1b2c3d4e5f6', boxes: [{ id: 'box_0d1e2f3a4b5c', fields: ['note', LAST] }] },
        ],
        hidden: [LAST, 'number'],
      },
    },
    other_record: {
      module: 'sample',
      fields: { number: { type: 'text' }, [FIELD]: link(THREE, 3) },
    },
  },
  views: {
    [TABLE]: {
      ...{ type: 'grid', record_type: TYPE, edit: 'inline', filters: ['number'] },
      columns: [
        'number',
        { group: 'places', summary: ['kind'] },
        'crew[0]',
        'crew[1]',
        LAST,
        'note',
      ],
      extensions: [
        { module: 'lab', fields: [LAST] },
        { module: 'paint', fields: ['note', LAST], filters: ['note'] },
      ],
      layout: { id: '3f9a0c71be24', order: [LAST, 'number'], hidden: [LAST] },
    },
    second_table: { type: 'grid', record_type: TYPE, columns: ['number', LAST] },
    other_table: { type: 'grid', record_type: 'other_record', columns: ['number', LAST] },
    sample_form: { type: 'form', record_type: TYPE, sections: [{ fields: ['number'] }] },
  },
  imports: {
    sample_import: { record_type: TYPE, columns: { 'HAND 3': LAST, NO: 'number' } },
    other_import: { record_type: 'other_record', columns: { 'HAND 3': LAST } },
  },
}
const named = (names: unknown, max: unknown = 3, d: Part = START): Part =>
  merged(d, TO, { max, slot_labels: names })
const FILL = place('Middle', 'Hand 1')
const columns = (view = TABLE): readonly string[] => ['views', view, 'columns']
const RENAMED = named([place('Root', 'Hand 1'), place('Root', 'Hand 2'), place('Last', 'Hand 1')])
/** A place that is added, right of the second. */
const grown = (d: Part = START): Part =>
  editedBy(named([...THREE, FILL], 4, d), columns(), (all) => all.toSpliced(4, 0, NEW))
const without = (all: readonly unknown[]): readonly unknown[] => all.filter((one) => one !== LAST)
const CARD = ['record_types', TYPE, 'card_layout']
/** The last one out of every list, written by hand. */
const shrunk = (names: unknown = THREE.slice(0, 2)): Part => {
  const lists = [
    [...CARD, 'hidden'],
    [...CARD, 'tabs', 1, 'boxes', 0, 'fields'],
    columns(),
    columns('second_table'),
    ['views', TABLE, 'layout', 'order'],
    ['views', TABLE, 'layout', 'hidden'],
  ]
  const out = lists.reduce((d, at) => editedBy(d, at, without), named(names, 2))
  const added = [{ module: 'paint', fields: ['note'], filters: ['note'] }]
  const cut = edited(out, ['views', TABLE, 'extensions'], added)
  return edited(cut, ['imports', 'sample_import', 'columns'], { NO: 'number' })
}

const editedIn = async (before: unknown, after: unknown): Promise<unknown> => {
  const { rows } = await owner.query('select * from app_table_places_edited($1, $2)', [
    JSON.stringify(before),
    JSON.stringify(after),
  ])
  return rows
}
const found = (added: readonly number[] = [], removed: readonly number[] = []): unknown => [
  { type: TYPE, field: FIELD, added, removed },
]

async function firm(document: Part = START): Promise<Firm> {
  const at = await newFirm(app)
  await install(app, at.boss, at, document)
  return at
}
const change = (at: Firm, document: Part, by: User = at.boss): Promise<TableChanged> =>
  tableFlow(app, by, at, (c) =>
    writeColumn(c, by, at, { document: document as unknown as Document }),
  )
const takeBack = (at: Firm, rows: ChangeRows, form: ChangeForm = {}): Promise<TableChanged> =>
  tableFlow(app, at.boss, at, (c) => writeUndo(c, at.boss, at, rows, { aboutTable: true, ...form }))
const documentOf = (at: Firm): Promise<Document> => currentDocument(owner, at.projectId)

describe('the places of a link go in force and are taken back', () => {
  it.each([
    ['other names', RENAMED],
    ['one more', grown()],
    ['one less, and another name', shrunk([place('First', 'Hand 1'), place('Last', 'Hand 2')])],
  ])('%s: there and back', async (_name, after) => {
    const at = await firm()
    const { outcome, rows } = await change(at, after)
    expect(outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(after)
    const back = await takeBack(at, rows)
    expect(back.outcome).toBe('activated')
    expect(await documentOf(at)).toEqual(START)
    expect((await takeBack(at, back.rows)).outcome).toBe('invalid_patch')
  })

  it('not by whoever may not change the roles, nor the way of the roles', async () => {
    const at = await firm()
    const lead = await memberOf(app, owner, at, { roles: ['lead'] })
    const document = grown() as unknown as Document
    const answer = await inSession(app, at, async () => {
      const { patchId } = await writeColumn(app, lead, at, { document })
      return activateTable(app, lead.token, at.projectId, patchId)
    })
    expect(answer).toBe('forbidden')
    const other = await inSession(app, at, async () => {
      const { patchId } = await writeColumn(app, at.boss, at, { document })
      return (await activate(app, at.boss.token, at.projectId, patchId)).outcome
    })
    expect(other).toBe('invalid_patch')
  })
})

const doc = (d: Part): Document => d as unknown as Document
/** Beside the places one thing more. */
const MORE: Readonly<Record<string, (d: Part) => unknown>> = {
  'the places of another type': (d) =>
    edited(d, ['record_types', 'other_record', 'fields', FIELD], link([...THREE].reverse(), 3)),
  'a column more': (d) => withField(doc(d)),
  'the name of a column': (d) => withLabel(doc(d)),
  'the arrangement of a table': (d) =>
    withLayout(doc(d), { id: 'ffffffffffff', order: [], hidden: [] }),
  'the arrangement of a card': (d) => editedBy(d, [...CARD, 'hidden'], (all) => [...all, 'note']),
  'another column that goes': (d) => editedBy(d, columns(), (all) => all.slice(0, -1)),
  'columns in another order': (d) => editedBy(d, columns(), (all) => all.toReversed()),
  'a column of another table': (d) => editedBy(d, columns('second_table'), () => []),
  'a table more': (d) => merged(d, ['views'], { fresh: {} }),
  'a table less': (d) => edited(d, ['views', 'sample_form'], undefined),
  'a type more': (d) => merged(d, ['record_types'], { fresh: {} }),
  'a field less': (d) => edited(d, ['record_types', TYPE, 'fields', 'note'], undefined),
  'a field more': (d) => merged(d, ['record_types', TYPE, 'fields'], { more: { type: 'text' } }),
  'the module of the type': (d) => merged(d, ['record_types', TYPE], { module: 'other' }),
  'what an import reads': (d) => merged(d, ['imports', 'sample_import', 'columns'], { X: 'note' }),
  'no imports': (d) => edited(d, ['imports'], undefined),
  'a right of a role': (d) => merged(d, ['roles', 'inspector'], { party_kind: 'any' }),
  'a rule': (d) => ({ ...d, rules: [] }),
  'the languages of the project': (d) => ({ ...d, project: { languages: ['tr'] } }),
}
const def = (over: Part) => (): Part => merged(RENAMED, TO, over)

/** The places alone, in a way none may have. K84. */
const FORMS: Readonly<Record<string, () => unknown>> = {
  'names of fewer than there are': () => named(THREE.slice(0, 2), 3),
  'more names than there are': () => named([...THREE, FILL], 3),
  'more places than names': () => named(THREE, 4),
  'a number that is a text': () => named(THREE, '3'),
  'a number that is none': () => named(THREE, 3.5),
  'a number too large to read': () => named(THREE, 1e30),
  'no places': () => named([], 0),
  'names that are null': () => named(null),
  'names that are gone': () => edited(RENAMED, [...TO, 'slot_labels'], undefined),
  'a name that is a text': () => named([...THREE.slice(0, 2), 'Hand']),
  'something more in a name': () => named([...THREE.slice(0, 2), { ...FILL, note: 'x' }]),
  'a name without its second line': () => named([...THREE.slice(0, 2), { group: both('A') }]),

  'another target': def({ to: TYPE }),
  'one that takes a single one': def({ many: false }),
  'one that has no places': def({ slots: false }),
  'another name of the link': def({ label: both('Team') }),
  'another kind of field': def({ type: 'user' }),
  'something more in the link': def({ through: {} }),

  'two that go': () => named(THREE.slice(0, 1), 1),
  'one that goes and stays in the columns': () =>
    editedBy(shrunk(), columns(), (all) => [...all, LAST]),
  'one in between that goes from the columns': () =>
    editedBy(shrunk(), columns(), (all) => all.filter((one) => one !== 'crew[1]')),
  'one that goes and stays in another table': () =>
    editedBy(shrunk(), columns('second_table'), (all) => [...all, LAST]),
  'one that goes and stays in the arrangement': () =>
    edited(shrunk(), ['views', TABLE, 'layout', 'hidden'], [LAST]),
  'one that goes, and another arrangement': () =>
    merged(shrunk(), ['views', TABLE, 'layout'], { id: 'ffffffffffff' }),
  'one that goes and stays on the card': () =>
    edited(shrunk(), [...CARD, 'hidden'], [LAST, 'number']),
  'one that goes and stays in an extension': () =>
    edited(
      shrunk(),
      ['views', TABLE, 'extensions'],
      [{ module: 'paint', fields: ['note', LAST], filters: ['note'] }],
    ),
  'one that goes, and an empty extension': () =>
    editedBy(shrunk(), ['views', TABLE, 'extensions'], (all) => [
      { module: 'lab', fields: [] },
      ...all,
    ]),
  'one that goes and stays in an import': () =>
    merged(shrunk(), ['imports', 'sample_import', 'columns'], { 'HAND 3': LAST }),
  'one that goes from the table of another type': () =>
    editedBy(shrunk(), columns('other_table'), without),
  'one that goes from the import of another type': () =>
    edited(shrunk(), ['imports', 'other_import', 'columns'], {}),

  'one more that is no column': () => named([...THREE, FILL], 4),
  'one more, twice in the columns': () => editedBy(grown(), columns(), (all) => [...all, NEW]),
  'one more, in the columns of two tables': () =>
    editedBy(grown(), columns('second_table'), (all) => [...all, NEW]),
  'one more, and a column of the next': () =>
    editedBy(grown(), columns(), (all) => [...all, 'crew[4]']),
  'one more, and another column': () => editedBy(grown(), columns(), (all) => [...all, 'number']),
  'one more, in the table of another type': () =>
    editedBy(named([...THREE, FILL], 4), columns('other_table'), (all) => [...all, NEW]),
  'one more that a table begins without': () =>
    editedBy(grown(), ['views', TABLE, 'layout', 'hidden'], (all) => [...all, NEW]),
  'one more that an import reads': () =>
    merged(grown(), ['imports', 'sample_import', 'columns'], { 'HAND 4': NEW }),
  'one more on the card': () => editedBy(grown(), [...CARD, 'hidden'], (all) => [...all, NEW]),
}

const NAMES: Readonly<Record<string, unknown>> = {
  null: null,
  'a text': 'Hand',
  empty: {},
  'in one language of two': { tr: 'El' },
  'in a language more': { ...both('El'), de: 'Hand' },
  'without a letter': { tr: 'El', en: '' },
  'of 61 letters': both('x'.repeat(61)),
}

describe('two definitions that differ by the places of one link and nothing else', () => {
  it('names, those that are added, the last one that goes', async () => {
    expect(await editedIn(START, RENAMED)).toEqual(found())
    expect(await editedIn(START, grown())).toEqual(found([3]))
    expect(await editedIn(START, shrunk())).toEqual(found([], [2]))
    // whoever takes a change back asks it the other way round of nobody
    expect(await editedIn(START, named([THREE[2], THREE[1], THREE[0]]))).toEqual(found())
    const two = editedBy(named([...THREE, FILL, FILL], 5), columns(), (all) => [
      'crew[4]',
      ...all,
      NEW,
    ])
    expect(await editedIn(START, two)).toEqual(found([3, 4]))
  })

  it('not two that go together, though no list names them, nor one number for two that are added', async () => {
    const five = named([...THREE, FILL, FILL], 5)
    expect(await editedIn(five, named([...THREE, FILL], 4))).toEqual(found([], [4]))
    expect(await editedIn(five, START)).toEqual([])
    const twice = editedBy(five, columns(), (all) => [NEW, ...all, NEW])
    expect(await editedIn(START, twice)).toEqual([])
  })

  it('the first time the names of all are written, however long the link is called', async () => {
    const long = { tr: `${'x'.repeat(60)} 1`, en: 'Crew 1', de: 'Mannschaft 1' }
    const bare = edited(START, [...TO, 'slot_labels'], undefined)
    const names = [{ label: long }, place(null, 'Crew 2'), place('Last', 'Crew 3')]
    expect(await editedIn(bare, named(names))).toEqual(found())
    const more = editedBy(named([...names, { label: long }], 4), columns(), (all) => [...all, NEW])
    expect(await editedIn(bare, more)).toEqual([])
  })

  it('a name that was there is what it is, and a heading that another place has', async () => {
    const odd = { ...both('Hand'), de: 'x'.repeat(70) }
    const before = named([{ group: odd, label: odd }, THREE[1], THREE[2]])
    expect(
      await editedIn(before, named([{ label: odd }, THREE[1], { ...THREE[2], group: odd }])),
    ).toEqual(found())
    expect(await editedIn(before, named([THREE[0], THREE[1], { label: odd }]))).toEqual([])
  })

  /** K76. */
  it('12 in all, and more only when none is added', async () => {
    const of = (count: number): Part => {
      const names = Array.from({ length: count }, (_v, i) => place(null, `Hand ${String(i)}`))
      const all = names.map((_name, i) => `crew[${String(i)}]`)
      return edited(named(names, count), columns(), ['number', ...all])
    }
    expect(await editedIn(of(11), of(12))).toEqual(found([11]))
    expect(await editedIn(of(12), of(13))).toEqual([])
    const names = Array.from({ length: 14 }, (_v, i) => place('Other', `Hand ${String(i)}`))
    expect(await editedIn(of(14), named(names, 14, of(14)))).toEqual(found())
  })

  it.each(Object.entries(MORE))('not with %s beside it', async (_name, more) => {
    for (const after of [RENAMED, grown(), shrunk()])
      expect(await editedIn(START, more(after))).toEqual([])
  })

  it.each(Object.entries(FORMS))('nor %s', async (_name, form) => {
    expect(await editedIn(START, form())).toEqual([])
  })

  it.each(Object.entries(NAMES))('nor a name or a heading that is %s', async (_name, label) => {
    const at = (last: Part): Part => named([...THREE.slice(0, 2), last])
    expect(await editedIn(START, at({ ...THREE[2], label }))).toEqual([])
    expect(await editedIn(START, at({ ...THREE[2], group: label }))).toEqual([])
    const more = editedBy(named([...THREE, { label }], 4), columns(), (all) => [...all, NEW])
    expect(await editedIn(START, more)).toEqual([])
  })

  it('nor nothing at all, nor what is no definition', async () => {
    expect(await editedIn(START, START)).toEqual([])
    const nothings = [{}, [], null, 'x', 7, { record_types: [] }, { ...START, record_types: null }]
    for (const nothing of nothings) {
      expect(await editedIn(START, nothing)).toEqual([])
      expect(await editedIn(nothing, RENAMED)).toEqual([])
      expect(await editedIn(nothing, nothing)).toEqual([])
    }
    for (const one of [null, [], 'x', 7, {}])
      for (const at of [
        ['record_types', TYPE],
        TO,
        [...TO, 'max'],
        ['views'],
        ['views', TABLE],
        columns(),
      ]) {
        for (const after of [RENAMED, grown(), shrunk()])
          expect(await editedIn(START, edited(after, at, one)), at.join('.')).toEqual([])
        expect(await editedIn(edited(START, at, one), shrunk()), at.join('.')).toEqual([])
        expect(await editedIn(edited(START, at, one), grown()), at.join('.')).toEqual([])
      }
    const { rows } = await owner.query('select * from app_table_places_edited(null, null)')
    expect(rows).toEqual([])
  })

  it.each([
    'two that go',
    'another target',
    'one more that is no column',
    'one that goes from the table of another type',
  ])('and the activation asks it: %s', async (name) => {
    const at = await firm()
    expect((await change(at, FORMS[name]?.() as Part)).outcome).toBe('invalid_patch')
    expect(await documentOf(at)).toEqual(START)
  })
})

/** K77, K85. */
describe('a place somebody wrote into', () => {
  const tenantOf = (at: Firm, version: string): Tenant =>
    ({
      ...{ accountId: at.accountId, projectId: at.projectId, userId: at.boss.id },
      definitionVersionId: version,
    }) as unknown as Tenant
  async function writes(
    at: Firm,
    position: number,
    { type = TYPE, field = FIELD }: { readonly type?: string; readonly field?: string } = {},
  ): Promise<{ readonly record: string; readonly link: string }> {
    const { rows } = await owner.query<{ id: string }>(
      'select current_definition_id as id from project where id = $1',
      [at.projectId],
    )
    const tenant = tenantOf(at, rows[0]?.id ?? '')
    const [record, target, link] = [randomUUID(), randomUUID(), randomUUID()]
    for (const [id, of] of [
      [record, type],
      [target, 'other_record'],
    ])
      await insertRow(owner, 'record', {
        ...(await buildRow(owner, 'record', tenant)),
        id,
        type: of,
      })
    await owner.query(
      `insert into record_link (id, account_id, project_id, from_id, field, to_id, position, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [link, at.accountId, at.projectId, record, field, target, position, at.boss.id],
    )
    return { record, link }
  }
  const bin = (table: 'record' | 'record_link', id: string, at: Firm): Promise<unknown> =>
    owner.query(`update ${table} set deleted_at = now(), deleted_by = $2 where id = $1`, [
      id,
      at.boss.id,
    ])

  it.each([
    ['it stands there', () => Promise.resolve()],
    [
      'it was taken out again',
      (at: Firm, { link }: { link: string }) => bin('record_link', link, at),
    ],
    [
      'the record is in the bin',
      (at: Firm, { record }: { record: string }) => bin('record', record, at),
    ],
  ])('does not go, nor do those that were added: %s', async (_name, then) => {
    const last = await firm()
    await then(last, await writes(last, 2))
    expect((await change(last, shrunk())).outcome).toBe('place_in_use')
    expect(await documentOf(last)).toEqual(START)

    const at = await firm()
    const { rows } = await change(at, grown(RENAMED))
    await then(at, await writes(at, 3))
    expect((await takeBack(at, rows)).outcome).toBe('place_in_use')
    // nor by names alone, for all of it is one change
    expect(await documentOf(at)).toEqual(grown(RENAMED))
  })

  it('goes when others were written, the same number of another link, or of another type', async () => {
    const at = await firm()
    await writes(at, 0)
    await writes(at, 1)
    await writes(at, 2, { field: 'parent' })
    await writes(at, 2, { type: 'other_record' })
    const { outcome, rows } = await change(at, shrunk())
    expect(outcome).toBe('activated')
    // and comes back whatever was written
    expect((await takeBack(at, rows)).outcome).toBe('activated')
  })

  it('names go back whatever was written', async () => {
    const at = await firm()
    const { rows } = await change(at, RENAMED)
    await writes(at, 2)
    expect((await takeBack(at, rows)).outcome).toBe('activated')
  })

  it('the question itself: as the application only of its own project', async () => {
    const [at, other] = [await firm(), await firm()]
    await writes(at, 2)
    const ask = async (scope: Firm, places: readonly number[], type = TYPE): Promise<unknown> => {
      await beginScope(app, scope)
      const { rows } = await app.query<{ is: boolean }>(
        'select app_place_is_written($1, $2, $3, $4) as is',
        [at.projectId, type, FIELD, places],
      )
      await app.query('rollback')
      return rows[0]?.is
    }
    expect(await ask(at, [1, 2])).toBe(true)
    expect(await ask(other, [2])).toBe(false)
    expect(await ask(at, [0, 1, 3])).toBe(false)
    expect(await ask(at, [])).toBe(false)
    expect(await ask(at, [2], 'other_record')).toBe(false)
  })
})

describe('the routines in the catalog', () => {
  it('the application asks whether a place was written, and runs nothing else of this step', async () => {
    const { rows } = await owner.query(
      `select proname as name, pg_get_function_identity_arguments(oid) as args, prosecdef as definer,
              proconfig as config, provolatile as volatility,
              has_function_privilege($2, oid, 'EXECUTE') as app,
              has_function_privilege('public', oid, 'EXECUTE') as pub
         from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1::text[])
        order by proname`,
      [Object.keys({ ...PLACE_FUNCTIONS, ...PLACE_HELPERS }), db.settings.app.user],
    )
    const all = { config: ['search_path=""'], pub: false, definer: false }
    expect(rows).toEqual([
      ...Object.entries(PLACE_FUNCTIONS).map(([name, args]) => ({
        ...{ ...all, name, args, volatility: 's', app: true },
      })),
      ...Object.entries(PLACE_HELPERS).map(([name, args]) => ({
        ...{ ...all, name, args, volatility: 'i', app: false },
      })),
    ])
    for (const [name, args] of Object.entries(PLACE_FUNCTIONS))
      expect(APP_OBJECT_ALLOWLIST[`${name}(${args})`], name).toBeTruthy()
  })

  it('QK010 names the argument', async () => {
    const project = randomUUID()
    for (const [values, argument] of [
      [[null, TYPE, FIELD, [1]], 'p_project_id'],
      [[project, null, FIELD, [1]], 'p_type'],
      [[project, TYPE, null, [1]], 'p_field'],
      [[project, TYPE, FIELD, null], 'p_places'],
    ] as const) {
      const asked = app.query('select app_place_is_written($1, $2, $3, $4)', [...values])
      await expect(asked).rejects.toMatchObject({
        ...{ code: 'QK010', message: `app: invalid argument ${argument}` },
      })
    }
  })
})
