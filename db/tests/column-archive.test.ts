// What 0033_column_archive.sql takes for a column that went into the archive or came out of it, even if
// the server is wrong (decision 0031, "6b-2'nin tarifi", Adım 6; K25, K26). What goes in force is asked
// in column-archive-flow.test.ts, the plans of the engine in column-archive-ready.test.ts. Every value is
// made up (rule 9).
import { readFileSync } from 'node:fs'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  AREA,
  AWAY,
  ENTRY,
  HAD,
  TYPE,
  WHOLE,
  edited,
  editedBy,
  inside,
  merged,
  outside,
} from './helpers/archive-change.ts'
import type { Part } from './helpers/archive-change.ts'
import { plainRole } from './helpers/people.ts'
import { ARCHIVE_HELPERS } from './helpers/table-change.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
})
afterAll(() => teardown([owner], db))

const json = (one: unknown): string | null => (one === undefined ? null : JSON.stringify(one))
const pairOf =
  (name: string) =>
  async (before: unknown, after: unknown): Promise<unknown> => {
    const { rows } = await owner.query(`select * from ${name}($1, $2)`, [json(before), json(after)])
    return rows
  }
const archived = pairOf('app_table_archived_field')
const restored = pairOf('app_table_restored_field')
const FOUND = [{ type: TYPE, field: AREA }]

type Way = readonly (string | number)[]
type Break = (d: Part) => Part
type Names = readonly unknown[]
const TABLE = ['views', 'sample_table']
const OTHER = ['views', 'other_table']
const FORM = ['views', 'sample_form']
const FIELDS = ['record_types', TYPE, 'fields']
const ARCHIVE = ['record_types', TYPE, 'archived_fields']
const HELD = [...ARCHIVE, AREA]

const set =
  (way: Way, value: unknown): Break =>
  (d) =>
    edited(d, way, value)
const gone = (way: Way): Break => set(way, undefined)
const by =
  (way: Way, to: (now: Names) => unknown): Break =>
  (d) =>
    editedBy(d, way, to)
const less = (way: Way, name: unknown): Break => by(way, (all) => all.filter((one) => one !== name))
const more = (way: Way, name: unknown): Break => by(way, (all) => [...all, name])
const turned = (way: Way): Break => by(way, (all) => all.toReversed())

