import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type { ColumnPage, TableDesign } from '../api/views-client.ts'
import { named } from '../test/fixtures.ts'
import { changeOf, isKept, typedIn } from './design-state.ts'
import { applied, DESIGN, no, undoOf, yes } from './test-design.ts'
import {
  at,
  everywhere,
  LONG,
  nameEffect,
  opened,
  PAGE,
  settle,
  world,
  type World,
} from './test-run.ts'

// Another name for a column (decision 0031, "6b-2'nin tarifi", K31), without its looks: it goes the same way as a new
// column. Nothing is changed before what it does was read, what was typed stays, and an answer that is lost changes
// nothing twice.

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

const FIELD = 'load'
/** On the page of the load, called "Yük" till now. */
async function onPage(given?: World): Promise<World> {
  const one = await opened(given)
  one.run.show(FIELD)
  await settle()
  return one
}
async function shown(given?: World): Promise<World> {
  const one = await onPage(given)
  one.run.name('Ağırlık')
  one.run.next()
  await settle()
  return one
}
const confirmed = (one: World): readonly boolean[] => one.renamed.map((asked) => asked.confirmed)
const NEWER: TableDesign = { ...DESIGN, baseVersionId: 'version-9' }
const without = (field: string): TableDesign => ({
  ...NEWER,
  columns: DESIGN.columns.filter((one) => one.field !== field),
})
const calledNow = (name: string): TableDesign => ({
  ...NEWER,
  columns: DESIGN.columns.map((one) =>
    one.field === FIELD ? { ...one, label: everywhere(name) } : one,
  ),
})

describe('the page of a column', () => {
  it('is there at once with its name, and what else it shows comes after', async () => {
    const one = await opened()
    one.pages.push(new Promise(() => undefined))
    one.run.show(FIELD)
    expect(one.run.seen()).toMatchObject({
      stage: 'column',
      column: { given: 'Yük', name: 'Yük', page: null, isReading: true },
    })
    await settle()
    expect(one.columns).toEqual([{ baseVersionId: 'version-1', field: FIELD }])
    expect(isKept(one.run.seen())).toBe(false)
  })

  it('what comes late leaves alone what was typed meanwhile, and is no new page (K31)', async () => {
    const one = await opened()
    let answer: (page: ApiResult<ColumnPage>) => void = () => undefined
    one.pages.push(new Promise((resolve) => (answer = resolve)))
    one.run.show(FIELD)
    one.run.name('Ağırl')
    const { turn } = one.run.seen()
    answer(yes(PAGE))
    await settle()
    expect(one.run.seen()).toMatchObject({
      ...{ stage: 'column', turn, column: { name: 'Ağırl', page: { filled: 312 } } },
    })
  })

  it('of a column whose name cannot be changed asks nothing, and nothing can be typed or asked for', async () => {
    const one = await opened()
    one.run.show('group:parts')
    one.run.name('Başka')
    one.run.next()
    await settle()
    expect(at(one)).toEqual({ stage: 'column', work: null, said: null })
    expect([one.columns, one.renamed]).toEqual([[], []])
    one.run.drop()
    expect(one.run.seen()).toMatchObject({ stage: 'list', column: null, from: 'group:parts' })
  })

  it('what could not be read is asked for again; the name is changed all the same', async () => {
    const one = world()
    one.pages.push(no('network_error'))
    await onPage(one)
    expect(one.run.seen().column).toMatchObject({
      ...{ page: null, isReading: false, unread: { code: 'network_error' } },
    })
    one.run.readColumn()
    await settle()
    expect(one.run.seen().column).toMatchObject({ page: PAGE, unread: null })
    one.run.name('Ağırlık')
    one.run.next()
    await settle()
    expect(at(one).stage).toBe('effect')
  })

  it('of a definition that is another one by now is read with that', async () => {
    const one = world()
    one.pages.push(no('definition_changed'))
    await opened(one)
    one.designs.push(yes(NEWER))
    one.run.show(FIELD)
    await settle()
    expect(one.columns.map(({ baseVersionId }) => baseVersionId)).toEqual([
      ...['version-1', 'version-9'],
    ])
    expect(one.run.seen()).toMatchObject({ stage: 'column', column: { page: PAGE } })
  })

  it('again and again: that is said, and it is not asked without end', async () => {
    const one = world()
    one.pages.push(...Array.from({ length: 9 }, () => no('definition_changed')))
    await onPage(one)
    await settle(LONG)
    expect(one.columns).toHaveLength(4)
    expect(one.run.seen().column?.unread?.code).toBe('definition_changed')
  })

  it('and is gone from the table: they are led back to the list, and that is said', async () => {
    const one = world()
    one.pages.push(no('definition_changed'))
    await opened(one)
    one.designs.push(yes(without(FIELD)))
    one.run.show(FIELD)
    await settle()
    expect(at(one)).toEqual({ stage: 'list', work: null, said: { is: 'gone' } })
    expect(one.changes()).toBe(1)
  })

  it('of a column that was left does not come over the one that is open', async () => {
    const one = await opened()
    let answer: (page: ApiResult<ColumnPage>) => void = () => undefined
    one.pages.push(new Promise((resolve) => (answer = resolve)))
    one.run.show(FIELD)
    one.run.drop()
    one.run.show('group:parts')
    answer(yes(PAGE))
    await settle()
    expect(one.run.seen().column).toMatchObject({ of: { place: 'group:parts' }, page: null })
  })

  it.each(['forbidden', 'not_found'] as const)(
    '%s: nothing is left that was read',
    async (code) => {
      const one = world()
      one.pages.push(no(code))
      await onPage(one)
      expect(one.run.seen()).toMatchObject({ isShut: true, design: null, column: { page: null } })
      expect(one.changes()).toBe(1)
    },
  )

  it('and it is somebody else: the panel goes', async () => {
    const one = world()
    one.pages.push(no('person_changed'))
    await onPage(one)
    expect(one.run.seen()).toMatchObject({ design: null, column: null })
    expect([one.others(), one.changes()]).toEqual([1, 0])
  })

  it('is not opened in a definition of an old package', async () => {
    const one = world()
    one.designs.push(yes({ ...DESIGN, isOutdated: true }))
    await onPage(one)
    expect(at(one).stage).toBe('list')
  })
})

