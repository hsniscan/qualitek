import { describe, expect, it } from 'vitest'
import { askingServer } from './test-asked.ts'
import { changesOf, plainOf, spotKey, valueAt } from './cell-spot.ts'
import { fresh, type Pending } from './pending.ts'
import {
  createClock,
  newId,
  PERSON,
  failure,
  rig,
  rowOfFields,
  settled,
  SPOTS,
  storeOn,
  VIEW,
} from './test-writes.ts'
import type { Rig, SpotName } from './test-writes.ts'
import { waitsOf } from '../../proposals/waits.ts'
import type { Waits } from './asked.ts'
import { answered, NOTHING } from './write-state.ts'
import type { WriteStore } from './write-store.ts'

// What is typed over a value that only somebody else may replace (decision 0034 §7): it is asked for, and not written.

interface At {
  readonly to?: WriteStore
}
type Page = Omit<ReturnType<typeof askingServer>, 'server' | 'client'> &
  Rig & {
    readonly store: WriteStore
    readonly see: (to?: WriteStore) => void
    /** What waits there is read, as the page does it. */
    readonly readWaiting: (to?: WriteStore) => Promise<void>
    readonly write: (spot: SpotName, value: string | null, at?: At) => void
    readonly shown: () => unknown
    readonly asked: () => unknown
  }
async function page(parts: Partial<Rig> = {}, asking = askingServer()): Promise<Page> {
  const { server = asking.server } = parts
  server.records.set('r1', { version: 1, fields: { no: 'r1', size: 'ACC' } })
  const one = rig({ client: asking.client, ...parts, server })
  const store = storeOn(one)
  await settled()
  const see = (to: WriteStore = store): void => {
    to.saw(VIEW, server.rows(), to.turn())
  }
  see()
  const write = (spot: SpotName, value: string | null, { to = store }: At = {}): void => {
    const row = server.rows().find(({ id }) => id === 'r1')
    if (row === undefined) throw new Error('no row')
    to.write({ view: VIEW, record: 'r1', spot: SPOTS[spot], row }, { text: value ?? '', value })
  }
  const readWaiting = async (to: WriteStore = store): Promise<void> => {
    const turn = to.turn()
    const found = await asking.client.proposals.list('', '', { status: 'open', recordIds: ['r1'] })
    if (found.ok) to.sawWaiting(['r1'], found.data.proposals.map(waitsOf), turn)
  }
  const shown = (to: WriteStore = store): unknown =>
    to.seen().rowOf(rowOfFields('r1', 1, { no: 'r1', size: 'ACC' }), VIEW.id).values['size']
  const asked = (to: WriteStore = store): unknown => to.seen().asked.get('r1')?.places.get('size')
  return { ...asking, ...one, store, see, readWaiting, write, shown, asked }
}

const listed = (id: string, more: Partial<Waits> = {}): Waits & { readonly record: string } => ({
  ...{ id, record: 'r1', path: 'size', value: 'REJ', isOwn: true, canDecide: false },
  ...{ before: 'ACC', isChanged: false },
  ...more,
})