/** Beside the column that goes, one thing more or one thing else in the definition without it. */
const REFUSED: Readonly<Record<string, Break>> = {
  'the languages of the project': set(['project', 'languages'], ['tr']),
  'a part that was not there': set(['metrics'], {}),
  'a part less': gone(['modules']),
  'what a queue is of': set(['workflows', 'sample_flow', 'record_type'], 'other_record'),

  'the module of the type': set(['record_types', TYPE, 'module'], 'lab'),
  'the name of the type': set(['record_types', TYPE, 'label'], { tr: 'x', en: 'x' }),
  'the places of a group': set(['record_types', TYPE, 'field_groups'], {}),
  'a type more': set(['record_types', 'fresh'], { fields: {} }),
  'a type less': gone(['record_types', 'other_record']),
  'a second field gone': gone([...FIELDS, 'note']),
  'the field of that name of another type gone': gone([
    'record_types',
    'other_record',
    'fields',
    AREA,
  ]),
  'a field more': set([...FIELDS, 'fresh'], { type: 'text' }),
  'another field changed': set([...FIELDS, 'note', 'pattern'], '(a+)+$'),

  'the field in both places': set([...FIELDS, AREA], ENTRY['field']),
  'the field nowhere': gone(ARCHIVE),
  'an empty archive': set(ARCHIVE, {}),
  'an archive that is null': set(ARCHIVE, null),
  'an archive that is a list': set(ARCHIVE, [AREA]),
  'the field in the archive of another type': (d) =>
    set(['record_types', 'other_record', 'archived_fields'], { area: ENTRY })(gone(ARCHIVE)(d)),
  'a second field in the archive': set([...ARCHIVE, 'fresh'], ENTRY),
  'an entry that is null': set(HELD, null),
  'an entry without the field': gone([...HELD, 'field']),
  'an entry with a field that is null': set([...HELD, 'field'], null),
  'an entry without places': gone([...HELD, 'places']),
  'an entry with places that are null': set([...HELD, 'places'], null),
  'an entry without roles': gone([...HELD, 'roles']),
  'an entry with roles that are null': set([...HELD, 'roles'], null),
  'an entry with something more': set([...HELD, 'open'], true),
  'the field held as another type of value': set([...HELD, 'field', 'type'], 'text'),
  'the field held with something more': set([...HELD, 'field', 'custom'], true),
  'the field held with something less': gone([...HELD, 'field', 'required']),

  'another column gone': less([...TABLE, 'columns'], 'note'),
  'a column more': more([...TABLE, 'columns'], 'company'),
  'another order of the columns': turned([...TABLE, 'columns']),
  'a folded group gone': by([...TABLE, 'columns'], (all) =>
    all.filter((one) => typeof one === 'string'),
  ),
  'a folded group that shows something else': set([...TABLE, 'columns', 1, 'summary'], ['note']),
  'no columns at all': gone([...TABLE, 'columns']),
  'columns that are null': set([...TABLE, 'columns'], null),
  'another filter gone': less([...TABLE, 'filters'], 'note'),
  'all filters gone, with another one': gone([...TABLE, 'filters']),
  'filters that are null': set([...TABLE, 'filters'], null),
  'a condition of the table': set([...TABLE, 'where'], { field: 'note', eq: 'x' }),
  'another way of editing': set([...TABLE, 'edit'], 'none'),
  'what the table is sorted by': gone([...TABLE, 'sort']),
  'another kind of view': set([...TABLE, 'type'], 'form'),
  'a table of other records': set([...TABLE, 'record_type'], 'other_record'),
  'a table less': gone(TABLE),
  'a table more': set(['views', 'fresh'], { type: 'grid', record_type: TYPE, columns: ['number'] }),
  'a table that is null': set(TABLE, null),
  'views that are null': set(['views'], null),

  // The same name at the beginning of a path is a field of those records.
  'the column of that name in a table of another type': less([...OTHER, 'columns'], AREA),
  'what is asked of its value there': less([...OTHER, 'columns'], 'area.label'),
  'the filter of that name there': less([...OTHER, 'filters'], AREA),
  'the column of that name in a queue of another type': less(
    ['views', 'other_queue', 'columns'],
    AREA,
  ),
  'the column of that name in an import of another type': gone([
    'imports',
    'other_import',
    'columns',
    'Area',
  ]),

  'a column of an extension gone': less([...TABLE, 'extensions', 0, 'fields'], 'note'),
  'an extension without a field': set([...TABLE, 'extensions', 0, 'fields'], []),
  'an extension of another module': set([...TABLE, 'extensions', 0, 'module'], 'lab'),
  'an extension with something more': set([...TABLE, 'extensions', 0, 'where'], {}),
  'an extension with a filter more': set([...TABLE, 'extensions', 0, 'filters'], ['note']),
  'an extension gone that has another field': set([...TABLE, 'extensions'], []),
  'an extension more': more([...TABLE, 'extensions'], { module: 'sample', fields: ['note'] }),
  'an extension that is null': set([...TABLE, 'extensions', 0], null),
  'no extensions any more': gone([...TABLE, 'extensions']),
  'an extension of a form gone': set([...FORM, 'extensions'], []),

  'another field of a form gone': less([...FORM, 'sections', 1, 'fields'], 'note'),
  'a section without its fields': gone([...FORM, 'sections', 1, 'fields']),
  'the name of a section': gone([...FORM, 'sections', 0, 'label']),
  'a section less': by([...FORM, 'sections'], (all) => all.slice(0, 1)),
  'a section more': more([...FORM, 'sections'], { fields: ['note'] }),
  'another order of the sections': turned([...FORM, 'sections']),
  'a section that is null': set([...FORM, 'sections', 0], null),
  'sections that are null': set([...FORM, 'sections'], null),

  'another column of a queue gone': less(['views', 'sample_queue', 'columns'], 'number'),
  'a queue without columns': gone(['views', 'sample_queue', 'columns']),
  'what is written in a queue': set(['views', 'sample_queue', 'editable'], []),
  // Kept there by the server; it is no list a column is taken out of.
  'the field in a page of details': less(['views', 'sample_detail', 'sections', 0, 'fields'], AREA),
  'the filter of a dashboard': set(['views', 'sample_board', 'filters'], []),

  'another column of an import gone': gone(['imports', 'sample_import', 'columns', 'No']),
  'a column of an import more': set(['imports', 'sample_import', 'columns', 'Fresh'], 'note'),
  'a heading that stands for something else': set(
    ['imports', 'sample_import', 'columns', 'No'],
    'note',
  ),
  'an import with columns that are null': set(['imports', 'sample_import', 'columns'], null),
  'who approves an import': set(['imports', 'sample_import', 'approve_roles'], ['outside_sees']),
  'an import less': gone(['imports', 'sample_import']),
  'an import more': set(['imports', 'fresh'], { record_type: TYPE, columns: {} }),
  'imports that are null': set(['imports'], null),

  'a right of a role': set(['roles', 'outside_sees', 'records', TYPE], ['read', 'delete']),
  'whose records a role sees': set(['roles', 'outside_sees', 'party_scope'], 'all'),
  'the name of a role': set(['roles', 'boss', 'label'], { tr: 'x', en: 'x' }),
  'a role less': gone(['roles', 'outside_sees']),
  'a role more': set(['roles', 'fresh'], outside()),
  'a role that is null': set(['roles', 'outside_sees'], null),
  'roles that are null': set(['roles'], null),
  'another field shown to a role': set(['roles', 'outside_hidden', 'hidden_fields', TYPE], []),
  'another field hidden from a role': set(['roles', 'boss', 'hidden_fields'], { [TYPE]: ['note'] }),
  'another field a role may write': set(
    ['roles', 'inside_reads_only', 'readonly_fields', TYPE],
    [],
  ),
  'the list of another type': set(
    ['roles', 'inside_reads_only', 'readonly_fields', 'other_record'],
    [],
  ),
  'an empty list of another type': set(['roles', 'boss', 'hidden_fields'], { other_record: [] }),
  // None of these shows everything; an empty one shows nothing.
  'a list of visible fields that went with its last name': gone([
    'roles',
    'outside_listed',
    'visible_fields',
    TYPE,
  ]),
  'every list of visible fields of a role': gone(['roles', 'outside_listed', 'visible_fields']),
}

