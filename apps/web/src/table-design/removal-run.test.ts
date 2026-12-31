import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiError, ApiResult } from '../api/contract.ts'
import type { AddedColumn, ArchivedColumns, ColumnPage } from '../api/views-client.ts'
import { named } from '../test/fixtures.ts'
import { ARCHIVED, changeOf, isKept, typedIn, type Change } from './design-state.ts'
import { DESIGN, GONE, PLACED, no, OPTIONS, undoOf, yes } from './test-design.ts'
import { at, everywhere, LONG, opened, PAGE, settle, world, type World } from './test-run.ts'

// Taking a column away and bringing it back (decision 0031, "6b-2'nin tarifi", Adım 7 and K31), without their looks:
// they go the one way every change goes. The first part asks the same of all six.

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

const FIELD = 'load'
const archiveOf = (
  columns: ArchivedColumns['columns'],
  baseVersionId = 'version-1',
): ApiResult<ArchivedColumns> => yes({ baseVersionId, columns })
const NEWER = { ...DESIGN, baseVersionId: 'version-9' }
const TAKEN = { ...GONE, isNameTaken: true }

async function onPage(given?: World): Promise<World> {
  const one = await opened(given)
  one.run.show(FIELD)
  await settle()
  return one
}
async function inArchive(given = world('load', [GONE])): Promise<World> {
  const one = await opened(given)
  one.run.showArchived()
  await settle()
  return one
}
const toRemoval = async (given?: World): Promise<World> => {
  const one = await onPage(given)
  one.run.remove()
  await settle()
  return one
}
const toReturn = async (given?: World): Promise<World> => {
  const one = await inArchive(given)
  one.run.bringBack('speed')
  await settle()
  return one
}

interface Sent {
  readonly id: string
  readonly baseVersionId: string
  readonly confirmed: boolean
}
interface Way {
  readonly to: () => Promise<World>
  readonly sent: (one: World) => readonly Sent[]
  /** What the server answers next. */
  readonly answers: (one: World) => ApiResult<never>[]
  readonly work: string
  readonly done: string
}
/** One and the same way for every kind of change. */
const WAYS: Readonly<Record<Change['is'], Way>> = {
  places: {
    to: async () => {
      const one = await opened(world('load', [], PLACED))
      one.run.show('crew[0]')
      await settle()
      one.run.writePlaces((draft) => ({ ...draft, removed: 2 }))
      one.run.next()
      await settle()
      return one
    },
    sent: ({ placed }) => placed,
    answers: ({ placings }) => placings as ApiResult<never>[],
    ...{ work: 'saving_places', done: 'places_changed' },
  },
  options: {
    to: async () => {
      const given = world()
      const page = yes({ ...PAGE, type: 'choice', options: OPTIONS })
      given.pages.push(...Array.from({ length: 9 }, () => page))
      const one = await onPage(given)
      one.run.showOptions()
      one.run.writeOptions((draft) => ({ ...draft, closed: ['south'] }))
      one.run.next()
      await settle()
      return one
    },
    sent: ({ optioned }) => optioned,
    answers: ({ optionings }) => optionings as ApiResult<never>[],
    ...{ work: 'saving_options', done: 'options_changed' },
  },
  add: {
    to: async () => {
      const one = await opened()
      one.run.begin()
      one.run.write({ label: 'Boya', type: 'text' })
      one.run.next()
      await settle()
      return one
    },
    ...{ sent: ({ added }) => added, answers: ({ adds }) => adds as ApiResult<never>[] },
    ...{ work: 'adding', done: 'added' },
  },
  rename: {
    to: async () => {
      const one = await onPage()
      one.run.name('Ağırlık')
      one.run.next()
      await settle()
      return one
    },
    ...{ sent: ({ renamed }) => renamed, answers: ({ renames }) => renames as ApiResult<never>[] },
    ...{ work: 'renaming', done: 'renamed' },
  },
  archive: {
    to: () => toRemoval(),
    ...{
      sent: ({ removed }) => removed,
      answers: ({ archives }) => archives as ApiResult<never>[],
    },
    ...{ work: 'archiving', done: 'archived' },
  },
  restore: {
    to: () => toReturn(),
    ...{
      sent: ({ returned }) => returned,
      answers: ({ restores }) => restores as ApiResult<never>[],
    },
    ...{ work: 'restoring', done: 'restored' },
  },
  arrange: {
    to: async () => {
      const one = await opened()
      one.run.showLayout()
      one.run.arrange({ is: 'move', place: { block: 'built' }, at: 0 })
      one.run.arrange({ is: 'show', paths: ['load'], isShown: false })
      one.run.next()
      await settle()
      return one
    },
    ...{
      sent: ({ arranged }) => arranged,
      answers: ({ arranges }) => arranges as ApiResult<never>[],
    },
    ...{ work: 'arranging', done: 'arranged' },
  },
}
const agreedTo = (sent: readonly Sent[]): readonly boolean[] => sent.map((one) => one.confirmed)

