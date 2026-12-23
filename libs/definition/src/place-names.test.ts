// The names of the places of a link with slots: written ones in one or two lines, and the field with a number.
import { describe, expect, it } from 'vitest'
import { placeNames } from './place-names.ts'

const field = { type: 'link', label: { tr: 'Ekip', en: 'Crew' }, many: true, max: 2, slots: true }
const label = { tr: '1. kişi', en: 'Person 1' }

describe('placeNames', () => {
  it('a name under a group has two lines, and one line that tells both', () => {
    const [first] = placeNames({
      ...field,
      slot_labels: [{ group: { tr: 'Gece', en: 'Night' }, label }, { label }],
    })
    expect(first).toEqual({
      group: { tr: 'Gece', en: 'Night' },
      label,
      full: { tr: 'Gece, 1. kişi', en: 'Night, Person 1' },
    })
  })

  it('a name without a group is the same in both forms', () => {
    const [, second] = placeNames({
      ...field,
      slot_labels: [{ group: { tr: 'Gece', en: 'Night' }, label }, { label }],
    })
    expect(second).toEqual({ group: null, label, full: label })
  })

  it('without written names: the field and a number from 1, one for each place', () => {
    expect(placeNames(field).map((name) => name.full)).toEqual([
      { tr: 'Ekip 1', en: 'Crew 1' },
      { tr: 'Ekip 2', en: 'Crew 2' },
    ])
  })

  it('a field without places has no names of places', () => {
    expect(placeNames({ ...field, slots: false })).toEqual([])
    expect(placeNames({ type: 'text', label })).toEqual([])
  })

  it('a language the group does not have is not made up', () => {
    const [name] = placeNames({ ...field, slot_labels: [{ group: { tr: 'Gece' }, label }] })
    expect(name?.full).toEqual({ tr: 'Gece, 1. kişi', en: 'Person 1' })
  })
})