describe('another name', () => {
  it('is asked for without an agreement, and changes nothing', async () => {
    const one = await shown()
    expect(at(one)).toEqual({ stage: 'effect', work: null, said: null })
    expect(one.run.seen().effect).toEqual(nameEffect('Ağırlık'))
    const { id } = one.renamed[0] ?? {}
    expect(one.renamed).toEqual([
      { id, baseVersionId: 'version-1', field: FIELD, label: 'Ağırlık', confirmed: false },
    ])
    expect(one.changes()).toBe(0)
  })

  it('is then given once, by the same request, however often that is pressed (K31)', async () => {
    const one = await shown()
    one.run.agree()
    one.run.agree()
    expect(at(one).work).toBe('renaming')
    await settle()
    expect(confirmed(one)).toEqual([false, true])
    expect(new Set(one.renamed.map(({ id }) => id)).size).toBe(1)
    const seen = one.run.seen()
    expect(seen).toMatchObject({ stage: 'list', column: null, from: FIELD, added: [] })
    expect(changeOf(seen)).toMatchObject({
      ...{ is: 'renamed', kind: 'rename', undo: { patchId: one.renamed[0]?.id } },
      old: named('Yük'),
    })
    expect(seen.design?.columns.find(({ field }) => field === FIELD)?.label).toEqual(
      everywhere('Ağırlık'),
    )
    expect([isKept(seen), one.changes()]).toEqual([false, 1])
  })

  it('stands in the list before that is read again', async () => {
    const one = await shown()
    one.designs.push(new Promise(() => undefined))
    one.run.agree()
    await settle()
    const { design } = one.run.seen()
    expect(design?.baseVersionId).toBe('version-2')
    const called = (all: readonly { readonly label: object }[] = []): readonly string[] =>
      all.map(({ label }) => Object.values(label)[0] as string)
    expect(called(design?.columns)).toEqual([
      ...['Asansör no', 'Ağırlık', 'Parçalar', 'Yapıldı', 'Başka bölümün sütunu'],
    ])
    expect(called(design?.places)).toContain('Ağırlık')
  })

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['Yük', 'same'],
    [' Yük ', 'same'],
    ['a'.repeat(61), 'long'],
    ['Yük\u200b', 'unseen'],
  ] as const)('"%s" is not asked for: %s', async (name, rule) => {
    const one = await onPage()
    one.run.name(name)
    one.run.next()
    await settle()
    expect(at(one).said).toEqual({ is: 'wrong', wrong: { at: 'label', rule } })
    expect(one.renamed).toEqual([])
    one.run.name('Ağırlık')
    expect(at(one).said).toBeNull()
  })

  it('goes without the space around it', async () => {
    const one = await onPage()
    one.run.name('  Ağırlık ')
    one.run.next()
    await settle()
    expect(one.renamed[0]?.label).toBe('Ağırlık')
  })

  it('that is taken leads back to where it was typed, also once it was agreed to', async () => {
    const one = await shown()
    const taken = no('column_name_taken')
    one.renames.push(taken)
    one.run.agree()
    await settle()
    expect(at(one)).toMatchObject({
      ...{ stage: 'column', work: null },
      said: { is: 'refused', error: { code: 'column_name_taken' } },
    })
    expect(one.run.seen().column?.name).toBe('Ağırlık')
  })

  it('any other refusal stays where it is, with the way back open', async () => {
    const one = await shown()
    one.renames.push(no('table_change_limit_reached'))
    one.run.agree()
    await settle()
    expect(at(one)).toMatchObject({ stage: 'effect', said: { by: 'renaming' } })
    one.run.back()
    expect(one.run.seen()).toMatchObject({ stage: 'column', column: { name: 'Ağırlık' } })
    // What the page shows is there still.
    expect(one.columns).toHaveLength(1)
  })

  it('is asked for again under the same id after going back without a change, and under another with one', async () => {
    const one = await shown()
    one.run.back()
    one.run.next()
    await settle()
    one.run.back()
    one.run.name('Ağırlık 2')
    one.run.next()
    await settle()
    const [first, second, third] = one.renamed.map(({ id }) => id)
    expect(second).toBe(first)
    expect(third).not.toBe(first)
  })

  it('is let go of: the list is as it was, and nothing was changed', async () => {
    const one = await onPage()
    one.run.name('Ağırlık')
    expect([typedIn(one.run.seen()), isKept(one.run.seen())]).toEqual(['Ağırlık', true])
    one.run.name('Yük ')
    expect(isKept(one.run.seen())).toBe(false)
    one.run.drop()
    await settle()
    expect(one.run.seen()).toMatchObject({ stage: 'list', from: FIELD, column: null })
    expect([one.renamed, one.changes(), one.reads()]).toEqual([[], 0, 1])
  })

  it('what the page shows was refused while the name went out: it is read once they are back', async () => {
    const one = await opened()
    let answer: (page: ApiResult<ColumnPage>) => void = () => undefined
    one.pages.push(new Promise((resolve) => (answer = resolve)))
    one.run.show(FIELD)
    one.run.name('Ağırlık')
    one.run.next()
    await settle()
    answer(no('definition_changed'))
    await settle()
    expect([at(one).stage, one.reads(), one.columns.length]).toEqual(['effect', 1, 1])
    one.run.back()
    await settle()
    expect(one.run.seen().column).toMatchObject({ name: 'Ağırlık', page: PAGE })
  })
})