describe.each(Object.entries(WAYS))('every change goes one way: %s', (kind, way) => {
  it('is asked for without an agreement, then done once by the same request (K31)', async () => {
    const one = await way.to()
    expect(at(one)).toEqual({ stage: 'effect', work: null, said: null })
    expect([agreedTo(way.sent(one)), one.changes()]).toEqual([[false], 0])
    one.run.agree()
    one.run.agree()
    expect(one.run.seen().work).toBe(way.work)
    await settle()
    const [asked, agreed, ...more] = way.sent(one)
    expect(more).toEqual([])
    expect(agreed).toEqual({ ...asked, confirmed: true })
    expect(one.run.seen()).toMatchObject({
      ...{ stage: 'list', isUnsettled: false, column: null, returning: null, archive: null },
      done: { was: way.done, kind, patchId: asked?.id },
    })
    expect(changeOf(one.run.seen())).toMatchObject({ is: way.done, undo: { patchId: asked?.id } })
    expect(one.changes()).toBe(1)
  })

  it('is asked for again under the same id after going back', async () => {
    const one = await way.to()
    one.run.back()
    expect(one.run.seen().stage).not.toBe('effect')
    if (kind === 'archive') one.run.remove()
    else if (kind === 'restore') one.run.bringBack('speed')
    else one.run.next()
    await settle()
    const [first, second] = way.sent(one)
    expect(second).toEqual(first)
  })

  it('an answer that is lost twice: nobody knows; pressed again it is the same request (K31)', async () => {
    const one = await way.to()
    way.answers(one).push(no('network_error'), no('network_error'))
    one.run.agree()
    await settle(LONG)
    expect(at(one)).toEqual({
      ...{ stage: 'effect', work: null },
      said: { is: 'unknown', by: way.work },
    })
    expect(isKept(one.run.seen())).toBe(true)
    one.run.back()
    expect(one.run.seen().stage).toBe('effect')
    one.run.agree()
    await settle(LONG)
    const agreed = way.sent(one).filter(({ confirmed }) => confirmed)
    expect([agreed.length, new Set(agreed.map(({ id }) => id)).size]).toEqual([3, 1])
    expect(one.run.seen()).toMatchObject({ stage: 'list', isUnsettled: false })
    expect(one.changes()).toBe(1)
  })

  it('and they let it go: the table and the list are read, for they say what became of it', async () => {
    const one = await way.to()
    way.answers(one).push(no('network_error'), no('network_error'))
    one.run.agree()
    await settle(LONG)
    const before = one.reads()
    one.run.drop()
    await settle()
    expect([one.reads() - before, one.changes()]).toEqual([1, 1])
    expect(one.run.seen()).toMatchObject({ stage: 'list', isUnsettled: false })
  })

  it('somebody else was quicker: the summary is read anew and agreed to by its own version', async () => {
    const one = await way.to()
    way.answers(one).push(no('definition_changed'))
    if (kind !== 'restore')
      one.designs.push(
        yes(kind === 'places' ? { ...PLACED, baseVersionId: NEWER.baseVersionId } : NEWER),
      )
    one.lists.push(archiveOf([GONE], 'version-9'))
    one.run.agree()
    await settle()
    expect(at(one)).toEqual({ stage: 'effect', work: null, said: { is: 'again' } })
    expect(agreedTo(way.sent(one))).toEqual([false, true, false])
    expect(one.changes()).toBe(0)
    one.run.agree()
    await settle()
    expect(way.sent(one).at(-1)).toMatchObject({ baseVersionId: 'version-9', confirmed: true })
    expect(one.run.seen().done?.was).toBe(way.done)
  })

  it('again and again: that is said after a while, and not asked for without end', async () => {
    const one = await way.to()
    one.run.back()
    way.answers(one).push(...Array.from({ length: 9 }, () => no('definition_changed')))
    if (kind === 'archive') one.run.remove()
    else if (kind === 'restore') one.run.bringBack('speed')
    else one.run.next()
    await settle(LONG)
    expect(way.sent(one)).toHaveLength(5)
    expect(at(one)).toMatchObject({
      work: null,
      said: { is: 'refused', error: { code: 'definition_changed' }, of: kind },
    })
  })

  it.each(['asking', 'saving'] as const)(
    'it is somebody else, %s: everything goes',
    async (when) => {
      const one = await way.to()
      if (when === 'asking') {
        one.run.back()
        way.answers(one).push(no('person_changed'))
        if (kind === 'archive') one.run.remove()
        else if (kind === 'restore') one.run.bringBack('speed')
        else one.run.next()
      } else {
        way.answers(one).push(no('person_changed'))
        one.run.agree()
      }
      await settle(LONG)
      expect(one.others()).toBe(1)
      expect(one.run.seen()).toMatchObject({
        ...{ design: null, effect: null, column: null, archive: null, returning: null },
      })
    },
  )

  it('and they may no more: nothing that was read is left, and it stays open what became of it', async () => {
    const one = await way.to()
    way.answers(one).push(no('network_error'), no('forbidden'))
    one.run.agree()
    await settle(LONG)
    expect(one.run.seen()).toMatchObject({
      ...{ isShut: true, isUnsettled: true, design: null, effect: null, archive: null },
    })
  })
})

