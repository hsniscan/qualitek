// What 0035_column_kinds.sql takes for one more column, even if the server is wrong (decision 0031, "6b-3'ün
// tarifi", Adım 2; K49): options, a person, a party, the list that is written for one column, and what a
// role outside the house may have of the column. The four kinds of before are asked in
// table-design.test.ts. Every value is made up (rule 9).
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { edited, editedBy, inside, outside } from './helpers/archive-change.ts'
import type { Part } from './helpers/archive-change.ts'
import { install } from './helpers/install.ts'
import { newFirm } from './helpers/membership.ts'
import { writeUndo } from './helpers/role-change.ts'
import type { Roles } from './helpers/role-change.ts'
import {
  FIELD,
  TABLE,
  TYPE,
  currentDocument,
  tableFlow,
  withTable,
  writeColumn,
} from './helpers/table-change.ts'
import type { Document } from './helpers/table-change.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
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

const only = (...fields: readonly string[]): Part => ({ [TYPE]: fields })
const may = (...actions: readonly string[]): Part => ({ records: { [TYPE]: ['read', ...actions] } })

/** Those outside the house that read the records; the last four also open or change them. */
const READERS: Roles = {
  reads: outside(may()),
  deletes: outside(may('delete')),
  lists_some: outside({ ...may(), visible_fields: only('number') }),
  lists_nothing: outside({ ...may(), visible_fields: only() }),
}
const WRITERS: Roles = {
  changes: outside(may('update')),
  opens: outside(may('create')),
  lists_and_changes: outside({ ...may('update'), visible_fields: only('number') }),
  has_lists: outside({
    ...may('update'),
    hidden_fields: only('area'),
    readonly_fields: { ...only('note'), other_record: ['number'] },
  }),
  has_empty_lists: outside({ ...may('update'), hidden_fields: {}, readonly_fields: only() }),
  /** Of the house by one of the two, so not surely. */
  anybody: outside({ ...may('update'), party_kind: 'any', party_scope: 'all' }),
  any_scope: outside({ ...may('update'), party_kind: 'main_contractor', party_scope: 'any' }),
}
/** Outside the house, and the records are not told to them. */
const BLIND: Roles = {
  no_records: outside({ records: { other_record: ['read'] } }),
  no_module: outside({ modules: ['lab'] }),
  writes_unseen: outside({ records: { [TYPE]: ['create', 'update'] } }),
}
const HOUSE: Roles = {
  boss: inside({ definition: 'edit', manage_users: true, ai_spend: true }),
  engineer: inside(),
  engineer_lists: inside({ visible_fields: only('number') }),
}
const LISTS: Part = {
  areas: {
    label: { tr: 'Alanlar', en: 'Areas' },
    module: 'sample',
    items: [{ id: 'north', label: { tr: 'Kuzey', en: 'North' } }],
  },
  list_aaaaaaaaaaaa: {
    ...{ label: { tr: 'Vardiya', en: 'Shift' }, module: 'sample', custom: true },
    items: [
      { id: 'option_1', label: { tr: 'Bir', en: 'One' } },
      { id: 'option_2', label: { tr: 'İki', en: 'Two' } },
    ],
  },
}
const BEFORE: Part = {
  ...withTable({ ...HOUSE, ...READERS, ...WRITERS, ...BLIND }),
  modules: { sample: {}, lab: {} },
  option_lists: LISTS,
}

const LABEL = { tr: 'Boya', en: 'Paint' }
const LIST = 'list_0123456789ab'
const option = (n: number, over: Part = {}): Part => ({
  ...{ id: `option_${String(n)}`, label: { tr: `Ad ${String(n)}`, en: `Name ${String(n)}` } },
  ...over,
})
const options = (count: number): readonly Part[] =>
  Array.from({ length: count }, (_v, i) => option(i + 1))
const OWN: Part = { label: LABEL, module: 'sample', custom: true, items: options(2) }

const kind = (type: string, over: Part = {}): Part => ({
  type,
  label: LABEL,
  custom: true,
  ...over,
})
const READY = kind('choice', { options: 'areas' })
const PERSON = kind('user')
const PARTY = kind('party')

type Open = Readonly<Record<string, 'see' | 'write'>>
const rolesOf = (d: Part): Readonly<Record<string, Part>> =>
  d['roles'] as Readonly<Record<string, Part>>
const isHouse = (role: Part): boolean =>
  role['party_scope'] === 'all' && role['party_kind'] === 'main_contractor'