describe('a column that goes into the archive', () => {
  it('goes, out of every kind of place it can stand in', async () => {
    expect(await archived(WHOLE, AWAY)).toEqual(FOUND)
  })

  it('and where others are in the archive already, or an empty one was left there', async () => {
    const before = edited(WHOLE, ARCHIVE, { old: ENTRY })
    const after = edited(AWAY, ARCHIVE, { old: ENTRY, area: ENTRY })
    expect(await archived(before, after)).toEqual(FOUND)
    expect(await archived(edited(WHOLE, ARCHIVE, {}), AWAY)).toEqual(FOUND)
    // the other one is as it was
    for (const old of [undefined, { ...ENTRY, places: [] }])
      expect(await archived(before, edited(after, [...ARCHIVE, 'old'], old))).toEqual([])
    expect(await archived(edited(WHOLE, ARCHIVE, { area: ENTRY }), AWAY)).toEqual([])
    for (const nothing of [null, [], 'x'])
      expect(await archived(edited(WHOLE, ARCHIVE, nothing), AWAY)).toEqual([])
  })

  it('an empty list of filters is the same as none', async () => {
    const way = [...TABLE, 'filters']
    const before = edited(WHOLE, way, ['area'])
    expect(await archived(before, edited(AWAY, way, []))).toEqual(FOUND)
    expect(await archived(before, edited(AWAY, way, undefined))).toEqual(FOUND)
    expect(await archived(edited(WHOLE, way, undefined), edited(AWAY, way, undefined))).toEqual(
      FOUND,
    )
    expect(await archived(edited(WHOLE, way, undefined), edited(AWAY, way, []))).toEqual([])
  })

  it('an extension goes with its last field, but not with the filter of another one', async () => {
    const [first, last] = [
      [...TABLE, 'extensions', 0],
      [...TABLE, 'extensions'],
    ]
    const filtered = edited(WHOLE, [...first, 'filters'], ['area', 'note'])
    expect(await archived(filtered, AWAY)).toEqual([])
    const left = editedBy(AWAY, last, (all) => [{ module: 'lab', fields: [] }, ...all])
    expect(await archived(WHOLE, left)).toEqual([])
    const more = edited(WHOLE, [...first, 'where'], {})
    expect(await archived(more, AWAY)).toEqual([])
  })

  it.each(Object.entries(REFUSED))('not with %s', async (_name, broken) => {
    const other = broken(AWAY)
    expect(other).not.toEqual(AWAY)
    expect(await archived(WHOLE, other)).toEqual([])
  })

  it.each([
    'hidden_fields inside_hidden',
    'hidden_fields outside_all_three',
    'readonly_fields outside_all_three',
  ])('a list that is empty stays: %s', async (name) => {
    const [list = '', role = ''] = name.split(' ')
    expect(await archived(WHOLE, edited(AWAY, ['roles', role, list, TYPE], undefined))).toEqual([])
    expect(await archived(WHOLE, edited(AWAY, ['roles', role, list, TYPE], [AREA]))).toEqual([])
  })
})

