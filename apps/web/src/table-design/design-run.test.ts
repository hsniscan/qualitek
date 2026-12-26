import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type { AddedColumn, AppliedColumn, TableDesign } from '../api/views-client.ts'
import type { ColumnDraft } from './column-draft.ts'
import { createDesignRun, isKept, type DesignRun, type DesignSeen } from './design-run.ts'
import { applied, DESIGN, EFFECT, LIFT_COLUMNS, no, undoOf, yes } from './test-design.ts'

// "Tabloyu düzenle" without its looks (decision 0031, sections 2 and 5): nothing is added before what it does was read,
// what was typed stays through every refusal, and one press adds one column whatever becomes of the answers.

interface Asked {
  readonly id: string
  readonly baseVersionId: string
  readonly column: object
  readonly confirmed: boolean
}
interface World {
  readonly run: DesignRun
  readonly added: Asked[]
  readonly reverted: { readonly id: string; readonly patchId: string }[]
  /** How often the table was told that it is another one. */
  readonly changes: () => number
  readonly reads: () => number
  /** What comes next, in turn; then the usual answer. */
  readonly designs: ApiResult<TableDesign>[]
  readonly adds: ApiResult<AddedColumn>[]
  readonly reverts: ApiResult<AppliedColumn>[]
}

const effect: ApiResult<AddedColumn> = yes({ result: 'effect', effect: EFFECT })
const done = (id: string): ApiResult<AddedColumn> => yes({ result: 'applied', change: applied(id) })

function world(at: string | null = 'load'): World {
  let [changes, reads] = [0, 0]
  const designs: World['designs'] = []
  const adds: World['adds'] = []
  const reverts: World['reverts'] = []
  const added: Asked[] = []
  const reverted: { readonly id: string; readonly patchId: string }[] = []
  const run = createDesignRun({
    read: () => {
      reads += 1
      return Promise.resolve(designs.shift() ?? yes(DESIGN))
    },
    add: (asked) => {
      added.push(asked)
      return Promise.resolve(adds.shift() ?? (asked.confirmed ? done(asked.id) : effect))
    },
    revert: (asked) => {
      reverted.push(asked)
      return Promise.resolve(reverts.shift() ?? yes(applied(asked.id, { versionId: 'version-3' })))
    },
    columns: () => LIFT_COLUMNS,
    at,
    onChanged: () => {
      changes += 1
    },
  })
  return {
    ...{ run, added, reverted, designs, adds, reverts },
    ...{ changes: () => changes, reads: () => reads },
  }
}

/** Long enough for every wait and for asking once more. */
const settle = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const LONG = 60_000
beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

const BOYA: Partial<ColumnDraft> = { label: 'Boya', type: 'text' }
async function opened(given: World = world()): Promise<World> {
  given.run.open()
  await settle()
  return given
}
async function typed(given?: World, part: Partial<ColumnDraft> = BOYA): Promise<World> {
  const one = await opened(given)
  one.run.begin()
  one.run.write(part)
  return one
}
async function shown(given?: World): Promise<World> {
  const one = await typed(given)
  one.run.next()
  await settle()
  return one
}
const at = ({ run }: World): Pick<DesignSeen, 'stage' | 'work' | 'said'> => {
  const { stage, work, said } = run.seen()
  return { stage, work, said }
}

