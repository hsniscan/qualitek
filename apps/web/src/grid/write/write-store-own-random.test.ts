import { describe, expect, it, vi } from 'vitest'
import type { ApiResult } from '../../api/contract.ts'
import type * as OwnChanges from './own-changes.ts'
import type { StepCell } from './steps.ts'
import { asCells, asChanges } from './test-window.ts'
import {
  createClock,
  createServer,
  failure,
  newId,
  PERSON,
  rig,
  settled,
  SPOT_NAMES,
  SPOTS,
  storeOn,
  VIEW,
  type SpotName,
} from './test-writes.ts'
import type { SeenRow } from './writes-seen.ts'

// One record, and the definition of its table changes again and again while something is on its way: the lists are read
// before a write and come after it (decision 0024, section 4). Alone, nobody is ever asked whether somebody else's value
// is to stay; with somebody else, no number is written over a version of theirs that was not on the screen.

/** What the queue takes for the person's own. */
const heardOf = vi.hoisted((): { own: OwnChanges.OwnChange[] } => ({ own: [] }))
vi.mock('./own-changes.ts', async (load) => {
  const real = await load<typeof OwnChanges>()
  const withOwnChange: typeof real.withOwnChange = (all, change) => {
    heardOf.own.push(change)
    return real.withOwnChange(all, change)
  }
  return { ...real, withOwnChange }
})

const ID = 'r1'