describe('what the archive says of the roles is worked out here', () => {
  const LISTS = ['hidden_fields', 'readonly_fields', 'visible_fields']
  const lie = (role: string, over: unknown): Promise<unknown> =>
    archived(WHOLE, edited(AWAY, [...HELD, 'roles', role], over))

  it.each(Object.entries(HAD as Record<string, Part & { readonly in: readonly string[] }>))(
    '%s: every single lie is refused',
    async (role, had) => {
      expect(await lie(role, { ...had, sees: had['sees'] !== true })).toEqual([])
      expect(await lie(role, { ...had, listed: had['listed'] !== true })).toEqual([])
      for (const list of LISTS) {
        const others = had.in.filter((one) => one !== list)
        const next = others.length === had.in.length ? [...had.in, list] : others
        expect(await lie(role, { ...had, in: next }), list).toEqual([])
      }
      for (const key of ['sees', 'listed', 'in'])
        for (const nothing of [undefined, null])
          expect(await lie(role, edited(had, [key], nothing)), key).toEqual([])
      expect(await lie(role, { ...had, open: true })).toEqual([])
      expect(await lie(role, null)).toEqual([])
      expect(await lie(role, undefined)).toEqual([])
    },
  )

  it('and of no other role', async () => {
    expect(await lie('fresh', HAD['boss'])).toEqual([])
  })
})

/** What the field may not be, in both definitions alike. */
const KINDS: Readonly<Record<string, Break>> = {
  'a link': set(['type'], 'link'),
  'a table': set(['type'], 'table'),
  'one without a type': gone(['type']),
  'one with a type that is null': set(['type'], null),
  'one that must be filled': set(['required'], true),
  'one that says nothing of whether it must': set(['required'], null),
  'one that says who writes it': set(['editable_by'], []),
  'one with roles of its own': set(['roles'], ['boss']),
}
const ofType = (over: Part): readonly [Part, Part] => {
  const [whole, away] = [WHOLE, AWAY].map((d) => merged(d, ['record_types', TYPE], over))
  return [whole ?? {}, away ?? {}]
}

describe('a column that is not taken away', () => {
  const both = async (whole: Part, away: Part): Promise<void> => {
    expect(await archived(whole, away)).toEqual([])
    expect(await restored(away, whole)).toEqual([])
  }

  it.each(Object.entries(KINDS))('%s', async (_name, kind) => {
    const field = kind(ENTRY['field'] as Part)
    await both(edited(WHOLE, [...FIELDS, AREA], field), edited(AWAY, [...HELD, 'field'], field))
  })
  it.each<[string, Part]>([
    ['one of the number of the record', { key: ['number', AREA] }],
    ['where the number is written otherwise', { key: AREA }],
    ['where the number is null', { key: null }],
    ['the one that says whose the record is', { party_field: AREA }],
    ['where that is written otherwise', { party_field: [AREA] }],
    ['where that is null', { party_field: null }],
  ])('%s', async (_name, over) => {
    await both(...ofType(over))
  })
  it('but in a type without a number and a company, and one that says it need not be filled', async () => {
    const [whole, away] = ofType({}).map((d) =>
      edited(
        edited(d, ['record_types', TYPE, 'key'], undefined),
        ['record_types', TYPE, 'party_field'],
        undefined,
      ),
    )
    expect(await archived(whole, away)).toEqual(FOUND)
    expect(await restored(away, whole)).toEqual(FOUND)
  })
})

