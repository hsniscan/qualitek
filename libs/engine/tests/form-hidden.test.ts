// What is closed to a person is not told by the form either (decision 0023, N10): the answer is the one of a form that
// was never written with the closed field. The other form of each case is written by hand.
import { describe, expect, it } from 'vitest'
import type { FixtureOp } from '@qualitek/definition/testing'
import { BASE, clerk, given, PRICE_FORM, PRICE_RULE, RECORDS } from './form-fixture.ts'
import { change } from './support.ts'

const without = (...gone: string[]): object[] =>
  PRICE_FORM.sections
    .map((section) => ({ ...section, fields: section.fields.filter((one) => !gone.includes(one)) }))
    .filter(({ fields }) => fields.length > 0)
const written = (sections: object[], more: object = {}): FixtureOp => ({
  at: ['views', 'price_form'],
  set: { ...PRICE_FORM, sections, ...more },
})
const rule = (match: readonly unknown[], actions = PRICE_RULE.do): FixtureOp => ({
  at: ['rules'],
  set: [{ ...PRICE_RULE, lookup: { ...PRICE_RULE.lookup, match }, do: actions }],
})
const NOT_SAID = { reads_as: undefined }
const { match } = PRICE_RULE.lookup

interface Case {
  readonly closed: string
  /** The definition as it would be written if the field did not exist. */
  readonly other: readonly FixtureOp[]
  /** With the comparison of rows gone. */
  readonly compares: boolean
  /** Names that must be nowhere in the answer. */
  readonly names: readonly string[]
}

const CASES: Readonly<Record<string, Case>> = {
  'a criterion with a list only it uses': {
    ...{ closed: 'shapes', compares: false, names: ['shapes', 'box', 'for everything', 'all en'] },
    other: [written(without('shapes'), NOT_SAID), rule(match.slice(1))],
  },
  'one end of a range': {
    ...{ closed: 'width_max', compares: false, names: ['width_max', 'width en'] },
    other: [written(without('width_max'), NOT_SAID), rule([match[0], match[2]])],
  },
  'a value the rule takes': {
    ...{ closed: 'flat', compares: true, names: ['flat'] },
    other: [written(without('flat'), NOT_SAID), rule(match, PRICE_RULE.do.slice(0, 1))],
  },
  'a group': {
    ...{ closed: 'rates', compares: true, names: ['rates', 'percent', 'road', 'more ways'] },
    other: [
      written(without('road.percent', 'air.percent', 'sea.percent'), NOT_SAID),
      rule(match, PRICE_RULE.do.slice(1)),
    ],
  },
  'a field nothing else reads': {
    ...{ closed: 'note', compares: true, names: ['note'] },
    other: [written(without('note'))],
  },
}

describe.each(['hidden_fields', 'readonly_fields'])('a field in %s', (list) => {
  it.each(Object.entries(CASES))('%s', (_name, { closed, other, compares, names }) => {
    const answer = given(change(BASE, clerk({ [list]: { price: [closed] } })))
    const never = given(change(BASE, ...other))
    // the comparison goes as a whole: with a criterion missing it would name rows that have nothing in common
    const expected = compares ? never : { ...never, lookups: [] }
    expect(JSON.stringify(answer)).toBe(JSON.stringify(expected))
    const text = JSON.stringify(answer)
    expect(names.filter((name) => text.includes(name))).toEqual([])
  })
})

it('looks for names that are there when all is open', () => {
  const open = JSON.stringify(given(BASE))
  const names = Object.values(CASES).flatMap((one) => one.names)
  expect(names.filter((name) => !open.includes(name))).toEqual([])
})

describe('what is measured on another kind of record', () => {
  const lowerEnd = { tr: 'width_min tr', en: 'width_min en' }

  it('is not named to somebody who does not see it there; the check stays', () => {
    const closed = clerk({ hidden_fields: { parcel: ['width'] } })
    const answer = given(change(BASE, closed))
    expect(answer.ranges).toEqual([{ label: lowerEnd, from: 'width_min', to: 'width_max' }])
    const gone = change(BASE, { at: ['record_types', 'parcel', 'fields', 'width'], remove: true })
    expect(answer).toEqual(given(gone))
  })

  it('nor to somebody who reads no such record', () => {
    const { price, doc } = RECORDS
    const answer = given(change(BASE, clerk({ records: { price, doc } })))
    expect(answer.ranges.map(({ label }) => label)).toEqual([lowerEnd])
    expect(JSON.stringify(answer)).not.toContain('parcel')
  })
})

it('a needed field that is hidden does not take the form away: that would tell of it', () => {
  const needed: FixtureOp = {
    at: ['record_types', 'price', 'fields', 'secret'],
    set: { type: 'number', label: { tr: 'secret', en: 'secret' }, required: true },
  }
  const answer = given(change(BASE, needed, clerk({ hidden_fields: { price: ['secret'] } })))
  expect(answer).toEqual(given(BASE))
})
