import { describe, expect, it } from 'vitest'
import type { Bound, BindSent } from '../../api/bind-schema.ts'
import type { ApiResult, ErrorCode } from '../../api/contract.ts'
import type { RevertedOperation, Reversal } from '../../api/records-client.ts'
import { createBindRun, type BindRun } from './bind-run.ts'

// Linking a text on many records, part by part (decision 0034 §4a): what the server says, and what becomes of it.

type Said = ErrorCode | { readonly written?: number; readonly codes?: readonly string[] }
const failed = (code: ErrorCode): ApiResult<never> => ({
  ok: false,
  error: { code, fields: [], retryAfterSeconds: null },
})
interface World {
  readonly run: BindRun
  readonly sent: BindSent[]
  readonly undos: (Reversal & { readonly operation: string })[]
  readonly waits: number[]
}
/** `says`: the answers in their order; after them everything is written. */
function world(
  count: number,
  says: readonly Said[] = [],
  undoSays: readonly (ErrorCode | { readonly reverted: number; readonly kept: number })[] = [],
  onSend: (run: BindRun) => void = () => undefined,
): World {
  const [sent, undos, waits]: [BindSent[], World['undos'], number[]] = [[], [], []]
  let ids = 0
  const run = createBindRun({
    client: {
      bindTexts: (_project, _type, asked) => {
        const said = says[sent.length] ?? {}
        sent.push(asked)
        onSend(run)
        if (typeof said === 'string') return Promise.resolve(failed(said))
        const { codes = [], written = asked.items.length - codes.length } = said
        const skipped = codes.map((code, at) => ({ id: `s${String(at)}`, code, fields: [] }))
        const data: Bound = { operationId: written === 0 ? null : 'op', written, skipped }
        return Promise.resolve({ ok: true, data })
      },
      revertOperation: (_project, operation, asked) => {
        const said = undoSays[undos.length] ?? { reverted: count, kept: 0 }
        undos.push({ ...asked, operation })
        if (typeof said === 'string') return Promise.resolve(failed(said))
        const one = { type: 't', id: 'r', key: null, code: 'changed', whole: true, fields: [] }
        const data: RevertedOperation = {
          ...{ operationId: 'back', reverted: said.reverted },
          skipped: Array.from({ length: said.kept }, () => one),
        }
        return Promise.resolve({ ok: true, data })
      },
    },
    ...{ projectId: 'p', type: 't' },
    asked: {
      ...{ person: 'me', path: 'keepers[1]', text: 'K-1', party: null },
      ...{ name: { tr: 'Bakıcı 2' }, target: { id: 'k', version: 3 } },
    },
    items: Array.from({ length: count }, (_, at) => ({ id: `r${String(at)}`, version: 1 })),
    newId: () => `id${String((ids += 1))}`,
    wait: (ms) => {
      waits.push(ms)
      return Promise.resolve()
    },
  })
  return { run, sent, undos, waits }
}