describe('a column that comes back', () => {
  it('comes, to every kind of place it stood in, and to fewer of them', async () => {
    expect(await restored(AWAY, WHOLE)).toEqual(FOUND)
    const places: readonly (readonly [Way, unknown])[] = [
      [OTHER, (AWAY['views'] as Part)['other_table']],
      [[...FORM, 'sections', 0, 'fields'], ['number']],
      [['imports'], AWAY['imports']],
    ]
    for (const [way, value] of places)
      expect(await restored(AWAY, edited(WHOLE, way, value))).toEqual(FOUND)
  })

  it('and leaves the others in the archive, and none that is empty', async () => {
    const before = edited(AWAY, ARCHIVE, { old: ENTRY, area: ENTRY })
    expect(await restored(before, edited(WHOLE, ARCHIVE, { old: ENTRY }))).toEqual(FOUND)
    expect(await restored(before, WHOLE)).toEqual([])
    expect(await restored(before, edited(WHOLE, ARCHIVE, { old: null }))).toEqual([])
  })

  it('under another name that fits, and as nothing else', async () => {
    const way = [...FIELDS, AREA]
    const named = (label: unknown): Promise<unknown> =>
      restored(AWAY, edited(WHOLE, [...way, 'label'], label))
    expect(await named({ tr: 'Bölge', en: 'Zone' })).toEqual(FOUND)
    for (const label of [undefined, null, {}, 'Zone', { tr: 'Bölge' }, { tr: 'Bölge', en: '' }])
      expect(await named(label), JSON.stringify(label)).toEqual([])
    for (const over of [{ type: 'text' }, { unit: 'mm' }, { custom: true }])
      expect(await restored(AWAY, merged(WHOLE, way, over))).toEqual([])
    // its own name comes back also when the project has other languages by now
    const [before, after] = [AWAY, WHOLE].map((d) =>
      edited(d, ['project', 'languages'], ['tr', 'de']),
    )
    expect(await restored(before, after)).toEqual(FOUND)
  })

  it.each(Object.entries(REFUSED))('not with %s', async (_name, broken) => {
    expect(await restored(broken(AWAY), WHOLE)).toEqual([])
  })
})

/** One role: what it is today, what the archive says of it, and what it is when the column is back. */
interface Came {
  readonly now: Part
  readonly had?: Part | null
  readonly next: Part
  /** The column was added in the project. */
  readonly custom?: true
  readonly ok: boolean
}
const lists = (list: string, ...fields: readonly string[]): Part => ({ [list]: { [TYPE]: fields } })
const HIDDEN = lists('hidden_fields', AREA)
const READONLY = lists('readonly_fields', AREA)
const NOTE = lists('visible_fields', 'note')
const BOTH = lists('visible_fields', 'note', AREA)
const had = (sees: boolean, listed = false, ...stood: readonly string[]): Part => ({
  ...{ sees, listed, in: stood },
})
const BLIND = { records: {} }

