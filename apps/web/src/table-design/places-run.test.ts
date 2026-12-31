import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiError } from '../api/contract.ts'
import { isKept, kindOf, typedIn } from './design-state.ts'
import { removable, withPlaceName, type PlacesDraft, type TextOf } from './places-draft.ts'
import { no, PLACED, PLACE_ITEMS, placesPage, yes } from './test-design.ts'
import { at, opened, settle, world, type World } from './test-run.ts'

// The places of a link, and a column in a group, without their looks (decision 0031, 6b-5).

const textOf: TextOf = (label) => label?.['tr'] ?? ''
const newOne = (part: Partial<PlacesDraft['added'][number]>): PlacesDraft['added'][number] => ({
  ...{ id: 'new', group: '', label: 'Usta 3', after: null },
  ...part,
})
const add =
  (...added: PlacesDraft['added'][number][]) =>
  (draft: PlacesDraft): PlacesDraft => ({ ...draft, added })
const type =
  (n: number, part: 'group' | 'label', text: string) =>
  (draft: PlacesDraft): PlacesDraft => {
    const item = PLACE_ITEMS[n]
    if (item === undefined) throw new Error('no such place')
    return withPlaceName(draft, item, part, text, textOf)
  }

async function atPlaces(which = 'crew[1]'): Promise<World> {
  const own = world('load', [], PLACED)
  await opened(own)
  own.run.show(which)
  await settle()
  return own
}

