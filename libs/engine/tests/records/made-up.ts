/**
 * Made-up record types for the tests of the record model: 'thing' has a field of every type, 'part' and 'box' stand in
 * its key. They go into the made-up definition of the access tests, which the validator accepts. No id of a real
 * package is used (rule 1).
 */
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { checkWrite, clockAt, compileRecords, settleWrite } from '../../src/index.ts'
import type {
  CheckedWrite,
  CompiledRecords,
  FieldError,
  LinkNow,
  RecordModel,
  RecordNow,
  WriteRequest,
  OpenWrite,
  Question,
  Settled,
  SettledWrite,
  WriteAnswers,
} from '../../src/index.ts'
import { change, DEFINITION } from '../support.ts'

const label = { tr: 'x', en: 'x' }
export const f = (type: string, more: object = {}): object => ({ type, label, ...more })

const option = (id: string, order: number, active = true): object => ({ id, label, order, active })
const COLOURS = {
  module: 'jobs',
  label,
  items: [option('blue', 2), option('red', 1), option('old', 3, false)],
}
const SIDES = { module: 'jobs', label, items: [option('left', 1), option('right', 2)] }

const THING = {
  label,
  module: 'jobs',
  key: ['box', 'part', 'mark'],
  key_history: true,
  party_field: 'maker',
  fields: {
    box: f('link', { to: 'box' }),
    part: f('link', { to: 'part' }),
    mark: f('text', { required: true }),
    remark: f('long_text'),
    code: f('text', { pattern: '^[A-ZÇĞİÖŞÜ]{2,4}-\\d+$' }),
    weight: f('number', { min: 0, max: 100, decimals: 2 }),
    any_number: f('number'),
    day: f('date'),
    moment: f('datetime'),
    sure: f('boolean', { default: false }),
    colour: f('choice', { options: 'colours' }),
    colours: f('choice', { options: 'colours', many: true }),
    maker: f('party'),
    by: f('user', { roles: ['boss'] }),
    picture: f('photo'),
    span: f('range', { decimals: 1 }),
    size: f('text', { default: 'medium' }),
    reason: f('text', { required: true, visible_when: { field: 'sure', is: true } }),
    counted: f('computed', { formula: { op: 'mul', args: ['weight', 2] } }),
    late_reason: f('text', { required: true, visible_when: { field: 'counted', gt: 5 } }),
    thing_seq: f('sequence', { pattern: 'T-{000}' }),
    plan: f('drawing'),
    friends: f('link', { to: 'person', many: true, max: 3 }),
    crew: f('link', {
      to: 'person',
      many: true,
      through: {
        hours: f('number', { required: true, min: 0 }),
        shade: f('choice', { options: 'colours' }),
        note: f('text', { default: 'none' }),
      },
    }),
    places: f('link', { to: 'person', many: true, max: 4, slots: true }),
    twin: f('link', { to: 'thing' }),
    readings: f('table', {
      rows: 'free',
      columns: {
        point: f('text', { required: true }),
        value: f('number', { decimals: 1 }),
        unit: f('text', { default: 'mm' }),
        who: f('user'),
      },
    }),
    limits: f('table', { rows: { over: 'sides' }, columns: { top: f('number') } }),
  },
  field_groups: {
    ends: {
      label,
      repeat_over: 'sides',
      fields: {
        heat: f('text'),
        shade: f('choice', { options: 'colours' }),
        only_left: f('number', { only_for: ['left'] }),
        why: f('text', { visible_when: { field: 'heat', is: 'bad' } }),
      },
    },
  },
}

const BOX = {
  label,
  module: 'jobs',
  key: ['box_no'],
  fields: { box_no: f('text', { required: true }) },
}
const PART = {
  label,
  module: 'jobs',
  key: ['box', 'part_no'],
  fields: { box: f('link', { to: 'box' }), part_no: f('text', { required: true }) },
}

const SETTING = { label, module: 'jobs', type: 'number', value: 5 }

/** What makes the types of this file out of the definition of the access tests, or of one made from it. */
export const MADE_UP: readonly FixtureOp[] = [
  { at: ['option_lists', 'colours'], set: COLOURS },
  { at: ['option_lists', 'sides'], set: SIDES },
  { at: ['project', 'settings', 'some_limit'], set: SETTING },
  { at: ['record_types', 'box'], set: BOX },
  { at: ['record_types', 'part'], set: PART },
  { at: ['record_types', 'thing'], set: THING },
]
export const RECORDS: JsonObject = change(DEFINITION, ...MADE_UP)