describe('what a column does is read before it is added', () => {
  it('is asked for without an agreement, and adds nothing', async () => {
    const one = await shown()
    expect(at(one)).toEqual({ stage: 'effect', work: null, said: null })
    expect(one.run.seen().effect).toEqual(EFFECT)
    expect(one.added).toEqual([
      {
        ...{ id: expect.any(String) as string, baseVersionId: 'version-1', confirmed: false },
        column: { label: 'Boya', type: 'text', after: 'load' },
      },
    ])
    expect(one.changes()).toBe(0)
  })

  it('cannot be agreed to from anywhere else', async () => {
    const one = await opened()
    one.run.agree()
    one.run.begin()
    one.run.write(BOYA)
    one.run.agree()
    one.run.next()
    one.run.agree()
    await settle()
    expect(one.added.map(({ confirmed }) => confirmed)).toEqual([false])
  })

  it('is then added once, by the same request, however often that is pressed', async () => {
    const one = await shown()
    one.run.agree()
    one.run.agree()
    expect(one.run.seen().work).toBe('adding')
    await settle()
    const [asked, agreed, ...more] = one.added
    expect(more).toEqual([])
    expect(agreed).toEqual({ ...asked, confirmed: true })
    const { stage, done: what, draft, design, isUnsettled } = one.run.seen()
    expect(stage).toBe('list')
    expect(what).toMatchObject({ was: 'added', field: 'field_0a1b2c3d4e5f', patchId: asked?.id })
    expect([draft.label, isUnsettled, isKept(one.run.seen())]).toEqual(['', false, false])
    expect(design).toEqual(DESIGN)
    expect(one.changes()).toBe(1)
  })

  it('is asked again under the same id after going back without a change, and under another with one', async () => {
    const one = await shown()
    one.run.back()
    expect(one.run.seen().draft.label).toBe('Boya')
    one.run.next()
    await settle()
    one.run.back()
    one.run.write({ label: 'Boya 2' })
    one.run.next()
    await settle()
    const [first, second, third] = one.added.map(({ id }) => id)
    expect(second).toBe(first)
    expect(third).not.toBe(first)
  })
})

describe('what is wrong is said where it is, and nothing is sent', () => {
  it.each([
    [{ label: '', type: 'text' }, 'label'],
    [{ label: 'Boya', type: null }, 'type'],
  ] as const)('%o', async (part, where) => {
    const one = await typed(undefined, part)
    one.run.next()
    expect(at(one).said).toMatchObject({ is: 'wrong', wrong: { at: where } })
    expect(one.added).toEqual([])
    one.run.write({ label: 'Başka' })
    expect(at(one).said).toBeNull()
  })

  it('a name that is taken by the time it is agreed to leads back to where it was typed', async () => {
    const one = await shown()
    one.adds.push(no('column_name_taken'))
    one.run.agree()
    await settle()
    expect(at(one)).toMatchObject({
      ...{ stage: 'form', work: null },
      said: { is: 'refused', error: { code: 'column_name_taken' } },
    })
    expect(one.run.seen().draft.label).toBe('Boya')
  })

  it('any other refusal stays where it is, with the way back open', async () => {
    const one = await shown()
    one.adds.push(no('table_change_limit_reached'))
    one.run.agree()
    await settle()
    expect(at(one)).toMatchObject({
      stage: 'effect',
      said: { error: { code: 'table_change_limit_reached' } },
    })
    one.run.back()
    expect(one.run.seen()).toMatchObject({ stage: 'form', draft: { label: 'Boya' } })
  })
})

describe('somebody else has changed the definition', () => {
  const NEWER: TableDesign = { ...DESIGN, baseVersionId: 'version-9' }

  it('before the summary was shown: it is that of the definition as it is now', async () => {
    const one = await typed()
    one.adds.push(no('definition_changed'))
    one.designs.push(yes(NEWER))
    one.run.next()
    await settle()
    expect(at(one)).toEqual({ stage: 'effect', work: null, said: null })
    expect(one.added.map(({ baseVersionId }) => baseVersionId)).toEqual(['version-1', 'version-9'])
  })

  it('after it was shown: it is shown again and agreed to again, and nothing is added meanwhile (K14)', async () => {
    const one = await shown()
    one.adds.push(no('definition_changed'))
    one.designs.push(yes(NEWER))
    const { turn } = one.run.seen()
    one.run.agree()
    await settle()
    expect(at(one)).toEqual({ stage: 'effect', work: null, said: { is: 'again' } })
    expect(one.run.seen().turn).toBeGreaterThan(turn)
    expect(one.run.seen().draft.label).toBe('Boya')
    expect(one.added.map(({ confirmed }) => confirmed)).toEqual([false, true, false])
    expect(one.changes()).toBe(0)
    one.run.agree()
    await settle()
    expect(one.added.at(-1)).toMatchObject({ baseVersionId: 'version-9', confirmed: true })
    expect(one.run.seen().done?.was).toBe('added')
  })

  it('and its place is gone: they choose another one, and what they typed is there', async () => {
    const one = await shown()
    one.adds.push(no('definition_changed'))
    const places = DESIGN.places.filter(({ after }) => after !== 'load')
    one.designs.push(yes({ ...NEWER, places }))
    one.run.agree()
    await settle()
    expect(at(one)).toEqual({ stage: 'form', work: null, said: { is: 'moved' } })
    expect(one.run.seen().draft).toMatchObject({ label: 'Boya', after: 'built' })
  })

  it('again and again: it is said after a while, and not asked for without end', async () => {
    const one = await typed()
    one.adds.push(...Array.from({ length: 9 }, () => no('definition_changed')))
    one.run.next()
    await settle(LONG)
    expect(one.added).toHaveLength(4)
    expect(at(one)).toMatchObject({
      ...{ stage: 'form', work: null },
      said: { is: 'refused', error: { code: 'definition_changed' } },
    })
  })

  it('and it cannot be read: that is said, and what they typed is there', async () => {
    const one = await typed()
    one.adds.push(no('definition_changed'))
    one.designs.push(no('network_error'))
    one.run.next()
    await settle()
    expect(at(one)).toMatchObject({ stage: 'form', said: { error: { code: 'network_error' } } })
    expect(one.run.seen().draft.label).toBe('Boya')
  })

  it('while they look at the list: it is read anew; while they type it is left alone', async () => {
    const one = await opened()
    one.run.renewed()
    await settle()
    expect(one.reads()).toBe(2)
    one.run.begin()
    one.run.renewed()
    await settle()
    expect(one.reads()).toBe(2)
  })
})