describe('a column is taken away', () => {
  it('from its page, for the column of that page, and the list is without it at once', async () => {
    const one = await toRemoval()
    expect(one.removed).toMatchObject([{ field: FIELD, baseVersionId: 'version-1' }])
    one.designs.push(new Promise(() => undefined))
    one.run.agree()
    await settle()
    const { design, from } = one.run.seen()
    expect(design?.columns.map(({ field }) => field)).not.toContain(FIELD)
    expect(design?.places.map(({ after }) => after)).not.toContain(FIELD)
    expect([design?.archived, design?.baseVersionId, from]).toEqual([1, 'version-2', null])
    expect(changeOf(one.run.seen())).toMatchObject({ is: 'archived', label: named('Yük') })
  })

  it('cannot be asked for from anywhere else, nor of a column whose name does not change', async () => {
    const one = await opened()
    one.run.remove()
    one.run.show('group:parts')
    one.run.remove()
    one.run.takeAway(FIELD)
    await settle()
    expect(one.removed).toEqual([])
  })

  it('"Vazgeç" finds the name that was typed before, and the summary does not lose it', async () => {
    const one = await onPage()
    one.run.name('Ağırlık')
    one.run.remove()
    await settle()
    expect([typedIn(one.run.seen()), isKept(one.run.seen())]).toEqual(['Ağırlık', true])
    one.run.back()
    expect(one.run.seen()).toMatchObject({ stage: 'column', column: { name: 'Ağırlık' } })
    expect(agreedTo(one.removed)).toEqual([false])
  })

  it('it is in use by now: its page says what keeps it', async () => {
    const one = await onPage()
    const keptBy = [{ kind: 'rule', labels: [named('Kural')] }] as const
    const error: ApiError = { code: 'column_not_removable', fields: [], retryAfterSeconds: null }
    one.archives.push({ ok: false, error: { ...error, keptBy } })
    one.run.remove()
    await settle()
    expect(one.run.seen()).toMatchObject({
      ...{ stage: 'column', said: { of: 'archive', error: { code: 'column_not_removable' } } },
      column: { page: { filled: 312, removal: { isAllowed: false, places: keptBy } } },
    })
  })

  it('it is gone meanwhile: they are led back to the list, and that is said', async () => {
    const one = await toRemoval()
    one.archives.push(no('definition_changed'))
    const columns = DESIGN.columns.filter(({ field }) => field !== FIELD)
    one.designs.push(yes({ ...NEWER, columns }))
    one.run.agree()
    await settle()
    expect(at(one)).toEqual({ stage: 'list', work: null, said: { is: 'gone' } })
    expect(agreedTo(one.removed)).toEqual([false, true])
  })

  it('one that was added here is not led to any more', async () => {
    const one = await WAYS.add.to()
    one.run.agree()
    await settle()
    const added = one.run.seen().added[0] ?? ''
    const place = { field: added, place: added, label: everywhere('Boya'), isCustom: true } as const
    one.designs.push(yes({ ...DESIGN, columns: [...DESIGN.columns, place] }))
    one.run.renewed()
    one.run.renewed()
    await settle()
    one.run.takeAway(added)
    await settle()
    one.run.agree()
    await settle()
    expect(one.run.seen()).toMatchObject({ added: [], done: { was: 'archived', field: added } })
  })
})

