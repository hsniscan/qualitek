import { expect, it } from 'vitest'
import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { RevertedOperation } from '../api/records-client.ts'
import { createDecideRun, type Decided, type DecideRun } from './decide-run.ts'

// A yes to many values, part by part (decision 0034 §7): what the server says, and what becomes of it.

type Said = ErrorCode | { readonly codes?: readonly string[]; readonly already?: number }
const failed = (code: ErrorCode): ApiResult<never> => ({
  ok: false,
  error: { code, fields: [], retryAfterSeconds: null },
})
interface World {
  readonly run: DecideRun
  readonly sent: (readonly string[])[]
  readonly undos: string[]
  readonly waits: number[]
}
/** `says`: the answers in their order; after them everything is written. */
function world(
  says: readonly Said[] = [],
  undoSays: readonly (ErrorCode | readonly string[])[] = [],
  onSend: (run: DecideRun) => void = () => undefined,
): World {
  const [sent, undos, waits]: [(readonly string[])[], string[], number[]] = [[], [], []]
  const run = createDecideRun({
    parts: [
      ['a', 'b'],
      ['c', 'd', 'e'],
    ],
    send: (ids) => {
      const said = says[sent.length] ?? {}
      sent.push(ids)
      onSend(run)
      if (typeof said === 'string') return Promise.resolve(failed(said))
      const { codes = [], already = 0 } = said
      const done = ids.length - codes.length - already
      const skipped = codes.map((code) => ({ code }))
      const data: Decided = { done, already, skipped, operationId: done === 0 ? null : 'op' }
      return Promise.resolve({ ok: true, data })
    },
    undo: (operation) => {
      const said = undoSays[undos.length] ?? []
      undos.push(operation)
      if (typeof said === 'string') return Promise.resolve(failed(said))
      const skipped = said.map((id) => ({
        ...{ type: 't', id, key: null, code: 'changed', whole: false, fields: [] },
      }))
      const data: RevertedOperation = { operationId: 'back', reverted: 2, skipped }
      return Promise.resolve({ ok: true, data })
    },
    wait: (ms) => {
      waits.push(ms)
      return Promise.resolve()
    },
  })
  return { run, sent, undos, waits }
}

it('sends the parts one after the other, and says why of what was left', async () => {
  const codes = ['value_changed', 'decided', 'something_new']
  const { run, sent } = world([{ already: 1 }, { codes }])
  await run.start()
  expect(sent).toEqual([
    ['a', 'b'],
    ['c', 'd', 'e'],
  ])
  expect(run.state()).toMatchObject({
    ...{ phase: 'ended', answered: 5, done: 1, already: 1, reason: null, canGoOn: false },
    leftOut: { changed: 1, decided: 1, unfit: 1, gone: 0, closed: 0, same: 0 },
    operationId: 'op',
  })
})

it('sends a part without an answer again as it was, and goes on from there when it is asked', async () => {
  const silent = Array.from({ length: 5 }, (): Said => 'network_error')
  const { run, sent, waits } = world([{}, ...silent])
  await run.start()
  expect(waits).toHaveLength(4)
  expect(run.state()).toMatchObject({ answered: 2, isUnsure: true, canGoOn: true })
  await run.start()
  expect(sent.slice(1)).toEqual(Array.from({ length: 6 }, () => ['c', 'd', 'e']))
  expect(run.state()).toMatchObject({ answered: 5, done: 5, isUnsure: false, canGoOn: false })
  await run.start()
  expect(sent).toHaveLength(7)
})

it('stops after the part that is on its way', async () => {
  const { run, sent } = world([], [], (own) => {
    own.stop()
  })
  await run.start()
  expect(sent).toHaveLength(1)
  expect(run.state()).toMatchObject({ phase: 'ended', answered: 2, total: 5, isStopping: false })
})

it('ends where the server says no to all of it', async () => {
  const { run, sent } = world([{}, 'not_resumable'])
  await run.start()
  expect(sent).toHaveLength(2)
  expect(run.state()).toMatchObject({ reason: 'not_resumable', canGoOn: false, isUnsure: false })
})

it('undoes the yes once, counts records and says what stays', async () => {
  const { run, undos } = world([], ['internal_error', ['r1', 'r1', 'r2']])
  await run.start()
  await run.undo()
  expect(run.state()).toMatchObject({ phase: 'ended', undoReason: 'internal_error' })
  await run.undo()
  await run.undo()
  expect(undos).toEqual(['op', 'op'])
  expect(run.state()).toMatchObject({ phase: 'undone', undone: { reverted: 2, kept: 2 } })
})

it('has nothing to undo where nothing was written', async () => {
  const { run, undos } = world([
    { already: 2 },
    { codes: ['forbidden', 'not_found', 'same_place'] },
  ])
  await run.start()
  await run.undo()
  expect(undos).toEqual([])
  expect(run.state().leftOut).toMatchObject({ closed: 1, gone: 1, same: 1 })
})