const CAME: Readonly<Record<string, Came>> = {
  'an outside role that saw it': { now: outside(), had: had(true), next: outside(), ok: true },
  'an outside role that did not': { now: outside(), had: had(false), next: outside(), ok: false },
  'and that stays without it': { now: outside(), had: had(false), next: outside(HIDDEN), ok: true },
  'an outside role that was made since': { now: outside(), next: outside(), ok: false },
  'and that stays without the column': { now: outside(), next: outside(HIDDEN), ok: true },
  'one that is null in the archive': { now: outside(), had: null, next: outside(), ok: false },
  'one of which it does not say so': {
    now: outside(),
    had: { in: [] },
    next: outside(),
    ok: false,
  },
  'one of which it says yes in another way': {
    ...{ now: outside(), had: { ...had(true), sees: 'true' }, next: outside(), ok: false },
  },
  'one hidden once more than it was': {
    now: outside(),
    had: had(true),
    next: outside(HIDDEN),
    ok: true,
  },
  'an outside role for any company': {
    ...{ now: inside({ party_kind: 'any' }), next: inside({ party_kind: 'any' }), ok: false },
  },
  'one of a part of the records': {
    ...{ now: inside({ party_scope: 'own' }), next: inside({ party_scope: 'own' }), ok: false },
  },
  'one that does not say of which records it is': {
    ...{
      now: inside({ party_scope: undefined }),
      next: inside({ party_scope: undefined }),
      ok: false,
    },
  },
  'one that does not say who it is for': {
    ...{
      now: inside({ party_kind: undefined }),
      next: inside({ party_kind: undefined }),
      ok: false,
    },
  },
  'an outside role that does not read the records': {
    ...{ now: outside(BLIND), next: outside(BLIND), ok: true },
  },
  'from it a column that was added is hidden': {
    ...{ now: outside(BLIND), next: outside(BLIND), custom: true, ok: false },
  },
  'by name': {
    ...{ now: outside(BLIND), next: outside({ ...BLIND, ...HIDDEN }), custom: true, ok: true },
  },
  'also when it is null in the archive': {
    ...{ now: outside(BLIND), had: null, next: outside(BLIND), custom: true, ok: false },
  },
  'not so one that is in the archive': {
    ...{ now: outside(BLIND), had: had(false), next: outside(BLIND), custom: true, ok: true },
  },
  'a role of the house that was made since': { now: inside(), next: inside(), ok: true },
  'also when the column was added': { now: inside(), next: inside(), custom: true, ok: true },
  'a role of the house that did not read them': {
    now: inside(),
    had: had(false),
    next: inside(),
    ok: true,
  },

  'one it was hidden from by name': {
    ...{ now: inside(), had: had(false, false, 'hidden_fields'), next: inside(), ok: false },
  },
  'which it is again': {
    ...{ now: inside(), had: had(false, false, 'hidden_fields'), next: inside(HIDDEN), ok: true },
  },
  'one that only read it': {
    ...{ now: inside(), had: had(true, false, 'readonly_fields'), next: inside(), ok: false },
  },
  'which only reads it again': {
    ...{
      now: inside(),
      had: had(true, false, 'readonly_fields'),
      next: inside(READONLY),
      ok: true,
    },
  },
  'one that wrote it and now may not': {
    now: inside(),
    had: had(true),
    next: inside(READONLY),
    ok: false,
  },
  'a new one that may not write it': { now: inside(), next: inside(READONLY), ok: false },

  'a list it stood in': {
    ...{
      now: outside(NOTE),
      had: had(true, true, 'visible_fields'),
      next: outside(BOTH),
      ok: true,
    },
  },
  // the engine leaves it out where the field is hidden by what it is worked out from
  'which it need not stand in again': {
    ...{
      now: outside(NOTE),
      had: had(true, true, 'visible_fields'),
      next: outside(NOTE),
      ok: true,
    },
  },
  'a list it did not stand in': {
    ...{ now: inside(NOTE), had: had(false, true), next: inside(BOTH), ok: false },
  },
  'which stays without it': {
    now: inside(NOTE),
    had: had(false, true),
    next: inside(NOTE),
    ok: true,
  },
  'a list a role of the house got since': {
    ...{ now: inside(NOTE), had: had(true, false), next: inside(BOTH), ok: true },
  },
  'and one of a new role of the house': { now: inside(NOTE), next: inside(BOTH), ok: true },
  'a list an outside role got since': {
    ...{ now: outside(NOTE), had: had(true, false), next: outside(BOTH), ok: false },
  },
  'and one of a new outside role': { now: outside(NOTE), next: outside(BOTH), ok: false },
  'a list that is born': {
    ...{
      now: inside(),
      had: had(true, true, 'visible_fields'),
      next: inside(lists('visible_fields', AREA)),
    },
    ok: false,
  },
  'or that is born empty': {
    ...{
      now: inside(),
      had: had(true, true, 'visible_fields'),
      next: inside(lists('visible_fields')),
    },
    ok: false,
  },
  'a list of visible fields that is null': {
    ...{
      now: inside({ visible_fields: { [TYPE]: null } }),
      next: inside(lists('visible_fields', AREA)),
    },
    ok: false,
  },
  'a list that is gone since, for whoever sees it all then': {
    ...{ now: outside(), had: had(true, true, 'visible_fields'), next: outside(), ok: true },
  },

  'another field hidden with it': {
    ...{ now: inside(), next: inside(lists('hidden_fields', 'note', AREA)), ok: false },
  },
  'another field shown with it': {
    ...{ now: inside(lists('hidden_fields', 'note')), next: inside(HIDDEN), ok: false },
  },
  'the same list of another type': {
    now: inside(),
    next: inside({ hidden_fields: { [TYPE]: [AREA], other_record: [AREA] } }),
    ok: false,
  },
  'one right more': {
    now: outside(),
    had: had(true),
    next: outside({ manage_users: true }),
    ok: false,
  },
}