describe('a value that waits for a yes', () => {
  it('is not shown as saved: what stood there stands there', async () => {
    const { store, write, shown, asked, open, server } = await page()
    write('size', 'REJ')
    await settled()
    expect(open('r1')).toMatchObject({ value: 'REJ' })
    expect(server.records.get('r1')).toMatchObject({ version: 1, fields: { size: 'ACC' } })
    expect(shown()).toBe('ACC')
    expect(store.seen().cellAt('r1', SPOTS.size)).toBeUndefined()
    expect(store.seen()).toMatchObject({ unsaved: 0, savedAt: null, saved: [], problems: [] })
    expect(asked()).toMatchObject({ value: 'REJ', isOwn: true })
    expect(store.seen().told).toMatchObject({ code: 'asked', view: VIEW.id })
  })

  it('leaves what is typed beside it to be written as ever', async () => {
    const { write, server, open, store } = await page()
    write('size', 'REJ')
    write('day', 'D1')
    await settled()
    expect(server.records.get('r1')).toMatchObject({
      version: 2,
      fields: { size: 'ACC', day: 'D1' },
    })
    expect(open('r1')).toMatchObject({ value: 'REJ' })
    expect(store.seen().problems).toEqual([])
  })

  it('is taken back when what stands there is typed after it, on its way or later', async () => {
    const { write, open, asked, store } = await page()
    write('size', 'REJ')
    write('size', 'ACC')
    await settled()
    expect(open('r1')).toBeUndefined()
    expect(asked()).toBeNull()
    write('size', 'REJ')
    await settled()
    write('size', 'ACC')
    await settled()
    expect(open('r1')).toBeUndefined()
    expect(store.seen().told).toMatchObject({ code: 'withdrawn' })
  })

  it('is taken back so as well when only the page has read that it waits', async () => {
    const { write, open, server, client } = await page()
    write('size', 'REJ')
    await settled()
    const later = storeOn(rig({ server, client }))
    await settled()
    later.saw(VIEW, server.rows(), later.turn())
    later.sawWaiting(['r1'], [listed(open('r1')?.id ?? '')], later.turn())
    write('size', 'ACC', { to: later })
    await settled()
    expect(open('r1')).toBeUndefined()
  })

  it('is taken back by "Undo" and asked for again by "Redo"', async () => {
    const { store, write, open, shown } = await page()
    write('size', 'REJ')
    await settled()
    store.undo(VIEW)
    await settled()
    expect(open('r1')).toBeUndefined()
    expect(store.seen().waitsIn('r1').size).toBe(0)
    expect(store.seen().told).toMatchObject({ code: 'withdrawn' })
    expect(store.seen().undoIn(VIEW.id)).toMatchObject({ canUndo: false, canRedo: true, now: null })
    store.redo(VIEW)
    await settled()
    expect(open('r1')).toMatchObject({ value: 'REJ' })
    expect(shown()).toBe('ACC')
    store.undo(VIEW)
    await settled()
    expect(open('r1')).toBeUndefined()
  })

  it('pressed while it is on its way, it is taken back too; the step before it stays for the next press', async () => {
    const { store, write, open, server } = await page()
    write('day', 'D1')
    await settled()
    write('size', 'REJ')
    store.undo(VIEW)
    await settled()
    expect(open('r1')).toBeUndefined()
    expect(server.records.get('r1')?.fields).toMatchObject({ day: 'D1', size: 'ACC' })
    store.undo(VIEW)
    await settled()
    expect(server.records.get('r1')?.fields).toMatchObject({ day: null, size: 'ACC' })
  })

  it('that was decided meanwhile is not taken back, and that is said', async () => {
    const { store, write, decide, server } = await page()
    write('size', 'REJ')
    await settled()
    decide('r1', true)
    store.undo(VIEW)
    await settled()
    expect(store.seen().told).toMatchObject({ code: 'decided' })
    expect(server.records.get('r1')?.fields.size).toBe('REJ')
    expect(store.seen().undoIn(VIEW.id)).toMatchObject({ canUndo: false, now: null })
  })

  it('an answer that is lost: the same request finds it again', async () => {
    const asking = askingServer()
    let isLost = true
    const { store, write, clock } = await page({
      ...{ server: asking.server },
      client: {
        ...asking.client,
        updateRecord: async (...all: Parameters<typeof asking.client.updateRecord>) => {
          const answer = await asking.client.updateRecord(...all)
          if (!isLost) return answer
          isLost = false
          return failure('network_error')
        },
      },
    })
    write('size', 'REJ')
    await settled()
    expect(store.seen().unsaved).toBe(1)
    await clock.pass(60_000)
    await settled()
    expect(store.seen().unsaved).toBe(0)
    expect(asking.proposals).toHaveLength(1)
    expect(store.seen().waitsIn('r1').get('size')).toMatchObject([{ value: 'REJ', isOwn: true }])
  })

  it('is taken back by what was typed without a connection, also when the page is loaded again', async () => {
    const asking = askingServer()
    let isOffline = false
    const made = await page({
      ...{ server: asking.server },
      client: {
        ...asking.client,
        updateRecord: (...all: Parameters<typeof asking.client.updateRecord>) =>
          isOffline
            ? Promise.resolve(failure('network_error'))
            : asking.client.updateRecord(...all),
      },
    })
    made.write('size', 'REJ')
    await settled()
    isOffline = true
    made.write('day', 'D1')
    await settled()
    made.write('size', 'ACC')
    made.store.flush()
    made.locks.releaseAll()
    isOffline = false
    // The page of before is gone: no time passes for it.
    const clock = createClock()
    const next = storeOn({ ...made, clock })
    made.see(next)
    await settled()
    await clock.pass(60_000)
    await settled()
    expect(asking.open('r1')).toBeUndefined()
    expect(asking.server.records.get('r1')?.fields).toMatchObject({ size: 'ACC', day: 'D1' })
    expect(next.seen()).toMatchObject({ unsaved: 0, problems: [] })
  })

  it('the button beside the cell takes it back, and "Undo" only says so, once', async () => {
    const { store, write, open, server } = await page()
    write('day', 'D1')
    await settled()
    write('size', 'REJ')
    await settled()
    const id = open('r1')?.id ?? ''
    store.withdraw({ view: VIEW, id, record: 'r1', path: 'size' })
    // Also while it is on its way.
    store.undo(VIEW)
    await settled()
    expect(open('r1')).toBeUndefined()
    expect(store.seen().waitsIn('r1').size).toBe(0)
    expect(server.records.get('r1')?.fields.day).toBe('D1')
    expect(store.seen().undoIn(VIEW.id).notice?.stayed).toMatchObject({ code: 'withdrawal' })
    store.undo(VIEW)
    await settled()
    expect(server.records.get('r1')?.fields.day).toBeNull()
    expect(store.seen().undoIn(VIEW.id).canUndo).toBe(false)
  })

  it.each(['the button', '"Undo"'])(
    'replaced in another tab, %s says so and shows the new one',
    async (by) => {
      const made = await page()
      const { store, write, open, server, client } = made
      write('size', 'REJ')
      await settled()
      const id = open('r1')?.id ?? ''
      const other = storeOn(rig({ server, client }))
      await settled()
      other.saw(VIEW, server.rows(), other.turn())
      write('size', 'REP', { to: other })
      await settled()
      if (by === '"Undo"') store.undo(VIEW)
      else store.withdraw({ view: VIEW, id, record: 'r1', path: 'size' })
      await settled()
      expect(open('r1')).toMatchObject({ value: 'REP' })
      expect(store.seen().told).toMatchObject({ code: 'replaced' })
      expect(store.seen().waitsIn('r1').get('size')).toEqual([
        expect.objectContaining({ id: open('r1')?.id, value: 'REP', isOwn: true }),
      ])
    },
  )

  it('taken back before its write has an answer, waits no more when that comes; typed again it does', async () => {
    const asking = askingServer()
    let isLost = true
    const made = await page(
      {
        client: {
          ...asking.client,
          updateRecord: async (...all: Parameters<typeof asking.client.updateRecord>) => {
            const answer = await asking.client.updateRecord(...all)
            return isLost ? failure('network_error') : answer
          },
        },
      },
      asking,
    )
    const { store, write, open, clock, readWaiting } = made
    write('size', 'REJ')
    await settled()
    await readWaiting()
    const id = open('r1')?.id ?? ''
    store.withdraw({ view: VIEW, id, record: 'r1', path: 'size' })
    await settled()
    isLost = false
    await clock.pass(60_000)
    await settled()
    expect(open('r1')).toBeUndefined()
    expect(store.seen().waitsIn('r1').size).toBe(0)
    write('size', 'REJ')
    await settled()
    expect(open('r1')).toMatchObject({ value: 'REJ' })
  })

  it('of which the answer came late is no version of this person: what others wrote is news', async () => {
    const asking = askingServer()
    let isLost = true
    const { store, write, clock, server } = await page({
      ...{ server: asking.server },
      client: {
        ...asking.client,
        updateRecord: async (...all: Parameters<typeof asking.client.updateRecord>) => {
          const answer = await asking.client.updateRecord(...all)
          if (!isLost) return answer
          isLost = false
          asking.server.byOther('r1', { day: 'THEIRS' })
          return failure('network_error')
        },
      },
    })
    write('size', 'REJ')
    write('day', 'MINE')
    await settled()
    await clock.pass(60_000)
    await settled()
    expect(server.records.get('r1')?.fields.day).toBe('THEIRS')
    expect(store.seen().problems).toHaveLength(1)
  })

  it('is none of what this person has written, beside what they have', () => {
    const cells = [
      { spot: SPOTS.day, text: 'D1', value: 'D1', bases: [''] },
      { spot: SPOTS.size, text: 'REJ', value: 'REJ', bases: ['ACC'] },
    ]
    const one: Pending = {
      ...{ ...fresh, id: 'w', kind: 'update', record: 'r1', view: VIEW.id, cells, near: [] },
      ...{ phase: 'sent', version: 1, at: 0, request: { id: 'q', version: 1 } },
    }
    const row = rowOfFields('r1', 2, { no: 'r1', day: 'D1', size: 'ACC' })
    const wrote = {
      ...{ operationId: 'q', record: row as never, warnings: [] },
      proposed: [{ id: 'p', recordId: 'r1', path: 'size', isNew: true }],
    }
    const views = new Map([[VIEW.id, VIEW]])
    const next = answered(
      { ...NOTHING, views, queue: [one] },
      one,
      { is: 'wrote', wrote },
      { now: 1, turn: 1, end: 2 },
    )
    expect([...(next.own[0]?.plains ?? [])]).toEqual([[spotKey(SPOTS.day), plainOf('D1')]])
  })
})

