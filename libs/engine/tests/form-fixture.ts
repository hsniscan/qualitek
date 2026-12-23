/**
 * A made-up table of prices with the rule that looks parcels up in it and the form its rows are added in, for the tests
 * of formDefinition. Every text has the name of its field in it, so that a name found in an answer says whose it is.
 */
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { compileAccess, compileRecords, effectiveAccess, formDefinition } from '../src/index.ts'
import type { AccessPerson, FormDefinition } from '../src/index.ts'
import { change, DEFINITION, person, role } from './support.ts'
import { named } from './view-fixture.ts'

const field = (name: string, type: string, more: object = {}): Record<string, object> => ({
  [name]: { type, label: named(name), ...more },
})
const item = (id: string, order: number, more: object = {}): object => ({
  ...{ id, order, label: named(id), short: named(`${id} short`) },
  ...more,
})
const list = (id: string, items: readonly object[]): FixtureOp => ({
  at: ['option_lists', id],
  set: { module: 'jobs', label: named(id), items },
})

export const PRICE = {
  ...{ label: named('price'), module: 'jobs', key: ['price_no'] },
  fields: {
    ...field('price_no', 'sequence', { pattern: 'P-{000}' }),
    ...field('shapes', 'choice', { options: 'shapes', many: true, empty_label: named('all') }),
    ...field('width_min', 'number', { unit: 'in', decimals: 2, min: 0 }),
    ...field('width_max', 'number', { unit: 'in', decimals: 2, min: 0 }),
    ...field('zone', 'choice', { options: 'zones' }),
    ...field('flat', 'number', { unit: '%', min: 0, max: 100, help: named('flat help') }),
    ...field('note', 'long_text'),
    ...field('code', 'text', { pattern: '^[A-Z]+$' }),
    ...field('doc', 'link', { to: 'doc' }),
    ...field('total', 'computed', { formula: { sum: ['flat'] }, unit: '%' }),
  },
  field_groups: {
    rates: {
      ...{ label: named('rates'), repeat_over: 'ways' },
      fields: { ...field('percent', 'number', { unit: '%', min: 0, max: 100 }) },
    },
  },
}

export const PRICE_FORM = {
  ...{ type: 'form', module: 'jobs', label: named('add price'), record_type: 'price' },
  description: named('about price'),
  sections: [
    { label: named('which'), fields: ['shapes', 'width_min', 'width_max', 'zone'] },
    { label: named('how much'), fields: ['flat', 'road.percent', 'air.percent'] },
    { label: named('more ways'), folded: true, fields: ['sea.percent'] },
    { label: named('remarks'), folded: true, fields: ['note', 'code'] },
  ],
  reads_as: {
    parts: [
      { texts: [named('for {shapes}')], empty: named('for everything') },
      {
        texts: [
          named('{width_min} to {width_max}'),
          named('{width_min} up'),
          named('{width_max} down'),
        ],
      },
      { texts: [named('in {zone}')] },
    ],
    values: [
      { texts: [named('flat {flat}')] },
      { group: 'rates', texts: [named('{item} {percent}')] },
    ],
  },
}

export const PRICE_RULE = {
  ...{ id: 'price_rule', module: 'jobs', label: named('price rule'), on: ['create'] },
  record_type: 'parcel',
  lookup: {
    ...{ table: 'price', prefer: 'highest' },
    match: [
      { field: 'shape', in: 'shapes' },
      { field: 'width', from: 'width_min', to: 'width_max' },
      'zone',
    ],
  },
  do: [
    { set: '{method}.fee', to: 'lookup.{method}.percent', row: { '{method}.fee_no': 'price_no' } },
    { set: 'flat_fee', to: 'lookup.flat' },
  ],
}

const PARCEL = {
  ...{ label: named('parcel'), module: 'jobs', key: ['parcel_no'] },
  fields: {
    ...field('parcel_no', 'text'),
    ...field('shape', 'choice', { options: 'shapes' }),
    ...field('width', 'number', { unit: 'in' }),
    ...field('zone', 'choice', { options: 'zones' }),
    ...field('flat_fee', 'number', { unit: '%' }),
  },
  field_groups: {
    fees: {
      ...{ label: named('fees'), repeat_over: 'ways' },
      fields: { ...field('fee', 'number', { unit: '%' }), ...field('fee_no', 'text') },
    },
  },
}

export const RECORDS = { price: ['read', 'create'], parcel: ['read'], doc: ['read'] }

export const BASE: JsonObject = change(
  DEFINITION,
  list('shapes', [item('box', 1), item('tube', 2), item('crate', 3, { active: false })]),
  list('zones', [item('north', 1), item('south', 2)]),
  // written in another order than theirs
  list('ways', [
    item('air', 2),
    item('road', 1),
    item('sea', 3),
    item('mule', 4, { active: false }),
  ]),
  { at: ['record_types', 'price'], set: PRICE },
  { at: ['record_types', 'parcel'], set: PARCEL },
  { at: ['views', 'price_form'], set: PRICE_FORM },
  { at: ['rules'], set: [PRICE_RULE] },
  { at: ['roles', 'clerk'], set: role({ records: RECORDS }) },
  { at: ['roles', 'looker'], set: role({ records: { ...RECORDS, price: ['read'] } }) },
)

/** `lists`: hidden_fields or readonly_fields of the clerk. */
export const clerk = (more: object): FixtureOp => ({
  at: ['roles', 'clerk'],
  set: role({ records: RECORDS, ...more }),
})

export function formOf(
  definition: JsonObject,
  roles: readonly string[] = ['clerk'],
  more: Partial<AccessPerson> = {},
): FormDefinition | null {
  const access = effectiveAccess(compileAccess(definition), person(roles, more))
  return formDefinition(access, compileRecords(definition), 'price')
}

/** For a test that is about what is in it. */
export function given(...asked: Parameters<typeof formOf>): FormDefinition {
  const form = formOf(...asked)
  if (form === null) throw new Error('the person has no such form')
  return form
}
