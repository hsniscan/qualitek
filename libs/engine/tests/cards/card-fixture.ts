/**
 * A made-up type with a field of every kind a card tells apart, the types that point to it, and one `detail` view.
 * Every name says which field it is of.
 */
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { cardOf, compileAccess, compileRecords, effectiveAccess } from '../../src/index.ts'
import type {
  Access,
  AccessPerson,
  CardBox,
  CardDefinition,
  CardTab,
  CellWrite,
} from '../../src/index.ts'
import type { Runs } from '../../src/access/readiness.ts'
import { change, person, role } from '../support.ts'
import { BASE, named } from '../view-fixture.ts'

const f = (name: string, type: string, more: object = {}): Record<string, object> => ({
  [name]: { type, label: named(name), ...more },
})
const link = (name: string, to: string, more: object = {}): Record<string, object> =>
  f(name, 'link', { to, ...more })
const items = (...ids: string[]): object[] =>
  // the order of the list is not that of the ids
  ids.map((id, n) => ({ id, label: named(id), order: ids.length - n }))
const list = (id: string, ...ids: string[]): FixtureOp => ({
  at: ['option_lists', id],
  set: { module: 'jobs', label: named(id), items: items(...ids) },
})
const type = (id: string, key: readonly string[], more: object): FixtureOp => ({
  at: ['record_types', id],
  set: { module: 'jobs', label: named(id), ...(key.length === 0 ? {} : { key }), ...more },
})
const NIGHT = named('night')

export const ASSET = {
  party_field: 'keeper',
  fields: {
    ...f('asset_no', 'text', { required: true }),
    ...link('job', 'job'),
    ...f('keeper', 'party'),
    ...f('note', 'text'),
    ...f('mass', 'number', { unit: 'kg' }),
    ...f('shade', 'choice', { options: 'moods' }),
    ...f('day', 'date', { empty_label: named('any day') }),
    ...f('image', 'photo'),
    ...f('total', 'computed', { formula: { op: 'mul', args: ['mass', 2] } }),
    ...link('doc', 'doc'),
    ...link('twin', 'asset'),
    ...link('places', 'person', {
      ...{ many: true, max: 3, slots: true },
      slot_labels: [
        { group: NIGHT, label: named('first') },
        { group: NIGHT, label: named('second') },
        { label: named('alone') },
      ],
    }),
    ...link('helpers', 'person', { many: true, through: f('hours', 'number', { unit: 'h' }) }),
    ...f('reason', 'text', { visible_when: { field: 'shade', is: 'sad' } }),
    ...f('log', 'table', {
      rows: { over: 'small' },
      columns: { ...f('point', 'text'), ...f('scan', 'file') },
    }),
    ...f('extra', 'text', { custom: true }),
    ...f('bonus', 'choice', { options: 'paces', custom: true }),
  },
  field_groups: {
    ends: {
      ...{ label: named('ends'), repeat_over: 'small' },
      fields: {
        ...f('grade', 'text'),
        ...f('batch', 'text'),
        ...f('deep', 'text', { only_for: ['s1'] }),
      },
    },
    trials: {
      ...{ label: named('trials'), repeat_over: 'large' },
      fields: {
        ...f('rate', 'number', { unit: '%', editable_by: ['boss'] }),
        ...f('by_rule', 'text', { editable_by: [] }),
        ...f('outcome', 'rollup', { from: 'letter.about', aggregate: 'count' }),
      },
    },
  },
}

export const ASSET_CARD = {
  ...{ type: 'detail', module: 'jobs', label: named('asset card'), record_type: 'asset' },
  header: ['asset_no', 'job', 'mass', 'total', 'doc.title'],
  sections: [
    { label: named('Where'), fields: ['job', 'keeper'] },
    { label: named('Made'), fields: ['day', 'places', 'doc.title', 'total'] },
    { label: named('Stuff'), fields: ['group:ends'] },
    { label: named('Tests'), fields: ['group:trials', 'mass'] },
    { label: named('Papers'), fields: ['letter.about', 'letter.copied'] },
    { label: named('Pieces'), fields: ['piece.asset', 'helpers'] },
  ],
  extensions: [{ module: 'site', fields: ['shade'] }],
}

const ALL = Object.fromEntries(
  ['asset', 'piece', 'letter', 'slip', 'job', 'person', 'doc'].map((id) => [id, ['read']]),
)

export const readsAll = (more: object = {}): FixtureOp => ({
  at: ['roles', 'reader'],
  set: role({ records: ALL, ...more }),
})
export const hidingFields = (fields: Readonly<Record<string, readonly string[]>>): FixtureOp =>
  readsAll({ hidden_fields: fields })

/** Without a `detail` view. */
export const PLAIN: JsonObject = change(
  BASE,
  list('small', 's1', 's2'),
  list('large', 't1', 't2', 't3', 't4', 't5'),
  type('asset', ['job', 'asset_no'], ASSET),
  type('piece', ['asset', 'piece_no'], {
    fields: { ...link('asset', 'asset'), ...f('piece_no', 'text'), ...f('length', 'number') },
  }),
  type('letter', ['letter_no'], {
    describe: ['subject'],
    fields: {
      ...f('letter_no', 'text'),
      ...f('subject', 'text'),
      ...link('about', 'asset', { many: true }),
      ...link('copied', 'asset'),
    },
  }),
  // no number, no table
  type('slip', [], {
    fields: { ...link('of', 'asset'), ...link('by', 'person'), ...f('text', 'text') },
  }),
  {
    at: ['views', 'asset_table'],
    set: {
      ...{ type: 'grid', module: 'jobs', label: named('assets'), record_type: 'asset' },
      columns: [
        'asset_no',
        'keeper',
        'shade',
        'job.note',
        'total',
        'mass',
        'extra',
        't1.by_rule',
        'image',
      ],
    },
  },
  // by its id it would be the first, and it is in no menu
  {
    at: ['views', 'a_table'],
    set: {
      ...{ type: 'grid', module: 'jobs', label: named('other assets'), record_type: 'asset' },
      columns: ['note', 'day'],
    },
  },
  { at: ['modules', 'jobs', 'menu'], set: ['job_table', 'asset_table'] },
  readsAll(),
)
export const CARDS: JsonObject = change(PLAIN, { at: ['views', 'asset_card'], set: ASSET_CARD })