describe('from the list, for one that was added and is written in', () => {
  const USED = {
    ...DESIGN,
    columns: [
      ...DESIGN.columns,
      { field: 'field_1', place: 'field_1', label: named('Boya'), isCustom: true as const },
    ],
    undo: undoOf('patch-1', true),
  }

  it('its place is told beside the change; not where it can be taken back, nor of an old package', async () => {
    const told = async (design: typeof USED): Promise<string | null | undefined> => {
      const one = world()
      one.designs.push(yes(design))
      return changeOf((await opened(one)).run.seen())?.remove
    }
    expect(await told(USED)).toBe('field_1')
    expect(await told({ ...USED, undo: undoOf('patch-1') })).toBeNull()
    expect(await told({ ...USED, isOutdated: true })).toBeNull()
    expect(await told({ ...USED, undo: undoOf('patch-1', true, 'Başka') })).toBeNull()
  })

  it('its page is there at once, then the summary, with the count that comes after it', async () => {
    const one = world()
    one.designs.push(yes(USED))
    await opened(one)
    let answer: (page: ApiResult<ColumnPage>) => void = () => undefined
    one.pages.push(new Promise((resolve) => (answer = resolve)))
    one.run.takeAway('field_1')
    expect(at(one)).toMatchObject({ stage: 'column', work: 'asking' })
    await settle()
    const { turn, column } = one.run.seen()
    expect([one.run.seen().stage, column?.isReading, one.columns.length]).toEqual([
      ...['effect', true, 1],
    ])
    answer(yes({ ...PAGE, field: 'field_1' }))
    await settle()
    expect(one.run.seen()).toMatchObject({ stage: 'effect', turn, column: { page: PAGE_OF } })
    one.run.back()
    expect(one.run.seen()).toMatchObject({ stage: 'column', from: 'field_1' })
  })
  const PAGE_OF = { filled: 312, field: 'field_1' }

  it('the count that was refused on the way is read once the summary is there', async () => {
    const one = world()
    one.designs.push(yes(USED))
    await opened(one)
    one.pages.push(no('network_error'))
    one.run.takeAway('field_1')
    await settle()
    expect(one.columns).toHaveLength(2)
    expect(one.run.seen()).toMatchObject({ stage: 'effect', column: { page: PAGE_OF } })
  })
})