describe('somebody else has changed the definition', () => {
  it('before the summary was shown: it is that of the definition as it is now', async () => {
    const one = await onPage()
    one.run.name('Ağırlık')
    one.renames.push(no('definition_changed'))
    one.designs.push(yes(NEWER))
    one.run.next()
    await settle()
    expect(at(one)).toEqual({ stage: 'effect', work: null, said: null })
    expect(one.renamed.map(({ baseVersionId }) => baseVersionId)).toEqual([
      ...['version-1', 'version-9'],
    ])
  })

  it('after it was shown: it is shown again and agreed to again, and nothing is changed meanwhile', async () => {
    const one = await shown()
    one.renames.push(no('definition_changed'))
    one.designs.push(yes(NEWER))
    const { turn } = one.run.seen()
    one.run.agree()
    await settle()
    expect(at(one)).toEqual({ stage: 'effect', work: null, said: { is: 'again' } })
    expect(one.run.seen().turn).toBeGreaterThan(turn)
    expect(confirmed(one)).toEqual([false, true, false])
    expect(one.changes()).toBe(0)
    one.run.agree()
    await settle()
    expect(one.renamed.at(-1)).toMatchObject({ baseVersionId: 'version-9', confirmed: true })
  })

  it.each(['asking', 'renaming'] as const)(
    'and the column is gone (%s): back in the list that is said, and nothing is sent any more',
    async (when) => {
      const one = when === 'asking' ? await onPage() : await shown()
      const sent = one.renamed.length
      one.renames.push(no('definition_changed'))
      one.designs.push(yes(without(FIELD)))
      if (when === 'asking') {
        one.run.name('Ağırlık')
        one.run.next()
      } else one.run.agree()
      await settle()
      expect(at(one)).toEqual({ stage: 'list', work: null, said: { is: 'gone' } })
      expect(one.run.seen()).toMatchObject({ column: null, from: null, isUnsettled: false })
      expect([one.renamed.length, one.changes()]).toEqual([sent + 1, 1])
    },
  )

  it('and has given it that very name: it is said where it was typed', async () => {
    const one = await shown()
    one.renames.push(no('definition_changed'))
    one.designs.push(yes(calledNow('Ağırlık')))
    one.run.agree()
    await settle()
    expect(at(one)).toEqual({
      ...{ stage: 'column', work: null },
      said: { is: 'wrong', wrong: { at: 'label', rule: 'same' } },
    })
    expect(one.run.seen().column?.of.label).toEqual(everywhere('Ağırlık'))
  })
})