describe('the answer is lost', () => {
  it('it is asked for once more by itself, under the same id', async () => {
    const one = await shown()
    one.adds.push(no('network_error'))
    one.run.agree()
    await settle(LONG)
    const agreed = one.added.filter(({ confirmed }) => confirmed)
    expect(agreed).toHaveLength(2)
    expect(agreed[1]).toEqual(agreed[0])
    expect(one.run.seen().done?.was).toBe('added')
  })

  it('and again: it is said that nobody knows; pressed again it is still the same request', async () => {
    const one = await shown()
    one.adds.push(no('network_error'), no('network_error'))
    one.run.agree()
    await settle(LONG)
    expect(at(one)).toEqual({
      ...{ stage: 'effect', work: null },
      said: { is: 'unknown', by: 'adding' },
    })
    expect(isKept(one.run.seen())).toBe(true)
    // Another name would add a second one.
    one.run.back()
    expect(one.run.seen().stage).toBe('effect')
    one.run.agree()
    await settle(LONG)
    const agreed = one.added.filter(({ confirmed }) => confirmed)
    expect(new Set(agreed.map(({ id }) => id)).size).toBe(1)
    expect(one.run.seen()).toMatchObject({ stage: 'list', isUnsettled: false })
    expect(one.changes()).toBe(1)
  })

  it('a server that is busy afterwards does not say what became of it', async () => {
    const one = await shown()
    one.adds.push(no('network_error'), ...Array.from({ length: 4 }, () => no('service_busy')))
    one.run.agree()
    await settle(LONG)
    expect(one.run.seen()).toMatchObject({ said: { is: 'unknown' }, isUnsettled: true })
  })

  it('nor does it when they have pressed again: it is not taken for one that was refused', async () => {
    const one = await shown()
    one.adds.push(no('network_error'), no('network_error'))
    one.run.agree()
    await settle(LONG)
    one.adds.push(...Array.from({ length: 4 }, () => no('service_busy')))
    one.run.agree()
    await settle(LONG)
    expect(one.run.seen()).toMatchObject({ said: { is: 'unknown' }, isUnsettled: true })
    one.run.back()
    expect(one.run.seen().stage).toBe('effect')
  })

  it('and they let it go: the table and the list are read, for they say whether it is there', async () => {
    const one = await shown()
    one.adds.push(no('network_error'), no('network_error'))
    one.run.agree()
    await settle(LONG)
    const patchId = one.added[1]?.id ?? ''
    one.designs.push(yes({ ...DESIGN, undo: undoOf(patchId) }))
    one.run.drop()
    await settle()
    expect(one.changes()).toBe(1)
    expect(one.run.seen()).toMatchObject({
      stage: 'list',
      isUnsettled: false,
      design: { undo: { patchId } },
    })
  })
})