describe('what a role has of a column that came back', () => {
  const ROLES = ['roles']
  it.each(Object.entries(CAME))('%s', async (_name, { now, next, custom, ok, ...was }) => {
    const field = custom === true ? { ...(ENTRY['field'] as Part), custom } : ENTRY['field']
    const roles = 'had' in was ? { one: was.had } : {}
    const before = edited(edited(AWAY, HELD, { ...ENTRY, field, roles }), ROLES, { one: now })
    const after = edited(edited(WHOLE, [...FIELDS, AREA], field), ROLES, { one: next })
    expect(await restored(before, after)).toEqual(ok ? FOUND : [])
  })

  it('a role that is gone since is not asked about', async () => {
    const [before, after] = [AWAY, WHOLE].map((d) =>
      edited(d, ['roles', 'outside_hidden'], undefined),
    )
    expect(await restored(before, after)).toEqual(FOUND)
  })
})

describe('what is no definition', () => {
  it('is refused, and nothing is raised', async () => {
    const bare = { record_types: { [TYPE]: null }, views: { a: null }, imports: null, roles: null }
    const all = [
      undefined,
      {},
      [],
      null,
      'x',
      1,
      { record_types: [] },
      { record_types: null },
      bare,
    ]
    for (const nothing of [...all, plainRole()])
      for (const ask of [archived, restored]) {
        const at = JSON.stringify(nothing)
        expect(await ask(nothing, nothing), at).toEqual([])
        for (const one of [WHOLE, AWAY]) {
          expect(await ask(one, nothing), at).toEqual([])
          expect(await ask(nothing, one), at).toEqual([])
        }
      }
    for (const one of [WHOLE, AWAY]) {
      expect(await archived(one, one)).toEqual([])
      expect(await restored(one, one)).toEqual([])
    }
  })

  it('nor a part of one that is something else', async () => {
    const ways: readonly Way[] = [
      ...[['record_types'], ['record_types', TYPE], FIELDS, [...FIELDS, AREA], ARCHIVE, HELD],
      ...[...['field', 'roles'].map((key) => [...HELD, key]), [...HELD, 'roles', 'outside_sees']],
      ...[['views'], TABLE, OTHER, FORM, ['views', 'sample_queue'], ['workflows']],
      ...[...['columns', 'filters', 'extensions'].map((key) => [...TABLE, key])],
      ...[
        [...TABLE, 'extensions', 0],
        [...TABLE, 'extensions', 0, 'fields'],
      ],
      ...[
        [...FORM, 'sections'],
        [...FORM, 'sections', 0],
        ['imports'],
        ['imports', 'sample_import'],
      ],
      ...[['imports', 'sample_import', 'columns'], ['roles'], ['roles', 'outside_sees']],
    ]
    for (const way of ways)
      for (const other of [null, 7, 'x', [], [null]])
        for (const [whole, away] of [
          [edited(WHOLE, way, other), AWAY],
          [WHOLE, edited(AWAY, way, other)],
        ] as const) {
          const at = `${way.join('.')} ${JSON.stringify(other)}`
          if (JSON.stringify([whole, away]) === JSON.stringify([WHOLE, AWAY])) continue
          expect(await archived(whole, away), at).toEqual([])
          expect(await restored(away, whole), at).toEqual([])
        }
  })
})

