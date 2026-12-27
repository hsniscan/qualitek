// A column of each type is a column like any other (decision 0031, K4): it is drawn, filtered, sorted and written by what
// the table says of it, in a row that is there and in a new one. The words of the answer are written by hand.
import { describe, expect, it } from 'vitest'
import {
  checkCreate,
  checkWrite,
  clockAt,
  compileRecords,
  viewDefinition,
} from '../../src/index.ts'
import type { NewColumn } from '../../src/index.ts'
import { RECORDS } from '../entry-fixture.ts'
import { change, role, US } from '../support.ts'
import { named } from '../view-fixture.ts'
import { accessOf, added, FIELD, JOINTS, LIST } from './support.ts'

const base = change(JOINTS, {
  at: ['roles', 'house'],
  set: role({ label: named('house'), party_kind: 'main_contractor', records: RECORDS }),
})
const [JOINT, PLAN, HAND] = [
  '00000000-0000-4000-8000-0000000000aa',
  '00000000-0000-4000-8000-0000000000bb',
  '00000000-0000-4000-8000-0000000000cc',
]

interface Case {
  readonly asked: Partial<NewColumn>
  readonly type: string
  readonly column?: object
  readonly write: object
  readonly good: unknown
  readonly bad: unknown
}
const CASES: Readonly<Record<string, Case>> = {
  text: { asked: { type: 'text' }, type: 'text', write: { max: 500 }, good: 'red', bad: 5 },
  'a number with a unit': {
    asked: { type: 'number', unit: 'mm', decimals: 1 },
    ...{ type: 'number', column: { unit: 'mm' }, write: { decimals: 1 }, good: 4.5, bad: 4.55 },
  },
  'a number': { asked: { type: 'number' }, type: 'number', write: {}, good: 1.25, bad: 'x' },
  'a date': {
    asked: { type: 'date' },
    ...{ type: 'date', write: {}, good: '2026-12-26', bad: '26.12.2026' },
  },
  'the day of something done': {
    asked: { type: 'date', happened: true },
    ...{ type: 'date', write: { happened: true }, good: '2026-12-26', bad: 'soon' },
  },
  'one of a list of the project': {
    asked: { type: 'choice', list: 'zones' },
    ...{ type: 'choice', column: { list: 'zones' }, write: {}, good: 'south', bad: 'option_1' },
  },
  'one of its own list': {
    asked: { type: 'choice', options: ['Day', 'Night'] },
    ...{ type: 'choice', column: { list: LIST }, write: {}, good: 'option_2', bad: 'option_3' },
  },
  // a table is sorted by no person, as those of the packages are not
  'a person': {
    asked: { type: 'user' },
    ...{ type: 'user', column: { sort: undefined }, write: {}, good: HAND, bad: 'somebody' },
  },
  // the record is still that of its own company: no `owner`, no `shares`
  'a party': { asked: { type: 'party' }, type: 'party', write: {}, good: US, bad: 'us' },
  'yes or no': { asked: { type: 'boolean' }, type: 'boolean', write: {}, good: false, bad: 'no' },
}

describe.each(Object.entries(CASES))('%s', (_name, { asked, type, column, write, good, bad }) => {
  const { definition } = added(base, asked)
  const models = compileRecords(definition)
  const access = accessOf(definition, 'house')

  it('is a column of the table, right of the one that was named', () => {
    const view = viewDefinition(access, 'joints', { models })?.view
    const at = view?.columns.findIndex(({ path }) => path === FIELD) ?? -1
    expect(view?.columns[at - 1]?.path).toBe('zone')
    expect(view?.columns[at]).toEqual({
      path: FIELD,
      label: { tr: 'Paint', en: 'Paint' },
      name: { tr: 'Paint', en: 'Paint' },
      type,
      ...{ sort: true, filter: true, ...column },
      write: { field: FIELD, required: false, ...write },
    })
    expect(view?.filters).toEqual(['zone', FIELD])
  })

  it('takes a value of its kind and no other, in a new record too', () => {
    const model = models.types.get('joint')
    if (model === undefined) throw new Error('no joints')
    const whole = {
      ...{ firm: US, plan: { id: PLAN }, joint_no: 'A1', grade: 'x' },
      hands: { set: [{ slot: 0, id: HAND }] },
    }
    const clock = clockAt(new Date('2026-12-26T09:00:00Z'), 'Europe/Istanbul')
    const now = {
      data: {},
      visibleLinks: Object.fromEntries(
        ['plan', 'piece', 'hands', 'gang', 'helpers'].map((name) => [name, new Map()]),
      ),
      allRows: {},
    }
    const refusals = (value: unknown, isNew: boolean): unknown => {
      const checked = checkWrite({
        ...{ model, id: JOINT, now: isNew ? null : now, sees: () => true, clock },
        raw: isNew ? { ...whole, [FIELD]: value } : { [FIELD]: value },
      })
      return checked.ok ? [] : checked.errors.map(({ path }) => path)
    }
    for (const isNew of [true, false]) {
      expect(refusals(good, isNew)).toEqual([])
      expect(refusals(bad, isNew)).toEqual([FIELD])
      // nobody has to fill it in, and what was written can be emptied
      expect(refusals(null, isNew)).toEqual([])
    }
    expect(checkCreate(access, 'joint', { firm: US, [FIELD]: good }).ok).toBe(true)
  })
})