describe('what waits in the rows of a page', () => {
  const waiting = (store: WriteStore): readonly Waits[] =>
    store.seen().waitsIn('r1').get('size') ?? []

  it('in place of a colleague’s there is only what was asked for last, and then nothing', async () => {
    const { store, write, open, byColleague, readWaiting } = await page()
    byColleague('r1', 'REP')
    await readWaiting()
    expect(waiting(store)).toEqual([expect.objectContaining({ value: 'REP', isOwn: false })])
    write('size', 'REJ')
    await settled()
    expect(waiting(store)).toEqual([expect.objectContaining({ value: 'REJ', isOwn: true })])
    store.undo(VIEW)
    await settled()
    expect(open('r1')).toBeUndefined()
    expect(waiting(store)).toEqual([])
  })

  it('stays a colleague’s when this person types the same', async () => {
    const { store, write, byColleague, readWaiting } = await page()
    byColleague('r1', 'REJ')
    await readWaiting()
    write('size', 'REJ')
    await settled()
    expect(store.seen().told).toMatchObject({ code: 'waits' })
    expect(waiting(store)).toEqual([expect.objectContaining({ value: 'REJ', isOwn: false })])
  })

  it('of other companies stays beside it for whoever decides', async () => {
    const { store, write } = await page()
    store.sawWaiting(['r1'], [listed('theirs', { isOwn: false, canDecide: true })], store.turn())
    write('size', 'REP')
    await settled()
    expect(waiting(store).map(({ value }) => value)).toEqual(['REP', 'REJ'])
  })

  it('is known from the list, and what is done here after it was asked for says more', async () => {
    const { store, write, open } = await page()
    store.sawWaiting(['r1'], [listed('mine before')], store.turn())
    expect(waiting(store).map(({ id }) => id)).toEqual(['mine before'])
    const turn = store.turn()
    write('size', 'REP')
    await settled()
    const id = open('r1')?.id
    expect(waiting(store)).toEqual([expect.objectContaining({ id, value: 'REP', isOwn: true })])
    // It was on its way when that was typed: it does not know of it.
    store.sawWaiting(['r1'], [listed('mine before')], turn)
    expect(waiting(store).map((one) => one.id)).toEqual([id])
  })

  it('is gone when a later list has it no more: somebody has decided', async () => {
    const { store, write } = await page()
    write('size', 'REJ')
    await settled()
    expect(store.seen().hasWaiting).toBe(true)
    store.sawWaiting(['r1'], [], store.turn())
    expect(waiting(store)).toEqual([])
    expect(store.seen().hasWaiting).toBe(false)
  })

  it('stays their own when they type the same once more after the page was read', async () => {
    const { store, write, open } = await page()
    write('size', 'REJ')
    await settled()
    const id = open('r1')?.id ?? ''
    store.sawWaiting(['r1'], [listed(id)], store.turn())
    write('size', 'REJ')
    await settled()
    expect(waiting(store)).toEqual([expect.objectContaining({ id, isOwn: true })])
  })

  it('goes with the rights it was read with', async () => {
    const { store } = await page()
    const turn = store.turn()
    store.sawWaiting(['r1'], [listed('one')], store.turn())
    store.forgetRead()
    expect(waiting(store)).toEqual([])
    store.sawWaiting(['r1'], [listed('one')], turn)
    expect(waiting(store)).toEqual([])
  })

  it('a colleague’s is not taken back by typing what stands there: nothing is sent', async () => {
    const { store, write, server } = await page()
    store.sawWaiting(['r1'], [listed('theirs', { isOwn: false })], store.turn())
    write('size', 'ACC')
    await settled()
    expect(server.bodies.size).toBe(0)
    expect(store.seen()).toMatchObject({ unsaved: 0, told: null })
  })
})

