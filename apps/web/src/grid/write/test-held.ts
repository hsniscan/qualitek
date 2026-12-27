import type { ApiResult } from '../../api/contract.ts'
import type {
  RecordChange,
  Reversal,
  RevertedOperation,
  WroteRecord,
} from '../../api/records-client.ts'
import {
  createServer,
  failure,
  rig,
  rowOfFields,
  settled,
  SPOTS,
  storeOn,
  VIEW,
  type Rig,
  type Server,
  type SpotName,
} from './test-writes.ts'
import type { Notice } from './undo-notice.ts'
import type { UndoSeen } from './undoing.ts'
import type { WriteView } from './write-state.ts'
import type { CellAt, WriteClient, WriteStore } from './write-store.ts'

// A queue whose requests wait until the test answers them.

const SECOND = 1000

export type Answer = ApiResult<WroteRecord>
export interface Call extends RecordChange {
  readonly id: string
  readonly at: number
  readonly answer: (result?: Answer) => Promise<void>
  /** The server does it, and nobody is told. */
  readonly reach: () => Promise<Answer>
}

/** Something is to be undone. */
export interface UndoCall extends Reversal {
  readonly operation: string
  readonly answer: (result?: ApiResult<RevertedOperation>) => Promise<void>
  /** The server does it, and nobody is told. */
  readonly reach: () => Promise<ApiResult<RevertedOperation>>
}

export interface Held extends Rig {
  readonly undos: readonly UndoCall[]
  readonly lastUndo: () => UndoCall
  readonly store: WriteStore
  readonly calls: readonly Call[]
  /** In the first table, or in another one. */
  readonly at: (record: string, spot: SpotName, view?: WriteView) => CellAt
  readonly write: (record: string, spot: SpotName, value: string | null, view?: WriteView) => void
  /** The table is read again. */
  readonly refresh: () => void
  readonly last: () => Call
  readonly state: (record: string, spot: SpotName) => string | undefined
}

/** A store whose requests wait until the test answers them. `answer()`: as the server does. */
export async function held(
  fields: Parameters<Server['byOther']>[1] = {},
  names: Partial<Pick<WriteClient, 'resolve' | 'options'>> = {},
): Promise<Held> {
  const server = createServer()
  for (const id of ['r1', 'r2', 'r3'])
    server.records.set(id, { version: 1, fields: { no: id, size: 'S', ...fields } })
  const calls: Call[] = []
  const hold =
    (send: (id: string, asked: RecordChange) => Promise<Answer>) =>
    (id: string, asked: RecordChange): Promise<Answer> =>
      new Promise((resolve) => {
        const answer = async (result?: Answer): Promise<void> => {
          resolve(result ?? (await send(id, asked)))
          await settled()
        }
        calls.push({ ...asked, id, answer, at: all.clock.now(), reach: () => send(id, asked) })
      })
  const update = hold((id, asked) => server.update('', '', id, asked))
  const create = hold((_id, asked) => server.create('', '', asked as never))
  const undos: UndoCall[] = []
  const all = rig({
    server,
    client: {
      ...names,
      revertOperation: (_project, operation, asked) =>
        new Promise((resolve) => {
          const send = (): Promise<ApiResult<RevertedOperation>> =>
            server.revert('', operation, asked)
          const answer: UndoCall['answer'] = async (result) => {
            resolve(result ?? (await send()))
            await settled()
          }
          undos.push({ ...asked, operation, answer, reach: send })
        }),
      updateRecord: (_project, _type, id, asked) => update(id, asked),
      createRecord: (_project, _type, asked) => create(asked.id, asked as never),
    },
  })
  const store = storeOn(all)
  await settled()
  const at = (record: string, spot: SpotName, view = VIEW): CellAt => {
    const stored = server.records.get(record)
    const row =
      stored === undefined ? null : rowOfFields(record, stored.version, stored.fields, view)
    return { view, record, spot: SPOTS[spot], ...(row === null ? {} : { row }) }
  }
  const write = (record: string, spot: SpotName, value: string | null, view = VIEW): void => {
    store.write(at(record, spot, view), { text: value ?? '', value })
  }
  const refresh = (): void => {
    store.saw(VIEW, server.rows(), store.turn())
  }
  const last = (): Call => {
    const call = calls.at(-1)
    if (call === undefined) throw new Error('nothing was sent')
    return call
  }
  const lastUndo = (): UndoCall => {
    const call = undos.at(-1)
    if (call === undefined) throw new Error('nothing was asked to be undone')
    return call
  }
  const state = (record: string, spot: SpotName): string | undefined =>
    store.seen().cellAt(record, SPOTS[spot])?.state
  return { ...all, store, calls, undos, lastUndo, at, write, refresh, last, state }
}
export const stored = (server: Server, id: string, spot: SpotName): string | null | undefined =>
  server.records.get(id)?.fields[spot]
export const firstOf = (store: WriteStore): string => store.seen().problems[0]?.id ?? ''
export const problemsOf = (
  store: WriteStore,
): readonly (readonly [string, string | undefined, unknown])[] =>
  store
    .seen()
    .problems.map(({ record, trouble, cells }) => [
      record,
      trouble?.asks ?? trouble?.code,
      cells.map(({ text }) => text).join(),
    ])

/** The server fails five times: nobody knows whether the write that goes now is written. */
export async function failFive({ calls, clock }: Pick<Held, 'calls' | 'clock'>): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await calls.at(-1)?.answer(failure('internal_error'))
    await clock.pass(15 * SECOND)
  }
}

// --- undone and done again
export const seenIn = ({ store }: Pick<Held, 'store'>, view = VIEW): UndoSeen =>
  store.seen().undoIn(view.id)
export const noticeOf = (one: Pick<Held, 'store'>): Notice | null => seenIn(one).notice
export const undo = ({ store }: Pick<Held, 'store'>): void => {
  store.undo(VIEW)
}
export const redo = ({ store }: Pick<Held, 'store'>): void => {
  store.redo(VIEW)
}
export const shownAt = (one: Held, record: string, spot: SpotName): unknown => {
  const cell = one.store.seen().cellAt(record, SPOTS[spot])
  return cell === undefined ? stored(one.server, record, spot) : cell.value
}
/** Typed and saved. */
export async function saved(
  one: Held,
  record: string,
  spot: SpotName,
  value: string | null,
): Promise<void> {
  one.write(record, spot, value)
  await one.last().answer()
}
export const codeOf = (one: Held): string | undefined => noticeOf(one)?.stayed?.code
/** Whatever is on its way has its answer, and all that goes after it. */
export async function answerAll({ calls, undos }: Pick<Held, 'calls' | 'undos'>): Promise<void> {
  let [written, undone] = [Math.max(0, calls.length - 1), Math.max(0, undos.length - 1)]
  while (written < calls.length || undone < undos.length) {
    const [call, back] = [calls[written], undos[undone]]
    if (call !== undefined) written += 1
    if (back !== undefined) undone += 1
    await call?.answer()
    await back?.answer()
  }
}
