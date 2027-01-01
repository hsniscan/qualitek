// What an approval of a doubtful value holds for (decision 0034 §4c). The digests are stored in the records of every
// project: when one of them changes here, every approval there is falls.
import { expect, it } from 'vitest'
import { compileRecords } from '../../src/index.ts'
import { copyOf, digestOf, isApproved, withOk } from '../../src/records/model/approvals.ts'
import type { Doubt } from '../../src/records/model/types.ts'
import { change } from '../support.ts'
import { f, RECORDS } from './made-up.ts'

const label = { tr: 'x', en: 'x' }
const doubtOf = (rule: object, most = 60): Doubt => {
  const set = {
    ...{ id: 'weighs', module: 'jobs', label, message: label, record_type: 'thing' },
    ...{ on: ['create', 'update'], else: 'warn' },
    ...{ check: { field: 'heavy', lte: 'settings.most' }, when: { field: 'heavy', is_not: null } },
    ...rule,
  }
  const definition = change(
    RECORDS,
    { at: ['record_types', 'thing', 'fields', 'heavy'], set: f('number') },
    { at: ['record_types', 'thing', 'fields', 'light'], set: f('number') },
    { at: ['project', 'settings', 'most'], set: { label, type: 'number', value: most } },
    { at: ['rules'], set: [set] },
  )
  const [doubt] = compileRecords(definition).doubts.get('thing') ?? []
  if (doubt === undefined) throw new Error('no doubt')
  return doubt
}

it('falls with the condition or its limit, and not with what the rule is called', () => {
  const doubt = doubtOf({})
  const data = withOk({ heavy: 99 }, doubt.key, copyOf({ heavy: 99 }, doubt))
  expect(isApproved(data, doubt)).toBe(true)
  expect(
    isApproved(data, doubtOf({ label: { tr: 'y', en: 'y' }, message: { tr: 'z', en: 'z' } })),
  ).toBe(true)
  // the order of the keys says nothing
  expect(isApproved(data, doubtOf({ check: { lte: 'settings.most', field: 'heavy' } }))).toBe(true)
  expect(isApproved(data, doubtOf({}, 48))).toBe(false)
  expect(isApproved(data, doubtOf({ check: { field: 'heavy', lt: 'settings.most' } }))).toBe(false)
  expect(isApproved(data, doubtOf({ check: { field: 'heavy', lte: 'this.light' } }))).toBe(false)
  expect(isApproved({ ...data, heavy: 98 }, doubt)).toBe(false)
  expect(withOk(data, doubt.key, null)).toEqual({ heavy: 99 })
})

it('is kept under the same digest from one version of the program to the next', () => {
  expect(doubtOf({}).digest).toBe('be48a7d44d6d9c9b')
  expect(digestOf({ op: 'gt', path: 'a', as: 'date', to: [{ is: 'today' }] })).toBe(
    '3ec8976159387848',
  )
})

it('reads no name that every object has', () => {
  expect(isApproved({ $ok: {} }, { ...doubtOf({}), key: 'constructor' })).toBe(false)
})
