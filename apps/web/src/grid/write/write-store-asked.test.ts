import { describe, expect, it } from 'vitest'
import { askingServer } from './test-asked.ts'
import { failure, rig, rowOfFields, settled, SPOTS, storeOn, VIEW } from './test-writes.ts'
import type { Rig, SpotName } from './test-writes.ts'
import type { WriteStore } from './write-store.ts'

// What is typed over a value that only somebody else may replace (decision 0034 §7): it is asked for, and not written.

interface At {
  readonly to?: WriteStore
  readonly isAsked?: boolean
}
type Page = Omit<ReturnType<typeof askingServer>, 'server' | 'client'> &
  Rig & {
    readonly store: WriteStore
    readonly see: () => void
    readonly write: (spot: SpotName, value: string | null, at?: At) => void
    readonly shown: () => unknown
    readonly asked: () => unknown
  }
async function page(parts: Partial<Rig> = {}): Promise<Page> {
  const asking = askingServer()
  const { server = asking.server } = parts
  server.records.set('r1', { version: 1, fields: { no: 'r1', size: 'ACC' } })
  const one = rig({ client: asking.client, ...parts, server })
  const store = storeOn(one)
  await settled()
  const see = (to: WriteStore = store): void => {
    to.saw(VIEW, server.rows(), to.turn())
  }
  see()
  const write = (
    spot: SpotName,
    value: string | null,
    { to = store, isAsked = false }: At = {},
  ): void => {
    const row = server.rows().find(({ id }) => id === 'r1')
    if (row === undefined) throw new Error('no row')
    to.write(
      { view: VIEW, record: 'r1', spot: SPOTS[spot], row, isAsked },
      { text: value ?? '', value },
    )
  }
  const shown = (to: WriteStore = store): unknown =>
    to.seen().rowOf(rowOfFields('r1', 1, { no: 'r1', size: 'ACC' }), VIEW.id).values['size']
  const asked = (to: WriteStore = store): unknown => to.seen().asked.get('r1')?.places.get('size')
  return { ...asking, ...one, store, see, write, shown, asked }
}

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
    write('size', 'ACC', { to: later, isAsked: true })
    await settled()
    expect(open('r1')).toBeUndefined()
  })

  it('is taken back by "Undo" and asked for again by "Redo"', async () => {
    const { store, write, open, asked, shown } = await page()
    write('size', 'REJ')
    await settled()
    store.undo(VIEW)
    await settled()
    expect(open('r1')).toBeUndefined()
    expect(asked()).toBeNull()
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
    const { store, write, clock, asked } = await page({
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
    expect(asked()).toMatchObject({ value: 'REJ', isOwn: true })
  })

  it('the button beside the cell takes it back, and leaves nothing to be undone', async () => {
    const { store, write, open, asked } = await page()
    write('size', 'REJ')
    await settled()
    const id = open('r1')?.id ?? ''
    store.withdraw({ view: VIEW, id, record: 'r1', path: 'size' })
    await settled()
    expect(open('r1')).toBeUndefined()
    expect(asked()).toBeNull()
    expect(store.seen().undoIn(VIEW.id).canUndo).toBe(false)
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
      const lossy =
        <A extends readonly unknown[], R>(work: (...all: A) => Promise<R>) =>
        async (...all: A): Promise<R> => {
          if (random() < 0.15) return failure('network_error') as R
          const answer = await work(...all)
          return random() < 0.15 ? (failure('network_error') as R) : answer
        }
      const { client } = asking
      const { store, write, clock } = await page({
        server,
        client: {
          ...client,
          updateRecord: lossy(client.updateRecord),
          revertOperation: lossy(client.revertOperation),
          proposals: { withdraw: lossy(client.proposals.withdraw) },
        },
      })
      const did: string[] = []
      let last: string | null = null
      for (let step = 0; step < 12; step += 1) {
        const what = pick(['size', 'size', 'day', 'undo', 'redo', 'wait', 'rest'])
        did.push(what)
        if (what === 'size') {
          last = pick(['ACC', 'REJ', 'REP'])
          did.push(last)
          write('size', last)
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
      if (last !== null) expect(open('r1')?.value ?? 'ACC', said).toBe(last)
      const known = store.seen().asked.get('r1')?.places.get('size')
      expect(known?.value ?? null, said).toBe(open('r1')?.value ?? null)
    }
  })
})
