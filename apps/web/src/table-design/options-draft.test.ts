import { describe, expect, it } from 'vitest'
import {
  askedOf,
  carriedOptions,
  isNothing,
  isOpenIn,
  NO_CHANGE,
  turned,
  withName,
  wrongInOptions,
  type ListOption,
} from './options-draft.ts'
import { OPTIONS } from './test-design.ts'

// Other options for a list before they are asked for (decision 0031, 6b-4).

const { items } = OPTIONS
const [north, south, east] = items as [ListOption, ListOption, ListOption]
const nameOf = ({ label }: ListOption): string => label['tr'] ?? ''
const added = (...names: string[]): { id: string; name: string }[] =>
  names.map((name, i) => ({ id: `box-${String(i)}`, name }))

describe('the draft of a list', () => {
  it('has no change left once what was changed is as it was', () => {
    const renamed = withName(NO_CHANGE, south, 'Liman', nameOf)
    expect(askedOf(renamed, items, nameOf).names).toEqual([{ option: 'south', label: 'Liman' }])
    expect(withName(renamed, south, 'Güney', nameOf)).toEqual(NO_CHANGE)
    expect(turned(turned(NO_CHANGE, south), south)).toEqual(NO_CHANGE)
    expect(turned(turned(NO_CHANGE, east), east)).toEqual(NO_CHANGE)
    // Spaces around it are not another name.
    const spaced = withName(NO_CHANGE, south, ' Güney ', nameOf)
    expect(isNothing(askedOf(spaced, items, nameOf))).toBe(true)
  })

  it('gives one that is turned off its own name back', () => {
    const draft = turned(withName(NO_CHANGE, south, 'Liman', nameOf), south)
    expect(draft).toEqual({ ...NO_CHANGE, closed: ['south'] })
    expect(isOpenIn(draft, south)).toBe(false)
    expect(isOpenIn(turned(draft, east), east)).toBe(true)
  })

  it('sends the boxes that are written in, and the rest in the order of the list', () => {
    const draft = { names: {}, added: added(' Batı ', '', 'Orta'), closed: ['south', 'north'] }
    expect(askedOf({ ...draft, opened: ['east'] }, items, nameOf)).toEqual({
      ...{ names: [], added: ['Batı', 'Orta'], closed: ['north', 'south'], opened: ['east'] },
    })
  })

  it('says what is wrong, and beside which row', () => {
    const wrong = (part: Partial<typeof NO_CHANGE>, limit = 200): unknown =>
      wrongInOptions({ ...NO_CHANGE, ...part }, { items, limit })
    expect(wrong({ names: { south: ' ' } })).toEqual({ rule: 'empty', option: 'south' })
    expect(wrong({ added: added('a'.repeat(61)) })).toEqual({ rule: 'long', option: 'box-0' })
    const all = { closed: ['north', 'south'] }
    expect(wrong(all)).toEqual({ rule: 'last', option: null })
    expect(wrong({ ...all, added: added('Batı') })).toBeNull()
    expect(wrong({ ...all, opened: ['east'] })).toBeNull()
    expect(wrong({ added: added('Batı') }, 3)).toEqual({ rule: 'full', option: null })
    // A full list stops nothing but another option.
    expect(wrong({ closed: ['south'] }, 2)).toBeNull()
  })

  it('is carried over to the list as it is by now, and says what goes', () => {
    const draft = {
      ...{ names: { north: 'Dağ', south: 'Liman' }, added: added('Batı') },
      ...{ closed: [], opened: ['east'] },
    }
    const other = [north, { ...south, isOpen: false }, { ...east, isOpen: true }]
    const next = carriedOptions(draft, items, other, nameOf)
    expect(next.lost).toEqual(['Güney'])
    // Somebody else has turned it on: nothing is left to do.
    expect(next.draft).toEqual({ ...draft, names: { north: 'Dağ' }, opened: [] })
    expect(carriedOptions(draft, items, [north, south], nameOf).lost).toEqual(['Doğu'])
    expect(carriedOptions(draft, items, items, nameOf)).toEqual({ draft, lost: [] })
  })
})