/** A window has written these into the record, and tells the queue. `isLeft`: the page was left before the answer. */
async function inWindow(
  { store, server, client }: Page,
  cells: Readonly<Partial<Record<SpotName, string>>>,
  isLeft = false,
): Promise<void> {
  const row = server.rows().find(({ id }) => id === 'r1')
  if (row === undefined) throw new Error('no row')
  const changes = (Object.entries(cells) as [SpotName, string][]).map(([spot, value]) => ({
    ...{ spot: SPOTS[spot], value, text: value },
  }))
  const turn = store.turn()
  const request = newId()
  const from = { view: VIEW, record: 'r1', name: 'r1', request }
  if (isLeft) store.changed({ ...from, became: { is: 'under_way' } }, turn)
  const answer = await client.updateRecord('', '', 'r1', {
    ...{ requestId: request, person: PERSON, columns: VIEW.columns, proposes: true },
    ...{ version: row.version, changes: changesOf(changes) },
  })
  if (!answer.ok) throw new Error(answer.error.code)
  const { operationId: operation, record, warnings, proposed = [], withdrawn = [] } = answer.data
  const steps = changes.map(({ spot, value }) => ({
    ...{ spot, value: plainOf(value), bases: [plainOf(valueAt(row.values, spot))] },
  }))
  const asked = { proposed, withdrawn, changes }
  store.changed(
    {
      ...from,
      became: {
        ...{ is: 'written', operation, row: record, over: row.version, cells: steps },
        ...{ warnings, asked },
      },
    },
    turn,
  )
}