describe('the columns that were taken away', () => {
  it('are read once somebody looks, and the page is there before', async () => {
    const one = await opened(world('load', [GONE]))
    expect([one.archiveReads(), one.run.seen().design?.archived]).toEqual([0, 1])
    one.run.showArchived()
    expect(one.run.seen()).toMatchObject({ stage: 'archived', archive: { isReading: true } })
    await settle()
    expect(one.run.seen().archive?.list?.columns).toEqual([GONE])
    one.run.drop()
    expect(one.run.seen()).toMatchObject({ stage: 'list', archive: null, from: ARCHIVED })
    await settle()
    expect(one.reads()).toBe(1)
  })

  it('that could not be read are read again', async () => {
    const one = world('load', [GONE])
    one.lists.push(no('network_error'))
    await inArchive(one)
    expect(one.run.seen().archive).toMatchObject({ list: null, unread: { code: 'network_error' } })
    one.run.readArchived()
    await settle()
    expect(one.run.seen().archive).toMatchObject({ list: { columns: [GONE] }, unread: null })
  })

  it('come after they were left: nothing of it is shown', async () => {
    const one = world('load', [GONE])
    let answer: (list: ApiResult<ArchivedColumns>) => void = () => undefined
    one.lists.push(new Promise((resolve) => (answer = resolve)))
    await inArchive(one)
    one.run.drop()
    answer(archiveOf([GONE]))
    await settle()
    expect(one.run.seen()).toMatchObject({ stage: 'list', archive: null })
  })

  it('are read anew with the table; and that of the columns too, once they are back there', async () => {
    const one = await inArchive()
    one.lists.push(archiveOf([], 'version-9'))
    one.designs.push(no('network_error'))
    one.run.renewed()
    await settle()
    expect(one.run.seen().archive?.list?.columns).toEqual([])
    const before = one.reads()
    one.run.drop()
    await settle()
    expect(one.reads()).toBe(before + 1)
  })

  it.each(['forbidden', 'not_found'] as const)('%s: everything goes', async (code) => {
    const one = world('load', [GONE])
    one.lists.push(no(code))
    await inArchive(one)
    expect(one.run.seen()).toMatchObject({ isShut: true, design: null, archive: null })
  })

  it('and it is somebody else: the panel goes', async () => {
    const one = world('load', [GONE])
    one.lists.push(no('person_changed'))
    await inArchive(one)
    expect(one.others()).toBe(1)
  })
})

describe('a column comes back', () => {
  it('by the version of the list it was chosen from, under its own name', async () => {
    const one = world('load', [GONE])
    one.lists.push(archiveOf([GONE], 'version-5'))
    await toReturn(one)
    const [asked] = one.returned
    expect(asked).toEqual({
      ...{ id: asked?.id, field: 'speed', baseVersionId: 'version-5', confirmed: false },
    })
    one.run.agree()
    await settle()
    expect(changeOf(one.run.seen())).toMatchObject({ is: 'restored', label: named('Hız') })
    expect(one.run.seen().design?.archived).toBe(0)
  })

  it('whose name is taken: another one is asked for first, and nothing is sent before that', async () => {
    const one = await toReturn(world('load', [TAKEN]))
    expect(one.run.seen()).toMatchObject({ stage: 'name', returning: { name: 'Hız' } })
    expect([one.returned, isKept(one.run.seen())]).toEqual([[], false])
    one.run.name(' Hız 2 ')
    expect([typedIn(one.run.seen()), isKept(one.run.seen())]).toEqual(['Hız 2', true])
    one.run.next()
    await settle()
    expect(one.returned).toMatchObject([{ field: 'speed', label: 'Hız 2', confirmed: false }])
    one.run.back()
    expect(one.run.seen()).toMatchObject({ stage: 'name', returning: { name: ' Hız 2 ' } })
    one.run.next()
    await settle()
    one.run.agree()
    await settle()
    expect(new Set(one.returned.map(({ id }) => id)).size).toBe(1)
    expect(changeOf(one.run.seen())).toMatchObject({ is: 'restored', label: everywhere('Hız 2') })
  })

  it('and "Vazgeç" there leads back to the list it was chosen from', async () => {
    const one = await toReturn(world('load', [TAKEN]))
    one.run.back()
    expect(one.run.seen()).toMatchObject({ stage: 'archived', from: 'speed', returning: null })
  })

  it('an empty name is wrong at its box; its own is asked for, as it may be free again', async () => {
    const one = await toReturn(world('load', [TAKEN]))
    one.run.name('  ')
    one.run.next()
    expect(at(one).said).toMatchObject({ is: 'wrong', wrong: { at: 'label', rule: 'empty' } })
    one.run.name('Hız')
    one.restores.push(no('column_name_taken'))
    one.run.next()
    await settle()
    expect(one.returned).toHaveLength(1)
    expect(one.returned[0]).not.toHaveProperty('label')
    expect(at(one)).toMatchObject({ stage: 'name', said: { error: { code: 'column_name_taken' } } })
  })

  it('whose name was taken while they read: they are asked for another one', async () => {
    const one = await toReturn()
    one.restores.push(no('definition_changed'))
    one.lists.push(archiveOf([TAKEN], 'version-9'))
    one.run.agree()
    await settle()
    expect(at(one)).toEqual({ stage: 'name', work: null, said: null })
    expect(agreedTo(one.returned)).toEqual([false, true])
    const other = await toReturn()
    other.restores.push(no('column_name_taken'))
    other.run.agree()
    await settle()
    expect(at(other)).toMatchObject({ stage: 'name', said: { is: 'refused' } })
  })

  it('that is there already: they are led back to the list, and that is said', async () => {
    const one = await toReturn()
    one.restores.push(no('definition_changed'))
    one.lists.push(archiveOf([], 'version-9'))
    one.run.agree()
    await settle()
    expect(at(one)).toEqual({ stage: 'archived', work: null, said: { is: 'returned' } })
    expect([agreedTo(one.returned), one.changes()]).toEqual([[false, true], 1])
  })

  it('any other refusal stays where it is, with the way back open', async () => {
    const one = await toReturn()
    one.restores.push(no('table_full'))
    one.run.agree()
    await settle()
    expect(at(one)).toMatchObject({ stage: 'effect', said: { of: 'restore' } })
    one.run.back()
    expect(one.run.seen()).toMatchObject({ stage: 'archived', from: 'speed' })
  })

  it('and only what they typed is left once they may no more', async () => {
    const one = await toReturn(world('load', [TAKEN]))
    one.run.name('Hız 2')
    one.restores.push(no('forbidden'))
    one.run.next()
    await settle()
    expect(one.run.seen()).toMatchObject({ isShut: true, archive: null })
    expect(typedIn(one.run.seen())).toBe('Hız 2')
  })
})