describe('the places of a link', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('opens one page from any of them, and asks for it by the field', async () => {
    const { run, columns } = await atPlaces('crew[2]')
    expect(run.seen().stage).toBe('places')
    expect(columns.at(-1)).toEqual({ baseVersionId: 'version-1', field: 'crew' })
    expect(kindOf(run.seen())).toBe('places')
  })

  it('sends only the box that was changed, by the number of the place', async () => {
    const { run, placed } = await atPlaces()
    run.writePlaces(type(0, 'group', 'Sabah'))
    run.writePlaces(type(1, 'label', 'Usta 9'))
    // Typed back to what it was: no change any more.
    run.writePlaces(type(2, 'label', 'X'))
    run.writePlaces(type(2, 'label', 'Usta 1'))
    run.next()
    await settle()
    expect(placed).toMatchObject([
      {
        field: 'crew',
        names: [
          { place: 0, group: 'Sabah' },
          { place: 1, label: 'Usta 9' },
        ],
        ...{ added: [], removesLast: false, confirmed: false },
      },
    ])
    expect(placed[0]?.names[0]).not.toHaveProperty('label')
    expect(run.seen().stage).toBe('effect')
    run.agree()
    await settle()
    expect(placed[1]).toEqual({ ...placed[0], confirmed: true })
    expect(run.seen()).toMatchObject({
      stage: 'list',
      done: { was: 'places_changed', kind: 'places', label: { tr: 'Ekip' } },
      places: null,
    })
  })

  it('puts a new one beside the last of its heading in the table, or beside the last of all', async () => {
    const { run, placed } = await atPlaces()
    run.writePlaces(
      add(
        newOne({ id: 'a', group: 'gece' }),
        newOne({ id: 'b', group: 'Akşam' }),
        newOne({ id: 'c', group: 'Gece', label: 'Usta 4', after: 'load' }),
      ),
    )
    run.next()
    await settle()
    expect(placed[0]?.added).toEqual([
      { group: 'gece', label: 'Usta 3', after: 'crew[2]' },
      { group: 'Akşam', label: 'Usta 3', after: 'crew[1]' },
      { group: 'Gece', label: 'Usta 4', after: 'load' },
    ])
    run.agree()
    await settle()
    // The table shows them: each has the next number, wherever it stands.
    expect(run.seen().added).toEqual(['crew[3]', 'crew[4]', 'crew[5]'])
    run.undo(run.seen().design?.undo?.patchId ?? '')
    await settle()
    expect(run.seen()).toMatchObject({ done: { was: 'undone' }, added: [] })
  })

  it('says what is wrong beside its box, and sends nothing', async () => {
    const { run, placed } = await atPlaces()
    run.next()
    expect(at({ run } as World).said).toEqual({ is: 'place', rule: 'same' })
    run.writePlaces(type(1, 'label', ' '))
    run.next()
    expect(run.seen().said).toEqual({ is: 'place', row: '1', part: 'label', rule: 'empty' })
    expect(placed).toEqual([])
  })

  it('says a taken name at the box the server means', async () => {
    const own = await atPlaces()
    const error: ApiError = {
      ...{ code: 'column_name_taken', fields: [], retryAfterSeconds: null },
      takenAt: 'names.0.label',
    }
    own.placings.push({ ok: false, error })
    own.run.writePlaces(type(1, 'label', 'Usta 1'))
    own.run.next()
    await settle()
    expect(own.run.seen()).toMatchObject({
      stage: 'places',
      said: { is: 'place', rule: 'taken', row: '1', part: 'label' },
    })
    expect(typedIn(own.run.seen())).toBe('Usta 1')
  })

  it('keeps the last one that was written meanwhile, reads the page anew and keeps the names', async () => {
    const own = await atPlaces()
    own.run.writePlaces((draft) => ({ ...type(0, 'group', 'Sabah')(draft), removed: 2 }))
    own.run.next()
    await settle()
    expect(own.placed[0]).toMatchObject({ removesLast: true })
    own.placings.push(no('place_in_use'))
    const written = PLACE_ITEMS.map((one) => ({ ...one, isWritten: true }))
    own.pages.push(yes(placesPage(written)))
    own.run.agree()
    await settle()
    const { stage, said, places, column } = own.run.seen()
    expect(stage).toBe('places')
    expect(said).toMatchObject({ is: 'refused', error: { code: 'place_in_use' } })
    expect(places?.draft).toMatchObject({ removed: null, names: { 0: { group: 'Sabah' } } })
    expect(column?.page?.places?.items.at(-1)?.isWritten).toBe(true)
  })

  it('does not name another place when the last one went and what is known is older', async () => {
    const own = await atPlaces()
    own.run.writePlaces(type(2, 'label', 'Usta 7'))
    own.placings.push(no('definition_changed'))
    own.pages.push(yes(placesPage(PLACE_ITEMS.slice(0, 2))))
    own.run.next()
    await settle()
    expect(own.run.seen()).toMatchObject({
      stage: 'places',
      said: { is: 'place_lost', names: ['Gece, Usta 1'] },
    })
    expect(own.placed).toHaveLength(1)
  })

  it('does not touch a place that came under the number of another meanwhile', async () => {
    const own = await atPlaces()
    own.run.writePlaces((draft) => ({ ...type(0, 'label', 'Usta 7')(draft), removed: 2 }))
    own.placings.push(no('definition_changed'))
    const name = { tr: 'Tamir, Usta 9', en: 'Repair, Hand 9' }
    const other = PLACE_ITEMS.map((one) => (one.place === 2 ? { ...one, name } : one))
    own.pages.push(yes(placesPage(other)))
    own.run.next()
    await settle()
    const { stage, said, places } = own.run.seen()
    expect({ stage, said }).toEqual({
      stage: 'places',
      said: { is: 'place_lost', names: ['Gece, Usta 1'] },
    })
    expect(places?.draft).toMatchObject({ removed: null, names: { 0: { label: 'Usta 7' } } })
    expect(own.placed).toHaveLength(1)
  })

  it('does not go without a question once something was changed', async () => {
    const { run } = await atPlaces()
    expect(isKept(run.seen())).toBe(false)
    run.writePlaces((draft) => ({ ...draft, removed: 2 }))
    expect(isKept(run.seen())).toBe(true)
  })

  it('lets only the last one go, and only if nothing was ever written there', () => {
    expect(removable(PLACE_ITEMS)?.place).toBe(2)
    expect(removable(PLACE_ITEMS.slice(0, 2))).toBeNull()
    expect(removable(PLACE_ITEMS.map((one) => ({ ...one, isWritten: true })))).toBeNull()
    expect(removable(PLACE_ITEMS.slice(2))).toBeNull()
  })
})

describe('a column in a group', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('goes from the heading to the form, and asks the group without a place', async () => {
    const { run, grouped, added } = await atPlaces('group:parts')
    expect(run.seen().stage).toBe('column')
    run.beginInGroup()
    run.write({ label: 'Belge', type: 'text' })
    run.next()
    await settle()
    expect(grouped).toMatchObject([
      { group: 'parts', column: { label: 'Belge', type: 'text' }, confirmed: false },
    ])
    expect(grouped[0]?.column).not.toHaveProperty('after')
    run.openTo('d', 'see')
    run.agree()
    await settle()
    expect(grouped[1]).toMatchObject({ confirmed: true, open: [{ role: 'd', may: 'see' }] })
    expect(added).toEqual([])
    expect(run.seen()).toMatchObject({ stage: 'list', group: null, done: { was: 'added' } })
    expect(run.seen().added).toEqual(['parts.field_0a1b2c3d4e5f'])
  })

  it('goes back to the heading', async () => {
    const { run } = await atPlaces('group:parts')
    run.beginInGroup()
    run.back()
    expect(run.seen()).toMatchObject({ stage: 'column', column: { of: { place: 'group:parts' } } })
  })
})