describe('app_only_lost', () => {
  const lost = async (before: unknown, after: unknown, own: boolean | null): Promise<unknown> => {
    const { rows } = await owner.query<{ is: unknown }>(
      'select app_only_lost($1, $2, $3, $4) as is',
      [...[json(before), json(after), AREA, own]],
    )
    return rows[0]?.is
  }

  it.each<[string, unknown, unknown, boolean | null, boolean]>([
    ['nothing', ['a', 'b'], ['a', 'b'], true, true],
    ['nothing of nothing', [], [], true, true],
    ['the field', ['a', 'area', 'b'], ['a', 'b'], true, true],
    ['one of two', ['area', 'x.area', 'b'], ['area', 'b'], true, true],
    ['what is asked of its value', ['area.label', 'b'], ['b'], true, true],
    ['past two links', ['x.y[2].area.label', 'b'], ['b'], false, true],
    ['the field of other records', ['a', 'area'], ['a'], false, false],
    ['the same with a value', ['area.label'], [], false, false],
    ['when nobody knows whose', ['area'], [], null, false],
    ['a longer name', ['area_two', 'b'], ['b'], true, false],
    ['a name with it at the end', ['x.my_area'], [], true, false],
    ['a group of that name', ['group:area'], [], true, false],
    ['another order', ['a', 'area', 'b'], ['b', 'a'], true, false],
    ['the order of what leads to it', ['area', 'x.area'], ['x.area', 'area'], true, false],
    ['one more', ['a', 'area'], ['a', 'c'], true, false],
    ['one twice', ['a', 'area'], ['a', 'a'], true, false],
    ['an object', [{ group: 'area' }], [], true, false],
    [
      'an object that changes',
      [{ group: 'g', summary: ['area'] }],
      [{ group: 'g', summary: [] }],
      true,
      false,
    ],
    ['a null', [null], [], true, false],
    ['no list', undefined, [], true, false],
    ['to no list', ['area'], undefined, true, false],
    ['null to null', null, null, true, false],
    ['from an object', { area: 1 }, [], true, false],
  ])('%s', async (_name, before, after, own, is) => {
    expect(await lost(before, after, own)).toBe(is)
  })
})

interface SeenCases {
  readonly type: string
  readonly field: string
  readonly definitions: Readonly<Record<string, Part>>
  readonly cases: readonly {
    readonly id: string
    readonly role: unknown
    readonly sees: boolean
    readonly definition?: string
    /** Left out: that of the file. */
    readonly field?: string
  }[]
}

describe('app_role_sees_field', () => {
  const file = new URL('../../tools/fixtures/field_seen.json', import.meta.url)
  const seen = JSON.parse(readFileSync(file, 'utf8')) as SeenCases
  const ask = async (...values: readonly unknown[]): Promise<unknown> => {
    const { rows } = await owner.query<{ sees: unknown }>(
      'select app_role_sees_field($1, $2, $3, $4) as sees',
      [...values],
    )
    return rows[0]?.sees
  }

  it('answers every row of tools/fixtures/field_seen.json as written', async () => {
    expect(seen.cases.length).toBeGreaterThan(30)
    for (const { id, role, sees, definition = 'whole', field = seen.field } of seen.cases) {
      const at = json(seen.definitions[definition])
      expect(await ask(at, json(role), seen.type, field), id).toBe(sees)
    }
  })

  it('never says neither', async () => {
    const [at, role] = [json(seen.definitions['whole']), json(seen.cases[0]?.role)]
    expect(await ask(at, role, seen.type, seen.field)).toBe(true)
    expect(await ask(null, role, seen.type, seen.field)).toBe(false)
    expect(await ask(at, null, seen.type, seen.field)).toBe(false)
    expect(await ask(at, role, null, seen.field)).toBe(false)
    for (const nothing of ['null', '[]', '"x"', '{"modules": null}', '{"modules": ["jobs"]}'])
      expect(await ask(nothing, role, seen.type, seen.field), nothing).toBe(false)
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
      [Object.keys(ARCHIVE_HELPERS), db.settings.app.user],
    )
    const line = ([name, args]: readonly [string, string]): object => ({
      ...{ name, args, definer: false, volatility: 'i' },
      ...{ config: ['search_path=""'], app: false, pub: false },
    })
    expect(rows).toEqual(Object.entries(ARCHIVE_HELPERS).map(line))
  })
})