describe('what a window asks for (decision 242)', () => {
  const waitingFor = (store: WriteStore): readonly unknown[] =>
    (store.seen().waitsIn('r1').get('size') ?? []).map(({ value }) => value)

  it('is not saved, waits in the cell, and goes back and comes again with the two keys', async () => {
    const made = await page()
    const { store, open, shown, server } = made
    await inWindow(made, { size: 'REJ' })
    expect(waitingFor(store)).toEqual(['REJ'])
    expect(shown()).toBe('ACC')
    expect(store.seen()).toMatchObject({ savedAt: null, saved: [], told: { code: 'asked' } })
    store.undo(VIEW)
    await settled()
    expect(open('r1')).toBeUndefined()
    expect(waitingFor(store)).toEqual([])
    store.redo(VIEW)
    await settled()
    expect(open('r1')).toMatchObject({ value: 'REJ' })
    expect(server.records.get('r1')).toMatchObject({ version: 1 })
  })

  it.each([false, true])(
    'with the rest of it, which is written, is one step (left before the answer: %s)',
    async (isLeft) => {
      const made = await page()
      const { store, open, server } = made
      const day = (): unknown => server.records.get('r1')?.fields.day ?? null
      await inWindow(made, { day: 'D1', size: 'REJ' }, isLeft)
      expect([day(), open('r1')?.value, waitingFor(store)]).toEqual(['D1', 'REJ', ['REJ']])
      expect(store.seen().saved.map(({ spots }) => spots)).toEqual([[SPOTS.day]])
      expect(store.seen().savedAt).not.toBeNull()
      store.undo(VIEW)
      await settled()
      expect([day(), open('r1')?.value, waitingFor(store)]).toEqual([null, undefined, []])
      store.redo(VIEW)
      await settled()
      expect([day(), open('r1')?.value, waitingFor(store)]).toEqual(['D1', 'REJ', ['REJ']])
      expect(store.seen()).toMatchObject({ unsaved: 0, problems: [] })
    },
  )

  it('and waited already is no step: "Undo" goes on to what is older', async () => {
    const made = await page()
    const { store, byColleague, write, server } = made
    write('day', 'D1')
    await settled()
    byColleague('r1', 'REJ')
    await inWindow(made, { size: 'REJ' })
    expect(store.seen().told).toMatchObject({ code: 'waits' })
    store.undo(VIEW)
    await settled()
    expect(server.records.get('r1')?.fields.day).toBeNull()
  })
})