export const accessTo = (
  definition: JsonObject,
  roles: readonly string[] = ['reader'],
  more: Partial<AccessPerson> = {},
): Access => effectiveAccess(compileAccess(definition), person(roles, more))

/** For a test that is about what is on it. */
export function card(definition: JsonObject, id = 'asset', runs?: Runs): CardDefinition {
  const found = cardOf(accessTo(definition), id, runs === undefined ? {} : { runs })
  if (found === null) throw new Error(`no card of ${id}`)
  return found
}

/** The same as it is written on. */
export function typedCard(
  definition: JsonObject,
  { id = 'asset', roles }: { readonly id?: string; readonly roles?: readonly string[] } = {},
): CardDefinition {
  const found = cardOf(accessTo(definition, roles), id, { models: compileRecords(definition) })
  if (found === null) throw new Error(`no card of ${id}`)
  return found
}

export const tabOf = (one: CardDefinition, id: string): CardTab | undefined =>
  one.tabs.find((tab) => tab.id === id)

export function boxOf<K extends CardBox['kind']>(
  one: CardDefinition,
  kind: K,
  id: string,
): Extract<CardBox, { kind: K }> {
  const found = one.tabs.flatMap(({ boxes }) => boxes).find((box) => box.id === id)
  if (found?.kind !== kind) throw new Error(`no box ${id} of the kind ${kind}`)
  return found as Extract<CardBox, { kind: K }>
}

/** What stands in a box, as a line: the paths of its fields, the cells of its rows. */
export function inBox(box: CardBox): readonly string[] {
  switch (box.kind) {
    case 'group':
      return box.rows.flatMap(({ item, without = [] }) =>
        box.columns
          .filter(({ path }) => !without.includes(path))
          .map(({ path }) => `${item}.${path}`),
      )
    case 'rows':
      return [box.field]
    case 'linked':
      return [`${box.type}.${box.field}`]
    case 'history':
      return []
    default:
      return box.fields.map(({ path }) => path)
  }
}

/** Every value on the card, box after box; the links tab names links a second time and is left out. */
export const cellsOn = ({ tabs }: CardDefinition): readonly string[] =>
  tabs
    .filter(({ id }) => id !== 'links')
    .flatMap(({ boxes }) => boxes.filter(({ kind }) => kind !== 'linked').flatMap(inBox))

const lastOf = (path: string): string => path.split('.').at(-1) ?? ''
/** The place a request writes, as a view calls it: 'note', 'crew[0]', 'k1.reason'. */
export const placeOf = ({ field, item, slot }: CellWrite): string =>
  item === undefined
    ? `${field}${slot === undefined ? '' : `[${String(slot)}]`}`
    : `${item}.${lastOf(field)}`

const without = (all: object, name: string): object =>
  Object.fromEntries(Object.entries(all).filter(([own]) => own !== name))
/** What a table says of a cell, but for the record that can be opened from it: that is not for a card. */
export const ofTable = (write: object): object => without(write, 'opens')

const WRITTEN_IN = ['facts', 'places', 'links', 'group']
/** What the card says is written on it, box after box: where it stands, and what it takes there. */
export const writesOn = ({ tabs }: CardDefinition): readonly (readonly [string, CellWrite])[] =>
  tabs
    .flatMap(({ boxes }) => boxes)
    .filter(({ id }) => id !== 'own_links')
    .flatMap((box) => {
      if (box.kind === 'group')
        return box.rows.flatMap(({ item, without = [] }) =>
          box.columns.flatMap(({ path, write }) =>
            write === undefined || without.includes(path)
              ? []
              : [[`${item}.${path}`, { ...write, item }] as const],
          ),
        )
      if (box.kind !== 'facts' && box.kind !== 'places' && box.kind !== 'links') return []
      return box.fields.flatMap(({ path, write }) =>
        write === undefined ? [] : [[path, write] as const],
      )
    })

/** The card without what `writesOn` finds: nowhere else does it say that something is written. */
export function unwritten(card: CardDefinition): unknown {
  const bare = (field: object): object => without(field, 'write')
  return {
    ...card,
    tabs: card.tabs.map((tab) => ({
      ...tab,
      boxes: tab.boxes.map((box) => {
        if (!WRITTEN_IN.includes(box.kind) || box.id === 'own_links') return box
        if (box.kind === 'group') return { ...box, columns: box.columns.map(bare) }
        return 'fields' in box ? { ...box, fields: box.fields.map(bare) } : box
      }),
    })),
  }
}

/** The same with every object written from its last key to its first. */
export function turned(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(turned)
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(
    Object.entries(value)
      .reverse()
      .map(([key, inner]) => [key, turned(inner)]),
  )
}