describe('linking a text on many records', () => {
  it('sends a thousand at a time, all of them as one operation', async () => {
    const { run, sent } = world(2500)
    await run.start()
    expect(sent.map(({ items }) => items.length)).toEqual([1000, 1000, 500])
    expect(new Set(sent.flatMap(({ items }) => items.map(({ id }) => id))).size).toBe(2500)
    expect(new Set(sent.map((one) => JSON.stringify({ ...one, items: null }))).size).toBe(1)
    expect(run.state()).toMatchObject({
      ...{ phase: 'ended', done: 2500, written: 2500, reason: null, operationId: 'op' },
      ...{ isUnsure: false, canGoOn: false },
    })
  })

  it('counts why some were left as they are, and keeps the operation of a part before', async () => {
    const codes = ['text_changed', 'version_conflict', 'record_deleted', 'forbidden', 'too_many']
    const { run } = world(1001, [{ codes }, { written: 0, codes: ['not_found'] }])
    await run.start()
    expect(run.state()).toMatchObject({
      ...{ written: 995, operationId: 'op' },
      leftOut: { changed: 4, closed: 1, unfit: 1 },
    })
  })

  it('sends a part without an answer again as it was, and waits while the server is busy', async () => {
    const { run, sent, waits } = world(3, ['network_error', 'service_busy'])
    await run.start()
    expect(sent).toHaveLength(3)
    expect([sent[1], sent[2]]).toEqual([sent[0], sent[0]])
    expect(waits).toHaveLength(2)
    expect(run.state()).toMatchObject({ written: 3, isUnsure: false, reason: null })
  })

  it('does not say that nothing was written when the answer was lost and the record is another one then', async () => {
    const lost = world(3, ['network_error', 'target_changed'])
    await lost.run.start()
    expect(lost.run.state()).toMatchObject({
      ...{ written: 0, reason: 'target_changed', isUnsure: true },
      ...{ operationId: null, canGoOn: false },
    })
    const known = world(3, ['target_changed'])
    await known.run.start()
    expect(known.run.state()).toMatchObject({ reason: 'target_changed', isUnsure: false })
  })

  it('goes on with the same part once it is asked to, after no answer came at all', async () => {
    const says = [{}, ...Array.from({ length: 5 }, () => 'network_error' as const)]
    const { run, sent } = world(1500, says)
    await run.start()
    expect(run.state()).toMatchObject({
      ...{ phase: 'ended', done: 1000, written: 1000, reason: 'network_error' },
      ...{ isUnsure: true, canGoOn: true },
    })
    await run.start()
    expect(sent.at(-1)).toEqual(sent[1])
    expect(run.state()).toMatchObject({ done: 1500, written: 1500, reason: null, isUnsure: false })
  })

  it('stops after the part that is on its way', async () => {
    const { run, sent } = world(2500, [], [], (one) => {
      one.stop()
    })
    await run.start()
    expect(sent).toHaveLength(1)
    expect(run.state()).toMatchObject({
      ...{ phase: 'ended', done: 1000, written: 1000, reason: null, isStopping: false },
    })
  })

  it('sends nothing more once nobody looks', async () => {
    const { run, sent } = world(2500, [], [], (one) => {
      one.leave()
    })
    await run.start()
    expect(sent).toHaveLength(1)
  })

  it('ends where the server refuses, and keeps what was written before', async () => {
    const { run, sent } = world(2500, [{}, 'not_resumable'])
    await run.start()
    expect(sent).toHaveLength(2)
    expect(run.state()).toMatchObject({
      ...{ written: 1000, done: 1000, reason: 'not_resumable', isUnsure: false },
      ...{ canGoOn: false, operationId: 'op' },
    })
  })
})

describe('undoing that', () => {
  it('undoes all of it, and says how many were changed since', async () => {
    const { run, undos } = world(3, [], ['network_error', { reverted: 2, kept: 1 }])
    await run.start()
    await run.undo()
    expect(undos.map(({ operation }) => operation)).toEqual(['op', 'op'])
    expect(undos[1]).toEqual(undos[0])
    expect(run.state()).toMatchObject({ phase: 'undone', undone: { reverted: 2, kept: 1 } })
  })

  it('can be asked once more with the same request when no answer came', async () => {
    const { run, undos } = world(
      3,
      [],
      Array.from({ length: 5 }, () => 'network_error' as const),
    )
    await run.start()
    await run.undo()
    expect(run.state()).toMatchObject({ phase: 'ended', undoReason: 'network_error', written: 3 })
    await run.undo()
    expect(new Set(undos.map(({ requestId }) => requestId)).size).toBe(1)
    expect(run.state().phase).toBe('undone')
  })

  it('takes one that somebody has undone already for undone', async () => {
    const { run } = world(3, [], ['already_reverted'])
    await run.start()
    await run.undo()
    expect(run.state()).toMatchObject({ phase: 'undone', undone: { reverted: 3, kept: 0 } })
  })
})