describe('what was done is taken back', () => {
  it.each(['archive', 'restore'] as const)('%s: that change and no other', async (kind) => {
    const one = await WAYS[kind].to()
    one.run.agree()
    await settle()
    const { patchId = '' } = one.run.seen().done ?? {}
    one.run.undo('another')
    one.run.undo(patchId)
    await settle()
    expect(one.reverted).toMatchObject([{ patchId }])
    expect(changeOf(one.run.seen())).toMatchObject({ is: 'undone', kind, undo: null })
    expect(one.changes()).toBe(2)
  })

  it('one that had come back is not in the list any more, before that is read', async () => {
    const speed = { field: 'speed', place: 'speed', label: named('Hız') }
    const one = await WAYS.restore.to()
    const undo = undoOf('of-restore', false, 'Hız')
    one.designs.push(
      yes({
        ...DESIGN,
        columns: [...DESIGN.columns, speed],
        undo: { ...undo, is: 'restore' as const },
      }),
    )
    one.run.agree()
    await settle()
    const fields = (): unknown => one.run.seen().design?.columns.map(({ field }) => field)
    expect(fields()).toContain('speed')
    one.designs.push(new Promise(() => undefined))
    one.reverts.push(
      yes({ id: 'r', versionId: 'version-7', field: 'speed', at: '2026-12-26T10:00:00.000Z' }),
    )
    one.run.undo('of-restore')
    await settle()
    expect(one.run.seen().done).toMatchObject({ was: 'undone', kind: 'restore' })
    expect(fields()).not.toContain('speed')
  })
})

it('an answer that says it was done already ends it, whatever was asked', async () => {
  const one = await onPage()
  const change = { id: 'x', versionId: 'version-4', field: FIELD, at: '2026-12-26T10:00:00.000Z' }
  one.archives.push(yes({ result: 'applied', change }) satisfies ApiResult<AddedColumn>)
  one.designs.push(new Promise(() => undefined))
  one.run.remove()
  await settle()
  expect(one.run.seen()).toMatchObject({ stage: 'list', done: { was: 'archived', patchId: 'x' } })
})