describe('one request of which a part is written and a part waits', () => {
  it('goes back with one press, and both parts come again with "Redo"', async () => {
    const asking = askingServer()
    let isRefused = true
    const made = await page({
      ...{ server: asking.server },
      client: {
        ...asking.client,
        updateRecord: (...all: Parameters<typeof asking.client.updateRecord>) => {
          if (!isRefused) return asking.client.updateRecord(...all)
          isRefused = false
          const fields = [{ path: 'day', code: 'pattern' }]
          return Promise.resolve(failure('validation_failed', { recordRefusal: { fields } }))
        },
      },
    })
    const { store, write, server } = made
    const fields = (): object => server.records.get('r1')?.fields ?? {}
    const waits = (): string | null | undefined =>
      asking.open('r1') === undefined ? 'nothing' : asking.open('r1')?.value
    write('day', 'D1')
    await settled()
    store.emptyBeside(store.seen().problems[0]?.id ?? '', [SPOTS.size])
    await settled()
    expect(fields()).toMatchObject({ day: 'D1', size: 'ACC' })
    expect(waits()).toBeNull()

    store.undo(VIEW)
    await settled()
    expect(fields()).toMatchObject({ day: null, size: 'ACC' })
    expect(waits()).toBe('nothing')

    store.redo(VIEW)
    await settled()
    expect(fields()).toMatchObject({ day: 'D1', size: 'ACC' })
    expect(waits()).toBeNull()
    expect(store.seen()).toMatchObject({ unsaved: 0, problems: [] })

    store.undo(VIEW)
    await settled()
    expect(fields()).toMatchObject({ day: null, size: 'ACC' })
    expect(waits()).toBe('nothing')
    expect(store.seen().undoIn(VIEW.id)).toMatchObject({ canUndo: false, canRedo: true })
  })
})

const RUNS = Number(process.env['ASKED_RUNS'] ?? 300)

