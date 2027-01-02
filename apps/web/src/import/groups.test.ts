import { expect, it } from 'vitest'
import { groupOf, numberText, type Answer } from './groups.ts'

type Cell = Answer<'differs'>['cells'][number]
const cell = (path: string, wasEmpty = false): Cell => ({
  ...{ path, now: wasEmpty ? null : { value: 'x' }, next: { value: 'y' }, wasEmpty },
  ...{ changedSince: false, approval: null },
})
const base: Answer<'differs'> = {
  ...{ row: 1, is: 'differs', id: 'a', version: 1, key: 'T1', formerKey: null, party: 'owner-1' },
  ...{ links: {}, texts: {}, many: [], kept: [], doubts: [], locked: [] },
  cells: [cell('name')],
}
const groupWith = (change: Partial<Answer<'differs'>>): string =>
  groupOf({ ...base, ...change }, 'owner')

it('what the file gives to another company is a group of its own, whatever else differs', () => {
  expect(groupWith({})).toBe('differs')
  expect(groupWith({ cells: [cell('name'), cell('owner')] })).toBe('elsewhere')
  expect(groupWith({ cells: [cell('owner')], formerKey: 'T0' })).toBe('elsewhere')
  // The server does not say that it is whose the record is.
  expect(groupOf({ ...base, cells: [cell('owner')] }, undefined)).toBe('differs')
})
it('also where the company is closed to the person', () => {
  expect(groupWith({ locked: ['owner'] })).toBe('elsewhere')
  expect(groupWith({ locked: ['height'] })).toBe('differs')
})
it('also where its name fits several others', () => {
  const ids = ['owner-2', 'owner-3']
  expect(groupWith({ many: [{ path: 'owner', text: 'North', ids }] })).toBe('elsewhere')
  expect(groupWith({ many: [{ path: 'seed', text: 'North', ids }] })).toBe('differs')
})
it('a record of no company is like any other', () => {
  expect(groupWith({ party: null, cells: [cell('name'), cell('owner', true)] })).toBe('differs')
})

it('reads a stored number as the server shows it, and leaves out a company, of which only the key stands there', () => {
  expect(numberText('ISO-1|SP-1|W1')).toBe('ISO-1 / SP-1 / W1')
  expect(numberText('ISO-1||W1')).toBe('ISO-1 / W1')
  expect(numberText(String.raw`A\|B|\@C|@party-1`)).toBe('A|B / @C')
})
