// Who may replace what stands in a field (decision 0034 §7), and that a rule writes over no text (§4a).
import { describe, expect, it } from 'vitest'
import { compileAccess, effectiveAccess } from '../src/index.ts'
import { decidedWith, mayReplace } from '../src/access/replace.ts'
import { isUnderText } from '../src/records/write/fill-turns.ts'
import { f } from './records/made-up.ts'
import { change, role } from './support.ts'
import { WRITE_DEFINITION } from './db/write-world.ts'

const records = { sheet: ['read', 'update'] }
const compiled = compileAccess(
  change(
    WRITE_DEFINITION,
    {
      at: ['record_types', 'sheet'],
      set: {
        ...{ label: { tr: 'x', en: 'x' }, module: 'jobs' },
        fields: { day: f('date'), seal: f('date', { replace_by: ['main'] }) },
        field_groups: {
          tests: {
            ...{ label: { tr: 'x', en: 'x' }, repeat_over: 'sides' },
            fields: { paper: f('text', { replace_by: ['main'] }), share: f('number') },
          },
        },
      },
    },
    { at: ['roles', 'main'], set: role({ records }) },
    { at: ['roles', 'sub'], set: role({ records }) },
  ),
)
const may = (path: string, roleKeys: readonly string[], accountOwner = false): boolean => {
  const person = { isMember: roleKeys.length > 0, accountOwner, partyId: null, people: 'none' }
  return mayReplace(effectiveAccess(compiled, { ...person, roleKeys } as never), 'sheet', path)
}

describe('replace_by', () => {
  it('names the roles; the owner of the account writes by a role too', () => {
    expect(may('seal', ['main'])).toBe(true)
    // the two roles give the same rights, so one of the permits is left out: the role still counts
    expect(may('seal', ['main', 'sub'])).toBe(true)
    expect(may('seal', ['sub'])).toBe(false)
    expect(may('seal', ['sub'], true)).toBe(false)
  })
  it('holds for a field of a group, and for no other of the group', () => {
    expect(may('tests.paper', ['main'])).toBe(true)
    expect(may('tests.paper', ['sub'])).toBe(false)
    expect(may('tests.share', ['sub'])).toBe(true)
  })
  it('without it everything is as it was', () => {
    expect(may('day', ['sub'])).toBe(true)
  })
})

describe('decided_together', () => {
  const seal = f('date', { replace_by: ['main'] })
  const type = {
    ...{ label: { tr: 'x', en: 'x' }, module: 'jobs' },
    fields: { day: f('date'), seal, mark: seal, sign: seal, stamp: seal, alone: seal },
  }
  const grouped = compileAccess(
    change(WRITE_DEFINITION, {
      at: ['record_types', 'sheet'],
      set: {
        ...type,
        decided_together: [
          ['seal', 'mark', 'sign'],
          ['stamp', 'day'],
        ],
      },
    }),
  )

  it('says the whole group of a field, as it is written', () => {
    expect(decidedWith(grouped, 'sheet', 'mark')).toEqual(['seal', 'mark', 'sign'])
    expect(decidedWith(grouped, 'sheet', 'day')).toEqual(['stamp', 'day'])
  })
  it('a field of no group is decided by itself', () => {
    expect(decidedWith(grouped, 'sheet', 'alone')).toEqual(['alone'])
    expect(decidedWith(grouped, 'sheet', 'tests.paper')).toEqual(['tests.paper'])
    expect(decidedWith(grouped, 'nothing', 'seal')).toEqual(['seal'])
    expect(decidedWith(compiled, 'sheet', 'seal')).toEqual(['seal'])
  })
})

it('a rule finds the text in a field and in a group', () => {
  const pair = (place: object): never => ({ parts: [{ place }] }) as never
  const data = { $text: { day: 'A', 'k1.share': 'B' } }
  expect(isUnderText(pair({ at: 'field', field: 'day' }), data)).toBe(true)
  expect(isUnderText(pair({ at: 'field', field: 'seal' }), data)).toBe(false)
  const share = { at: 'group', field: 'tests', groupItem: 'k1', part: 'share' }
  expect(isUnderText(pair(share), data)).toBe(true)
  expect(isUnderText(pair({ ...share, groupItem: 'k2' }), data)).toBe(false)
})
