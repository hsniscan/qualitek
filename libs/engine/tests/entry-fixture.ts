/**
 * A made-up table that is typed into: joints on the parts of plans, with a field of every kind a cell takes or does not
 * take. For the tests of `write` and `create` (decision 0024 §7 S1) and of what a cell can be set to (S4).
 */
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { compileAccess, compileRecords, effectiveAccess, viewDefinition } from '../src/index.ts'
import type { AccessPerson, ViewDefinition } from '../src/index.ts'
import { change, DEFINITION, person, role } from './support.ts'
import { named } from './view-fixture.ts'

const field = (name: string, type: string, more: object = {}): Record<string, object> => ({
  [name]: { type, label: named(name), ...more },
})
const list = (id: string, items: readonly object[]): FixtureOp => ({
  at: ['option_lists', id],
  set: { module: 'jobs', label: named(id), items },
})
const item = (id: string, more: object = {}): object => ({ id, label: named(id), ...more })

const PLAN = {
  ...{ label: named('plan'), module: 'papers', key: ['plan_no'], describe: ['zone', 'keeper'] },
  fields: {
    ...field('plan_no', 'text', { required: true }),
    ...field('zone', 'choice', { options: 'zones' }),
    ...field('keeper', 'party'),
  },
}
const PIECE = {
  ...{ label: named('piece'), module: 'jobs', key: ['plan', 'piece_no'] },
  fields: {
    ...field('plan', 'link', { to: 'plan', required: true }),
    ...field('piece_no', 'text', { required: true }),
  },
}
const HAND = {
  ...{ label: named('hand'), module: 'jobs', key: ['hand_no'], describe: ['nick', 'state'] },
  party_field: 'firm',
  fields: {
    ...field('hand_no', 'text', { required: true }),
    ...field('nick', 'text'),
    ...field('state', 'choice', { options: 'zones' }),
    ...field('firm', 'party'),
  },
}

export const JOINT = {
  ...{ label: named('joint'), module: 'jobs', key: ['plan', 'piece', 'joint_no'] },
  party_field: 'firm',
  party_access: {
    field: 'tester',
    shared: { scopes: ['own'], owner_kinds: ['main_contractor'] },
    assignable: ['third_party'],
  },
  fields: {
    ...field('firm', 'party', { required: true }),
    ...field('tester', 'party'),
    ...field('plan', 'link', { to: 'plan', required: true }),
    ...field('piece', 'link', { to: 'piece' }),
    ...field('joint_no', 'text', { required: true, pattern: '^[A-Z][0-9]+$' }),
    ...field('zone', 'choice', { options: 'zones', default: 'north' }),
    ...field('ways', 'choice', { options: 'zones', many: true }),
    ...field('size', 'number', { unit: 'in', decimals: 3, min: 0.125, max: 60 }),
    ...field('span', 'range', { decimals: 1 }),
    ...field('made_on', 'date', { happened: true }),
    ...field('remarks', 'long_text'),
    ...field('is_spare', 'boolean', { default: false }),
    ...field('spare_of', 'text', {
      required: true,
      visible_when: { field: 'is_spare', is: true },
    }),
    ...field('hands', 'link', { to: 'hand', many: true, max: 2, slots: true, required: true }),
    ...field('gang', 'link', {
      ...{ to: 'hand', many: true, max: 5 },
      through: { ...field('share', 'number') },
    }),
    ...field('helpers', 'link', { to: 'hand', many: true }),
    ...field('boss', 'user'),
    ...field('photo', 'photo'),
    ...field('volume', 'computed', { formula: { op: 'mul', args: ['size', 2] }, unit: 'l' }),
    ...field('serial', 'sequence', { pattern: 'J-{000}' }),
    ...field('grade', 'text', { required: true }),
  },
  field_groups: {
    sides: {
      ...{ label: named('sides'), repeat_over: 'ends' },
      fields: { ...field('heat', 'text'), ...field('metal', 'text') },
    },
  },
}

export const JOINT_VIEW = {
  ...{ type: 'grid', module: 'jobs', label: named('joints'), record_type: 'joint' },
  columns: [
    ...['firm', 'tester', 'plan', 'plan.zone', 'piece', 'joint_no', 'zone', 'ways', 'size'],
    ...['span', 'made_on', 'remarks', 'is_spare', 'spare_of', 'hands[0]', 'hands[1]'],
    ...['hands[1].nick', 'gang', 'helpers', 'boss', 'photo', 'volume', 'serial', 'created_at'],
    'group:sides',
  ],
  edit: 'inline',
  new_row: {
    carry: ['firm', { field: 'plan', with: ['piece', 'size'] }, 'zone', 'left.metal'],
    next: 'joint_no',
  },
} as const

const ALL = { plan: ['read'], piece: ['read'], hand: ['read'] }
export const RECORDS = { ...ALL, joint: ['read', 'create', 'update'] }

export const ENTRY: JsonObject = change(
  DEFINITION,
  list('zones', [item('north'), item('south')]),
  list('ends', [item('left'), item('right'), item('old', { active: false })]),
  { at: ['record_types', 'plan'], set: PLAN },
  { at: ['record_types', 'piece'], set: PIECE },
  { at: ['record_types', 'hand'], set: HAND },
  { at: ['record_types', 'joint'], set: JOINT },
  { at: ['views', 'joints'], set: JOINT_VIEW },
  { at: ['modules', 'jobs', 'menu'], set: ['joints'] },
  { at: ['roles', 'writer'], set: role({ records: RECORDS }) },
  { at: ['roles', 'own_writer'], set: role({ party_scope: 'own', records: RECORDS }) },
  { at: ['roles', 'helper'], set: role({ party_scope: 'assigned', records: RECORDS }) },
  { at: ['roles', 'opener'], set: role({ records: { ...ALL, joint: ['read', 'create'] } }) },
  { at: ['roles', 'fixer'], set: role({ records: { ...ALL, joint: ['read', 'update'] } }) },
  { at: ['roles', 'looker'], set: role({ records: { ...ALL, joint: ['read'] } }) },
)

/** The writer with some of its fields closed. */
export const writerWith = (more: object): FixtureOp => ({
  at: ['roles', 'writer'],
  set: role({ records: RECORDS, ...more }),
})
export const withJoints = (view: object, ...more: FixtureOp[]): JsonObject =>
  change(ENTRY, { at: ['views', 'joints'], set: { ...JOINT_VIEW, ...view } }, ...more)

/** `isKept`: in a project nothing is written in any more. */
export function jointsOf(
  definition: JsonObject,
  roles: readonly string[] = ['writer'],
  { isKept = false, ...more }: Partial<AccessPerson> & { readonly isKept?: boolean } = {},
): ViewDefinition {
  const access = effectiveAccess(compileAccess(definition), person(roles, more))
  const models = compileRecords(definition)
  const table = viewDefinition(access, 'joints', isKept ? {} : { models })
  if (table === null) throw new Error('the person has no such table')
  return table.view
}