/** Mulberry32. */
function randomOf(seed: number): () => number {
  let at = seed
  return () => {
    at = (at + 0x6d2b79f5) | 0
    let t = Math.imul(at ^ (at >>> 15), 1 | at)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('whatever is typed, undone and lost', () => {
  it(`the last word of the person waits or stands, and nothing is written over (${String(RUNS)} runs)`, async () => {
    for (let seed = 1; seed <= RUNS; seed += 1) {
      const random = randomOf(seed)
      const pick = <T>(all: readonly T[]): T => all[Math.floor(random() * all.length)] as T
      const asking = askingServer()
      const { server, open } = asking
      const { client } = asking
      /** A colleague has asked for something: an answer of before may come later than what was read. */
      let isUnread = false
      let pages = 0
      const clientOfPage = (): Rig['client'] => {
        pages += 1
        const mine = pages
        // Of a page that is gone nobody hears any more, nor does it ask for anything.
        const whileThere = <R>(answer: R): Promise<R> | R =>
          mine === pages ? answer : new Promise<R>(() => undefined)
        const lossy =
          <A extends readonly unknown[], R>(work: (...all: A) => Promise<R>) =>
          async (...all: A): Promise<R> => {
            await whileThere(null)
            if (random() < 0.15) return failure('network_error') as R
            const answer = await work(...all)
            return whileThere(random() < 0.15 ? (failure('network_error') as R) : answer)
          }
        /** Without its answer the button says that it could not; the page is as it was until it is read again. */
        const telling =
          <A extends readonly unknown[], R extends { readonly ok: boolean }>(
            work: (...all: A) => Promise<R>,
          ) =>
          async (...all: A): Promise<R> => {
            const answer = await lossy(work)(...all)
            isUnread ||= !answer.ok
            return answer
          }
        return {
          ...client,
          updateRecord: lossy(client.updateRecord),
          revertOperation: lossy(client.revertOperation),
          proposals: {
            withdraw: telling(client.proposals.withdraw),
            list: telling(client.proposals.list),
          },
        }
      }
      const made = await page({ client: clientOfPage() }, asking)
      const { clock } = made
      let { store } = made
      const waiting = (): readonly Waits[] => store.seen().waitsIn('r1').get('size') ?? []
      const write = (spot: SpotName, value: string): void => {
        made.write(spot, value, { to: store })
      }
      const did: string[] = []
      let last: string | null = null
      for (let step = 0; step < 12; step += 1) {
        const what = pick([
          ...['size', 'size', 'size', 'day', 'undo', 'redo', 'wait', 'rest'],
          ...['reload', 'button', 'colleague', 'read'],
        ])
        did.push(what)
        if (what === 'size') {
          last = pick(['ACC', 'REJ', 'REP'])
          did.push(last)
          write('size', last)
        } else if (what === 'reload') {
          store.flush()
          made.locks.releaseAll()
          store = storeOn({ ...made, client: clientOfPage() })
          made.see(store)
          await settled()
          await made.readWaiting(store)
        } else if (what === 'button') {
          const [one] = waiting()
          if (one?.isOwn !== true) continue
          store.withdraw({ view: VIEW, id: one.id, record: 'r1', path: 'size' })
          last = null
        } else if (what === 'colleague') {
          asking.byColleague('r1', pick(['REJ', 'REP']))
          last = null
          isUnread = true
        } else if (what === 'read') {
          await made.readWaiting(store)
        } else if (what === 'day') write('day', pick(['D1', 'D2']))
        else if (what === 'undo' || what === 'redo') {
          store[what](VIEW)
          last = null
        } else if (what === 'rest') await clock.pass(5000)
        else await settled()
      }
      for (let turn = 0; turn < 12; turn += 1) {
        await settled()
        await clock.pass(60_000)
      }
      await settled()
      const said = `seed ${String(seed)}: ${did.join(' ')}`
      expect(server.records.get('r1')?.fields.size, said).toBe('ACC')
      expect(store.seen(), said).toMatchObject({ waiting: 0, problems: [] })
      // What stands there typed over a colleague's says nothing of that: it is theirs.
      if (last !== null && open('r1')?.isColleague !== true)
        expect(open('r1')?.value ?? 'ACC', said).toBe(last)
      if (isUnread) await made.readWaiting(store)
      const there = open('r1')
      const now = there === undefined ? [] : [[there.id, there.value, there.isColleague !== true]]
      expect(
        waiting().map(({ id, value, isOwn }) => [id, value, isOwn]),
        said,
      ).toEqual(now)
    }
  }, 600_000)
})