describe('the column is called something else than its page says', () => {
  /** Somebody else gives it another name, and this page has not heard of it. */
  const renamedByOther = async (given?: World): Promise<World> => {
    const one = await onPage(given)
    one.designs.push(yes(calledNow('Tonaj')))
    return one
  }

  it('"Devam" over a name nobody has touched: the page takes the name of now before it says so', async () => {
    const one = await renamedByOther()
    one.run.next()
    await settle()
    expect(one.run.seen().column).toMatchObject({ given: 'Tonaj', name: 'Tonaj' })
    expect(one.run.seen().column?.of.label).toEqual(everywhere('Tonaj'))
    expect(at(one)).toEqual({
      ...{ stage: 'column', work: null },
      said: { is: 'wrong', wrong: { at: 'label', rule: 'same' } },
    })
    expect(one.renamed).toEqual([])
  })

  it('a name that was typed stays, and is asked for though it is that of before', async () => {
    const one = await renamedByOther()
    one.run.name('Yük')
    one.run.next()
    await settle()
    expect(one.renamed).toMatchObject([{ label: 'Yük', baseVersionId: 'version-9' }])
    expect(at(one).stage).toBe('effect')
  })

  it('back from the summary the old name can be given again', async () => {
    const one = await onPage()
    one.run.name('Ağırlık')
    one.renames.push(no('definition_changed'))
    one.designs.push(yes(calledNow('Tonaj')))
    one.run.next()
    await settle()
    one.run.back()
    expect(one.run.seen().column).toMatchObject({ given: 'Tonaj', name: 'Ağırlık' })
    one.run.name('Yük')
    one.run.next()
    await settle()
    expect(one.renamed.at(-1)).toMatchObject({ label: 'Yük', baseVersionId: 'version-9' })
    expect(at(one).stage).toBe('effect')
  })

  it('the table under it hears of it: the name of now stands there, and what is typed stays', async () => {
    const one = await renamedByOther()
    const { turn } = one.run.seen()
    one.run.renewed()
    await settle()
    expect(one.run.seen()).toMatchObject({ turn, column: { given: 'Tonaj', name: 'Tonaj' } })
    one.run.name('Ton')
    one.designs.push(yes(calledNow('Kütle')))
    one.run.renewed()
    await settle()
    expect(one.run.seen().column).toMatchObject({ given: 'Kütle', name: 'Ton' })
  })

  it('and it is gone: they are led back, and that is said', async () => {
    const one = await onPage()
    one.designs.push(yes(without(FIELD)))
    one.run.next()
    await settle()
    expect(at(one)).toEqual({ stage: 'list', work: null, said: { is: 'gone' } })
  })

  it('what it is called by now cannot be read: that is said, and not that it is the same', async () => {
    const one = await onPage()
    one.designs.push(no('network_error'))
    one.run.next()
    await settle()
    expect(at(one)).toMatchObject({ stage: 'column', said: { error: { code: 'network_error' } } })
  })

  /** It was taken back, and nobody has heard so. */
  const undoLost = async (): Promise<World> => {
    const one = await opened()
    const undo = { ...undoOf('patch-1', false, 'Notice'), is: 'rename' as const, was: named('Yük') }
    one.designs.push(yes({ ...calledNow('Notice'), undo }))
    one.run.renewed()
    await settle()
    one.reverts.push(no('network_error'), no('network_error'))
    one.run.undo('patch-1')
    await settle(LONG)
    expect(one.run.seen().isUnsettled).toBe(true)
    one.designs.push(yes(NEWER))
    return one
  }

  it('after an undo whose answer was lost the page of the column says what it is called', async () => {
    const one = await undoLost()
    const before = one.changes()
    one.run.show(FIELD)
    expect(one.run.seen().column?.name).toBe('Notice')
    await settle()
    expect(one.run.seen()).toMatchObject({
      ...{ stage: 'column', column: { given: 'Yük', name: 'Yük' }, isUnsettled: false },
      design: { baseVersionId: 'version-9', undo: null },
    })
    expect(one.changes()).toBe(before + 1)
  })

  it('and "Sütun ekle" reads the list as well', async () => {
    const one = await undoLost()
    const before = one.reads()
    one.run.begin()
    await settle()
    expect([one.reads(), at(one).stage]).toEqual([before + 1, 'form'])
    expect(one.run.seen().design?.baseVersionId).toBe('version-9')
  })
})