describe('the server is taken up with another change', () => {
  it('it is said while it is asked again by itself, under the same id', async () => {
    const one = await shown()
    one.adds.push(no('service_busy'), no('service_busy'))
    one.run.agree()
    await settle()
    expect(one.run.seen()).toMatchObject({ work: 'adding', isWaiting: true })
    await settle(LONG)
    const agreed = one.added.filter(({ confirmed }) => confirmed)
    expect(agreed).toHaveLength(3)
    expect(new Set(agreed.map(({ id }) => id)).size).toBe(1)
    expect(one.run.seen()).toMatchObject({ isWaiting: false, done: { was: 'added' } })
  })

  it('for longer than anybody waits: nothing was done, and it can be pressed again', async () => {
    const one = await shown()
    one.adds.push(...Array.from({ length: 4 }, () => no('service_busy')))
    one.run.agree()
    await settle(LONG)
    expect(one.run.seen()).toMatchObject({
      ...{ stage: 'effect', work: null, isWaiting: false, isUnsettled: false },
      said: { is: 'refused', error: { code: 'service_busy' } },
    })
  })
})

describe('taking the last one back', () => {
  const withUndo = async (isUsed = false): Promise<World> => {
    const one = world()
    one.designs.push(yes({ ...DESIGN, undo: undoOf('patch-1', isUsed) }))
    return opened(one)
  }

  it('is offered at once for one that was just added, before the list is read again', async () => {
    const one = await shown()
    const held = new Promise<ApiResult<TableDesign>>(() => undefined)
    one.designs.push(held as unknown as ApiResult<TableDesign>)
    one.run.agree()
    await settle()
    const { design, done: what } = one.run.seen()
    expect(design?.undo).toMatchObject({ patchId: what?.patchId, isUsed: false })
    expect(design?.baseVersionId).toBe('version-2')
  })

  it('sends one request, says what is gone and has the table read anew', async () => {
    const one = await withUndo()
    one.run.undo()
    one.run.undo()
    await settle()
    expect(one.reverted).toEqual([{ id: expect.any(String) as string, patchId: 'patch-1' }])
    expect(one.run.seen()).toMatchObject({ done: { was: 'undone' }, design: { undo: null } })
    expect(one.changes()).toBe(1)
  })

  it('is not done where something was written into the column', async () => {
    const one = await withUndo(true)
    one.run.undo()
    await settle()
    expect(one.reverted).toEqual([])
  })

  it.each(['column_in_use', 'not_latest'] as const)(
    'refused with %s: it says so, and reads what can be taken back by now',
    async (code) => {
      const one = await withUndo()
      one.reverts.push(no(code))
      one.designs.push(yes({ ...DESIGN, undo: undoOf('patch-1', true) }))
      one.run.undo()
      await settle()
      expect(one.run.seen()).toMatchObject({
        ...{ work: null, said: { is: 'refused', by: 'undoing', error: { code } } },
        design: { undo: { isUsed: true } },
      })
      expect(one.changes()).toBe(0)
    },
  )

  it('without an answer: pressed again it is the same request', async () => {
    const one = await withUndo()
    one.reverts.push(no('network_error'), no('network_error'))
    one.run.undo()
    await settle(LONG)
    expect(one.run.seen()).toMatchObject({
      said: { is: 'unknown', by: 'undoing' },
      isUnsettled: true,
    })
    one.run.undo()
    await settle(LONG)
    expect(one.reverted).toHaveLength(3)
    expect(new Set(one.reverted.map(({ id }) => id)).size).toBe(1)
    expect(one.run.seen().done?.was).toBe('undone')
  })
})

describe('the table is read anew', () => {
  it('because of what was done here: what the panel shows is not read twice for it', async () => {
    const one = await shown()
    one.run.agree()
    await settle()
    const before = one.reads()
    one.run.renewed()
    await settle()
    expect(one.reads()).toBe(before)
    one.run.renewed()
    await settle()
    expect(one.reads()).toBe(before + 1)
  })
})

describe('a definition of an old package (K15)', () => {
  it('begins nothing', async () => {
    const one = world()
    one.designs.push(yes({ ...DESIGN, isOutdated: true }))
    await opened(one)
    one.run.begin()
    expect(one.run.seen().stage).toBe('list')
  })
})