export const compiled: CompiledRecords = compileRecords(RECORDS)

export function modelOf(type: string, records: CompiledRecords = compiled): RecordModel {
  const model = records.types.get(type)
  if (model === undefined) throw new Error(`no record type ${type}`)
  return model
}
export const thing = modelOf('thing')

/** 'thing' with some fields changed; null: the field goes. */
export const thingWith = (fields: Readonly<Record<string, object | null>>): RecordModel =>
  modelOf(
    'thing',
    compileRecords(
      change(
        RECORDS,
        ...Object.entries(fields).map(([name, set]) => {
          const at = ['record_types', 'thing', 'fields', name]
          return set === null ? { at, remove: true } : { at, set }
        }),
      ),
    ),
  )

/** 'thing' with one place of the definition set to true. */
export const thingWithTrue = (...at: string[]): RecordModel =>
  modelOf(
    'thing',
    compileRecords(change(RECORDS, { at: ['record_types', 'thing', ...at], set: true })),
  )

/** Ids that are nobody's, told apart by their last digits. */
export const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const SELF = id(999)
export const ZONE = 'Europe/Istanbul'
export const CLOCK = clockAt(new Date('2026-12-23T09:00:00Z'), ZONE)

type More = Partial<Omit<WriteRequest, 'raw'>>

export const write = (raw: unknown, more: More = {}): CheckedWrite =>
  checkWrite({ model: thing, id: SELF, now: null, sees: () => true, clock: CLOCK, raw, ...more })

export const create = (values: object, more: More = {}): CheckedWrite =>
  write({ mark: 'M1', ...values }, more)

const NOW = { data: { mark: 'M1', size: 'medium', sure: false } }
const LINKS = ['box', 'part', 'friends', 'crew', 'places', 'twin']
const none = <T>(names: readonly string[]): Record<string, ReadonlyMap<string, T>> =>
  Object.fromEntries(names.map((name) => [name, new Map<string, T>()]))
/** A change of a record that is there; without more said it has no link and no row. */
export function update(
  changes: object,
  { data = NOW.data, visibleLinks = {}, allRows = {} }: Partial<RecordNow> = {},
  more: More = {},
): CheckedWrite {
  const links = { ...none<LinkNow>(LINKS), ...visibleLinks }
  const rows = { ...none<JsonObject>(['readings', 'limits']), ...allRows }
  const now: RecordNow = { data, visibleLinks: links, allRows: rows }
  return write(changes, { now, ...more })
}

/** The answers of a test that says yes or no to any question. */
export const answered = (
  owner: string | null,
  holds: (question: Question) => boolean,
): WriteAnswers => ({
  rights: { ok: true, owner },
  answers: {
    ...{ party: holds, user: holds, link: holds, stands: holds, max: holds, once: holds },
    kept: holds,
  },
})

type Values = Pick<OpenWrite, 'asked' | 'count' | 'questions'> &
  Pick<SettledWrite, 'data' | 'filled' | 'links' | 'tables' | 'missingFiles'>
/** What is written when every question is answered with yes, and what was asked before that. */
export function valuesOf(checked: CheckedWrite, owner: string | null = null): Values {
  if (!checked.ok) throw new Error(`refused: ${JSON.stringify(checked.errors)}`)
  const { asked, count, questions } = checked.open
  const settled = settleWrite(
    checked.open,
    answered(owner, () => true),
  )
  if (!settled.ok) throw new Error(`refused: ${JSON.stringify(settled.errors)}`)
  const { data, filled, links, tables, missingFiles } = settled.write
  return { data, filled, links, tables, missingFiles, asked, count, questions }
}

type Answer = CheckedWrite | Settled
export const errorsOf = (answer: Answer): readonly FieldError[] => (answer.ok ? [] : answer.errors)

/** What the log is told of fields the person does not see. */
export const unseenOf = (checked: Answer): unknown => (checked.ok ? undefined : checked.forLog())

/** 'path[item#index]: code', for short tables. */
export const told = (checked: Answer): string[] =>
  errorsOf(checked).map(({ path, item, index, code }) => {
    const at = `${item ?? ''}${index === undefined ? '' : `#${String(index)}`}`
    return `${path}${at === '' ? '' : `[${at}]`}: ${code}`
  })