describe('the answer is lost', () => {
  const lost = async (): Promise<World> => {
    const one = await shown()
    one.renames.push(no('network_error'), no('network_error'))
    one.run.agree()
    await settle(LONG)
    return one
  }

  it('it is said that nobody knows; pressed again it is still the same request (K31)', async () => {
    const one = await lost()
    expect(at(one)).toEqual({
      ...{ stage: 'effect', work: null },
      said: { is: 'unknown', by: 'renaming' },
    })
    expect(isKept(one.run.seen())).toBe(true)
    // Another name would be a second change.
    one.run.back()
    expect(at(one).stage).toBe('effect')
    one.run.agree()
    await settle(LONG)
    expect(confirmed(one)).toEqual([false, true, true, true])
    expect(new Set(one.renamed.map(({ id }) => id)).size).toBe(1)
    expect(changeOf(one.run.seen())?.is).toBe('renamed')
    expect(one.changes()).toBe(1)
  })

  it('and they let it go: the table and the list are read, for they say what it is called', async () => {
    const one = await lost()
    const undo = { ...undoOf('of-now', false, 'Ağırlık'), is: 'rename' as const, was: named('Yük') }
    one.designs.push(yes({ ...calledNow('Ağırlık'), undo }))
    one.run.drop()
    await settle()
    expect(one.changes()).toBe(1)
    expect(one.run.seen()).toMatchObject({ stage: 'list', isUnsettled: false, column: null })
    expect(changeOf(one.run.seen())).toMatchObject({ is: 'last', kind: 'rename' })
  })

  it('and they may no more: only what they typed is left, and it stays open what became of it', async () => {
    const one = await shown()
    one.renames.push(no('network_error'), no('forbidden'))
    one.run.agree()
    await settle(LONG)
    expect(one.run.seen()).toMatchObject({ isShut: true, isUnsettled: true, effect: null })
    expect(one.run.seen().column?.page).toBeNull()
    expect(typedIn(one.run.seen())).toBe('Ağırlık')
    const sent = one.renamed.length
    one.run.agree()
    one.run.next()
    await settle(LONG)
    expect(one.renamed).toHaveLength(sent)
  })
})

describe('the name is taken back', () => {
  it('with one request, for that change and no other', async () => {
    const one = await shown()
    one.run.agree()
    await settle()
    const patchId = changeOf(one.run.seen())?.undo?.patchId ?? ''
    one.run.undo('of-other')
    one.run.undo(patchId)
    one.run.undo(patchId)
    await settle()
    expect(one.reverted).toMatchObject([{ patchId }])
    expect(changeOf(one.run.seen())).toMatchObject({
      ...{ is: 'undone', kind: 'rename', undo: null },
      ...{ label: everywhere('Ağırlık'), old: named('Yük') },
    })
    expect(one.run.seen().design?.columns[1]?.label).toEqual(named('Yük'))
    expect(one.changes()).toBe(2)
  })

  it('of a column that was added here: it is still the one that was added', async () => {
    const one = world()
    const field = applied('any').field
    await opened(one)
    one.run.begin()
    one.run.write({ label: 'Boya', type: 'text' })
    one.run.next()
    await settle()
    one.run.agree()
    await settle()
    expect(one.run.seen().added).toEqual([field])
    const undo = { ...undoOf('of-name', false, 'Kat'), is: 'rename' as const, was: named('Boya') }
    one.designs.push(yes({ ...DESIGN, undo }))
    one.reverts.push(yes(applied('any', { versionId: 'version-3' })))
    one.run.renewed()
    one.run.renewed()
    await settle()
    one.designs.push(yes(DESIGN))
    one.run.undo('of-name')
    await settle()
    expect(changeOf(one.run.seen())?.is).toBe('undone')
    expect(one.run.seen().added).toEqual([field])
  })

  it('and then something else is the last change: that is told of', async () => {
    const one = await shown()
    one.run.agree()
    await settle()
    one.run.renewed()
    one.designs.push(yes({ ...NEWER, undo: undoOf('of-other', false, 'Onlarınki') }))
    one.run.renewed()
    await settle()
    expect(changeOf(one.run.seen())).toMatchObject({ is: 'last', kind: 'add' })
  })
})
