// What the linked record gives to a new row (decision 0024 §5.1): the definition says which field comes from which, and
// the page is told so only of what the person sees there and may write here. To anybody else the table is the one of a
// definition that never said it.
import { describe, expect, it } from 'vitest'
import { validateDefinition } from '@qualitek/definition'
import { ENTRY, JOINT_VIEW, jointsOf, RECORDS, withJoints, writerWith } from './entry-fixture.ts'
import { change, role } from './support.ts'

const carry = (...also: readonly unknown[]): object => ({
  new_row: { ...JOINT_VIEW.new_row, carry: ['firm', { field: 'plan', with: ['piece', ...also] }] },
})
const GIVEN = withJoints(carry({ field: 'zone', from: 'zone' }))
/** As it would be written were the plan to give nothing. */
const ALONG = withJoints(carry('zone'))
const plans = (definition: typeof GIVEN, roles?: readonly string[]): unknown =>
  jointsOf(definition, roles).create?.carry.find(({ path }) => path === 'plan')

it('is said of the link it comes with', () => {
  expect(validateDefinition(GIVEN)).toEqual(validateDefinition(ALONG))
  expect(plans(GIVEN)).toEqual({
    ...{ path: 'plan', with: ['piece', 'zone'] },
    gives: [{ path: 'zone', from: 'zone' }],
  })
  expect(plans(GIVEN, ['opener'])).toEqual(plans(GIVEN))
  // a definition from before says nothing of it, and neither does its table
  expect(plans(ALONG)).toEqual({ path: 'plan', with: ['piece', 'zone'] })
})

describe('is the table of a definition that never said it', () => {
  it('to whoever does not see the field of the linked record', () => {
    const closed = writerWith({ hidden_fields: { plan: ['zone'] } })
    const answer = JSON.stringify(jointsOf(change(GIVEN, closed)))
    expect(answer).toBe(JSON.stringify(jointsOf(change(ALONG, closed))))
    expect(answer).not.toContain('gives')
  })

  it('to whoever sees the linked record only by its number', () => {
    const at = ['roles', 'writer']
    const set = role({ modules: ['jobs', 'site'], records: { ...RECORDS, plan: [] } })
    expect(JSON.stringify(jointsOf(change(GIVEN, { at, set })))).toBe(
      JSON.stringify(jointsOf(change(ALONG, { at, set }))),
    )
  })

  it.each(['hidden_fields', 'readonly_fields'])(
    'to whoever has the field of the row in %s',
    (list) => {
      const closed = writerWith({ [list]: { joint: ['zone'] } })
      const none = withJoints(carry())
      expect(plans(change(GIVEN, closed))).toEqual({ path: 'plan', with: ['piece'] })
      expect(jointsOf(change(GIVEN, closed))).toEqual(jointsOf(change(none, closed)))
    },
  )
})

it('is not said where a rule writes the field: a value of the row would be the person’s', () => {
  expect(plans(change(ENTRY))).not.toHaveProperty('gives')
})