const named = (role: Part, lists: readonly string[]): Part =>
  lists.reduce((now: Part, list) => {
    const all = (now[list] ?? {}) as Readonly<Record<string, readonly string[]>>
    return { ...now, [list]: { ...all, [TYPE]: [...(all[TYPE] ?? []), FIELD] } }
  }, role)
/** The document with the column, as the table of "Haklar nasıl yazılır" has it. */
function withColumn(before: Part, field: Part, open: Open = {}): Part {
  const roles = Object.fromEntries(
    Object.entries(rolesOf(before)).map(([id, role]) => {
      const lists = Object.hasOwn(role['visible_fields'] ?? {}, TYPE) ? ['visible_fields'] : []
      if (isHouse(role)) return [id, named(role, lists)]
      if (open[id] === undefined) return [id, named(role, ['hidden_fields'])]
      return [id, named(role, [...lists, ...(open[id] === 'see' ? ['readonly_fields'] : [])])]
    }),
  )
  const at = ['views', TABLE]
  const column = edited(before, ['record_types', TYPE, 'fields', FIELD], field)
  const shown = editedBy(column, [...at, 'columns'], (all) => all.toSpliced(1, 0, FIELD))
  return { ...editedBy(shown, [...at, 'filters'], (all) => [...all, FIELD]), roles }
}
const OWN_FIELD = kind('choice', { options: LIST })
const withOwn = (list: unknown = OWN, field: Part = OWN_FIELD, open: Open = {}): Part =>
  edited(withColumn(BEFORE, field, open), ['option_lists', LIST], list)

const added = async (before: Part, after: Part): Promise<unknown> => {
  const { rows } = await owner.query('select * from app_table_added_field($1, $2)', [
    JSON.stringify(before),
    JSON.stringify(after),
  ])
  return rows
}
const FOUND = [{ type: TYPE, field: FIELD }]

describe('one column more of the new kinds', () => {
  it.each<[string, Part]>([
    ['of a list that is there', withColumn(BEFORE, READY)],
    ['of a list of its own', withOwn()],
    ['of thirty options', withOwn({ ...OWN, items: options(30) })],
    ['a person', withColumn(BEFORE, PERSON)],
    ['a party', withColumn(BEFORE, PARTY)],
  ])('%s', async (_name, after) => {
    expect(await added(BEFORE, after)).toEqual(FOUND)
    // the other way it is one less
    expect(await added(after, BEFORE)).toEqual([])
  })

  it('of the first list of a project', async () => {
    const bare = edited(BEFORE, ['option_lists'], undefined)
    const after = { ...withColumn(bare, OWN_FIELD), option_lists: { [LIST]: OWN } }
    expect(await added(bare, after)).toEqual(FOUND)
  })
})

/** The new field with something more, or another value. */
const field = (over: Part): Part => withColumn(BEFORE, { ...READY, ...over })
const list = (over: Part): Part => withOwn({ ...OWN, ...over })
const items = (...all: readonly unknown[]): Part => list({ items: all })
const without = (one: Part, key: string): Part => edited(one, [key], undefined)