function randomOf(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface World {
  readonly isAlone: boolean
  readonly counts: Map<string, number>
}
async function play(seed: number, { isAlone, counts }: World): Promise<void> {
  const random = randomOf(seed)
  const count = (name: string): void => {
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const [server, clock] = [createServer(), createClock()]
  server.records.set(ID, { version: 1, fields: { no: 'N', day: 'D', size: 'S', heat: 'H' } })
  const versionNow = (): number => server.records.get(ID)?.version ?? 0
  heardOf.own = []
  /** Versions that somebody else has made. */
  const theirs = new Set<number>()
  /** By number that was typed: the version that was on the screen then. */
  const typedOver = new Map<string, number>()
  const wrong: string[] = []
  /** The server does what it is asked to undo, and fails all the same: in the end nobody knows. */
  let isStorm = false

  const travel = <T>(
    work: () => Promise<ApiResult<T>>,
    {
      mayLose,
      isFailing = () => false,
    }: { readonly mayLose: boolean; readonly isFailing?: () => boolean },
  ): Promise<ApiResult<T>> =>
    new Promise((resolve) => {
      clock.after(random() * 400, () => {
        void work().then((result) => {
          const isLost = random() < 0.1 && mayLose
          if (isLost) count('answer lost')
          if (!result.ok) count(result.error.code)
          clock.after(random() * 400, () => {
            resolve(
              isFailing() ? failure('internal_error') : isLost ? failure('network_error') : result,
            )
          })
        })
      })
    })
  const update: typeof server.update = async (...asked) => {
    const before = versionNow()
    const result = await server.update(...asked)
    const { no } = asked[3].changes as { readonly no?: string }
    const over = typedOver.get(no ?? '')
    if (no === undefined || over === undefined || versionNow() === before) return result
    const unseen = [...theirs].filter((version) => version > over)
    if (unseen.length > 0) wrong.push(`${no}, typed over ${String(over)}: ${unseen.join()}`)
    return result
  }
  const store = storeOn(
    rig({
      ...{ server, clock },
      client: {
        updateRecord: (...asked) => travel(() => update(...asked), { mayLose: true }),
        createRecord: server.create,
        // Undone just after the definition has changed, it goes over a version that is not known: of an answer that comes
        // the second time nobody can say then whether somebody was in between, and they are asked.
        revertOperation: (...asked) =>
          travel(() => server.revert(...asked), { mayLose: !isAlone, isFailing: () => isStorm }),
      },
    }),
  )
  await settled()

  let page: SeenRow | undefined = server.rows()[0]
  let [look, shown, serial] = [0, 0, 0]
  const read = (): void => {
    const [turn, rows, then] = [store.turn(), server.rows(), look]
    clock.after(random() * 900, () => {
      if (then === look && turn > shown) {
        shown = turn
        page = rows[0]
      }
      store.saw(VIEW, rows, turn)
    })
  }
  const next = (): string => {
    serial += 1
    return `v${String(serial)}`
  }
  const last = new Map<SpotName, string>()
  const type = (): void => {
    if (page === undefined) return
    const spot = random() < 0.4 ? 'no' : (SPOT_NAMES[Math.floor(random() * 5)] ?? 'no')
    const [row, value] = [store.seen().rowOf(page, VIEW.id), next()]
    if (row.version < versionNow()) count('typed over an older row')
    if (spot === 'no') typedOver.set(value, row.version)
    last.set(spot, value)
    store.write({ view: VIEW, record: ID, spot: SPOTS[spot], row }, { text: value, value })
  }
  /** A window changes two cells: the queue hears of it, also when the definition has changed since. */
  const inWindow = async (): Promise<void> => {
    if (store.seen().heldFrom(ID) !== null) return
    count('window')
    const [asked, request, over] = [store.turn(), newId(), versionNow()]
    const cells = { no: next(), day: next() }
    const { fields = {} } = server.records.get(ID) ?? {}
    const frame = { requestId: request, person: PERSON, columns: VIEW.columns, version: over }
    const body = { ...frame, changes: asChanges(cells) }
    const first = await server.update('', '', ID, body)
    if (!first.ok) return
    if (random() < 0.5) change()
    await clock.pass(random() * 400)
    if (!isAlone && random() < 0.5) byOther()
    // The first answer was lost: this one has what was written since.
    const isSecond = random() < 0.5
    const result = isSecond ? await server.update('', '', ID, body) : first
    if (!result.ok) return
    const { operationId: operation, record: row } = result.data
    const written: readonly StepCell[] = asCells(cells, fields)
    const became = { is: 'written', operation, row, over, cells: written, warnings: [] } as const
    store.changed({ view: VIEW, record: ID, request, became }, asked)
    for (const [spot, value] of Object.entries(cells)) last.set(spot as SpotName, value)
  }
  const change = (): void => {
    count('definition')
    look += 1
    page = undefined
    store.forgetRead()
    read()
  }

  const byOther = (): void => {
    server.byOther(ID, { [SPOT_NAMES[Math.floor(random() * 5)] ?? 'no']: `o${next()}` })
    theirs.add(versionNow())
  }
  /** Until it is given up; then the list is read again, somebody else writes, and they press once more. */
  const undoInStorm = async (): Promise<void> => {
    count('storm')
    isStorm = true
    store.undo(VIEW)
    await clock.pass(90_000)
    isStorm = false
    read()
    await clock.pass(1000)
    if (random() < 0.7) byOther()
    store.undo(VIEW)
    if (random() < 0.5) type()
  }

  let isUndone = false
  for (let i = 0; i < 14; i += 1) {
    const luck = random()
    if (luck < 0.45) type()
    else if (luck < 0.63) change()
    else if (luck < 0.72) read()
    else if (luck < 0.77) {
      isUndone = true
      count('undo')
      if (!isAlone && random() < 0.3) await undoInStorm()
      else store.undo(VIEW)
    } else if (luck < 0.8) await inWindow()
    else if (luck < 0.88 && !isAlone) byOther()
    await clock.pass(random() * 500)
  }
  await clock.pass(120_000)
  expect(wrong).toEqual([])
  expect(
    heardOf.own.filter(({ version }) => theirs.has(version) || version > versionNow()),
  ).toEqual([])
  const { problems, unsaved } = store.seen()
  for (const { trouble } of problems) count(`asked ${trouble?.asks ?? trouble?.code ?? ''}`)
  if (!isAlone) return
  expect(problems.map(({ trouble }) => trouble)).toEqual([])
  expect(unsaved).toBe(0)
  if (isUndone) return
  for (const [spot, value] of last) expect(server.records.get(ID)?.fields[spot]).toBe(value)
}

/** More of them: OWN_RUNS=50000 */
const RUNS = Number(process.env['OWN_RUNS'] ?? 1500)
const all = async (isAlone: boolean): Promise<ReadonlyMap<string, number>> => {
  const counts = new Map<string, number>()
  for (let seed = 1; seed <= RUNS; seed += 1) {
    try {
      await play(seed, { isAlone, counts })
    } catch (error) {
      throw new Error(`seed ${String(seed)}`, { cause: error })
    }
  }
  return counts
}

describe('the definition changes while something is on its way', () => {
  const happened = [
    ...['typed over an older row', 'version_conflict', 'definition', 'answer lost'],
    ...['undo', 'window'],
  ]
  it('alone they are asked nothing, and all they have typed is written', async () => {
    const counts = await all(true)
    for (const name of happened) expect(counts.get(name) ?? 0, name).toBeGreaterThan(5)
  }, 600_000)

  it('with somebody else no number goes over what they have not seen', async () => {
    const counts = await all(false)
    for (const name of [...happened, 'storm', 'asked beside', 'asked cell'])
      expect(counts.get(name) ?? 0, name).toBeGreaterThan(5)
  }, 600_000)
})