const REFUSED: Readonly<Record<string, Part>> = {
  'several values': field({ many: true }),
  'several values, denied': field({ many: false }),
  'a value of its own': field({ default: 'north' }),
  'that must be filled': field({ required: true }),
  'that says who writes it': field({ editable_by: ['reads'] }),
  'a person of some roles': withColumn(BEFORE, kind('user', { roles: ['engineer'] })),
  'a person of several': withColumn(BEFORE, kind('user', { many: true })),
  'a person with options': withColumn(BEFORE, kind('user', { options: 'areas' })),
  'a party with options': withColumn(BEFORE, kind('party', { options: 'areas' })),
  'a party of one kind': withColumn(BEFORE, kind('party', { party_kind: 'client' })),
  'a text with options': withColumn(BEFORE, kind('text', { options: 'areas' })),
  'a choice without options': withColumn(BEFORE, kind('choice')),
  'options that are null': field({ options: null }),
  'options in a row': field({ options: ['areas'] }),
  'a list that is not there': field({ options: 'nowhere' }),
  'a list that was never written': withColumn(BEFORE, OWN_FIELD),
  'the list of another column': field({ options: 'list_aaaaaaaaaaaa' }),

  'a list more that nobody uses': edited(withColumn(BEFORE, READY), ['option_lists', LIST], OWN),
  'a list more, and a person': edited(withColumn(BEFORE, PERSON), ['option_lists', LIST], OWN),
  'two lists more': edited(withOwn(), ['option_lists', 'list_ba9876543210'], OWN),
  'a list less': edited(withColumn(BEFORE, PERSON), ['option_lists', 'areas'], undefined),
  'a list more and one less': edited(withOwn(), ['option_lists', 'areas'], undefined),
  'an option more in a list that is there': editedBy(
    withColumn(BEFORE, READY),
    ['option_lists', 'areas', 'items'],
    (all) => [...all, option(1)],
  ),
  'another name of a list that is there': edited(
    withOwn(),
    ['option_lists', 'areas', 'label', 'en'],
    'Places',
  ),
  'no lists at all': edited(withColumn(BEFORE, READY), ['option_lists'], undefined),
  'lists that are null': edited(withColumn(BEFORE, READY), ['option_lists'], null),
  'lists that are a text': edited(withOwn(), ['option_lists'], LIST),
  'a list under a name of its own choosing': edited(
    withColumn(BEFORE, kind('choice', { options: 'shifts' })),
    ['option_lists', 'shifts'],
    OWN,
  ),

  'a list that is null': withOwn(null),
  'a list that is a text': withOwn('x'),
  'a list that does not say whose it is': withOwn(without(OWN, 'custom')),
  'a list that says it is of nobody': list({ custom: false }),
  'a list without a name': withOwn(without(OWN, 'label')),
  'a list named in one language of two': list({ label: { tr: 'Boya' } }),
  'a list with a name of 61 letters': list({ label: { ...LABEL, en: 'x'.repeat(61) } }),
  'a list without a module': withOwn(without(OWN, 'module')),
  'a list of another module': list({ module: 'lab' }),
  'a list with something more': list({ system: true }),
  'a list without options': withOwn(without(OWN, 'items')),
  'options that are no list': list({ items: { option_1: option(1) } }),
  'no option': items(),
  'one option': items(option(1)),
  '31 options': list({ items: options(31) }),
  'an option that is a text': items(option(1), 'option_2'),
  'an option that is null': items(option(1), null),
  'an option without an id': items(option(1), without(option(2), 'id')),
  'an option with an id of its own choosing': items(option(1), option(2, { id: 'night' })),
  'an option with an id that is a number': items(option(1), option(2, { id: 2 })),
  'the same id twice': items(option(1), option(2), option(1, { label: LABEL })),
  'an option without a name': items(option(1), without(option(2), 'label')),
  'an option with an empty name': items(option(1), option(2, { label: { tr: 'x', en: '' } })),
  'an option that is closed': items(option(1), option(2, { active: false })),
  'an option with a color': items(option(1), option(2, { color: 'red' })),
}
it.each(Object.entries(REFUSED))('refused: %s', async (_name, after) => {
  expect(await added(BEFORE, after)).toEqual([])
})

describe('a role outside the house', () => {
  const kinds = { READY, PERSON, PARTY, TEXT: kind('text') }

  it.each(Object.keys({ ...READERS, ...WRITERS }))('%s: sees it', async (role) => {
    for (const [name, def] of Object.entries(kinds))
      expect(await added(BEFORE, withColumn(BEFORE, def, { [role]: 'see' })), name).toEqual(FOUND)
  })

  it.each(Object.keys(WRITERS))('%s: sees and writes it', async (role) => {
    for (const [name, def] of Object.entries(kinds))
      expect(await added(BEFORE, withColumn(BEFORE, def, { [role]: 'write' })), name).toEqual(FOUND)
  })

  it('several at once, with a list of its own', async () => {
    const open: Open = { reads: 'see', changes: 'write', has_lists: 'see', opens: 'see' }
    expect(await added(BEFORE, withOwn(OWN, OWN_FIELD, open))).toEqual(FOUND)
  })

  it.each(Object.keys(READERS))(
    '%s: is not given the writing, for it writes nothing',
    async (role) => {
      expect(await added(BEFORE, withColumn(BEFORE, READY, { [role]: 'write' }))).toEqual([])
    },
  )

  it.each(Object.keys(BLIND))('%s: is given nothing, for it is told of no record', async (role) => {
    for (const right of ['see', 'write'] as const)
      expect(await added(BEFORE, withColumn(BEFORE, READY, { [role]: right })), right).toEqual([])
  })

  it('nothing either where the module of the records is not in the project', async () => {
    const shut = edited(BEFORE, ['modules', 'sample'], undefined)
    expect(await added(shut, withColumn(shut, READY))).toEqual(FOUND)
    for (const right of ['see', 'write'] as const)
      expect(await added(shut, withColumn(shut, READY, { changes: right }))).toEqual([])
  })

  const listed = (after: Part, role: string, ...lists: readonly string[]): Part => ({
    ...after,
    roles: { ...rolesOf(after), [role]: named(rolesOf(after)[role] ?? {}, lists) },
  })
  const hidden = withColumn(BEFORE, READY)
  const seen = withColumn(BEFORE, READY, { changes: 'see', lists_and_changes: 'see' })
  const role = (after: Part, id: string, over: Part): Part => ({
    ...after,
    roles: { ...rolesOf(after), [id]: { ...rolesOf(after)[id], ...over } },
  })
  it.each<[string, Part]>([
    ['hidden and read only', listed(hidden, 'changes', 'readonly_fields')],
    ['hidden and in the list of what it sees', listed(hidden, 'lists_some', 'visible_fields')],
    ['hidden, read only and listed', listed(seen, 'lists_and_changes', 'hidden_fields')],
    [
      'not hidden, and left out of the list of what it sees',
      role(hidden, 'lists_some', { hidden_fields: undefined }),
    ],
    [
      'the same, and read only',
      role(hidden, 'lists_some', { hidden_fields: undefined, readonly_fields: only(FIELD) }),
    ],
    [
      'a list of what it sees where there was none',
      role(seen, 'changes', { visible_fields: only(FIELD) }),
    ],
    ['another field read only', role(seen, 'changes', { readonly_fields: only('note', FIELD) })],
    [
      'another field open',
      role(seen, 'has_lists', { readonly_fields: { other_record: ['number'] } }),
    ],
    [
      'read only in another type',
      role(hidden, 'changes', { readonly_fields: { other_record: [FIELD] } }),
    ],
    [
      'an empty list of another type',
      role(hidden, 'changes', { readonly_fields: { other_record: [] } }),
    ],
    ['read only as a text', role(seen, 'changes', { readonly_fields: { [TYPE]: FIELD } })],
    [
      'another right with it',
      role(seen, 'changes', { records: { [TYPE]: ['read', 'update', 'delete'] } }),
    ],
    [
      'the right to write with it',
      role(withColumn(BEFORE, READY, { reads: 'write' }), 'reads', may('update')),
    ],
    [
      'of the house by the same change',
      role(hidden, 'changes', {
        hidden_fields: undefined,
        party_kind: 'main_contractor',
        party_scope: 'all',
      }),
    ],
  ])('refused: %s', async (_name, after) => {
    // undefined goes out of the document, as in a stored one
    expect(await added(BEFORE, JSON.parse(JSON.stringify(after)) as Part)).toEqual([])
  })

  it('and none of the house is kept from writing it', async () => {
    for (const id of Object.keys(HOUSE))
      expect(await added(BEFORE, listed(hidden, id, 'readonly_fields')), id).toEqual([])
  })
})

describe('in force and taken back', () => {
  it.each<[string, Part]>([
    [
      'a list of its own, open to four',
      withOwn(OWN, OWN_FIELD, {
        reads: 'see',
        changes: 'write',
        has_empty_lists: 'see',
        lists_some: 'see',
      }),
    ],
    ['a party, open to one', withColumn(BEFORE, PARTY, { has_lists: 'see' })],
  ])('%s: what is there afterwards is what was there before', async (_name, after) => {
    const at = await newFirm(app)
    await install(app, at.boss, at, BEFORE)
    const { outcome, rows } = await tableFlow(app, at.boss, at, (c) =>
      writeColumn(c, at.boss, at, { document: after as unknown as Document }),
    )
    expect(outcome).toBe('activated')
    expect(await currentDocument(owner, at.projectId)).toEqual(after)
    const undone = await tableFlow(app, at.boss, at, (c) =>
      writeUndo(c, at.boss, at, rows, { aboutTable: true }),
    )
    expect(undone.outcome).toBe('activated')
    expect(await currentDocument(owner, at.projectId)).toEqual(BEFORE)
  })

  it('refused by the activation too, both ways', async () => {
    const at = await newFirm(app)
    await install(app, at.boss, at, BEFORE)
    const add = (after: Part): ReturnType<typeof tableFlow> =>
      tableFlow(app, at.boss, at, (c) =>
        writeColumn(c, at.boss, at, { document: after as unknown as Document }),
      )
    const wrong = withColumn(BEFORE, READY, { reads: 'write' })
    expect((await add(wrong)).outcome).toBe('invalid_patch')
    const { rows } = await add(withOwn())
    // the list stays behind
    const document = edited(BEFORE, ['option_lists', LIST], OWN)
    const undone = await tableFlow(app, at.boss, at, (c) =>
      writeUndo(c, at.boss, at, rows, { aboutTable: true, document }),
    )
    expect(undone.outcome).toBe('invalid_patch')
  })
})
