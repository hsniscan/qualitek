import { waits } from '../../proposals/test-proposals.ts'
import { plainOf } from './cell-spot.ts'
import type { WriteClient } from './write-store.ts'
import { createServer, fieldsIn, type Rig } from './test-writes.ts'

// A server on which nobody writes over a `size` that is there without the yes of somebody else (decision 0034 §7).

export interface TestProposal {
  readonly id: string
  readonly record: string
  readonly value: string | null
  /** What stood there; left out: 'ACC'. */
  readonly before?: string | null
  readonly isColleague?: true
  status: 'open' | 'withdrawn' | 'accepted' | 'rejected'
}

/** What the real one does with such a value, and no more: one cell of a request is asked for, the others are written. */
export function askingServer(): {
  readonly server: Rig['server']
  readonly client: Pick<WriteClient, 'createRecord' | 'updateRecord' | 'revertOperation'> &
    Required<Pick<WriteClient, 'proposals'>>
  readonly proposals: TestProposal[]
  readonly open: (record: string) => TestProposal | undefined
  readonly decide: (record: string, isYes: boolean) => void
  /** Somebody else of the same company asks for it: what waited there is taken back. */
  readonly byColleague: (record: string, value: string) => void
} {
  const server = createServer()
  const proposals: TestProposal[] = []
  const sizeOf = (record: string): string | null => server.records.get(record)?.fields.size ?? null
  const open = (record: string): TestProposal | undefined =>
    proposals.find((one) => one.record === record && one.status === 'open')
  const end = (one: TestProposal | undefined, status: TestProposal['status']): void => {
    if (one !== undefined) one.status = status
  }
  const updateRecord: WriteClient['updateRecord'] = async (project, type, record, asked) => {
    const fields = fieldsIn(asked.changes)
    const { size } = fields
    const id = `asked ${asked.requestId}`
    const stands = sizeOf(record)
    const isKnown = proposals.some((one) => one.id === id)
    const now = server.records.get(record)
    const isRight = now?.version === asked.version && now.isDeleted !== true
    if (size === undefined || asked.proposes !== true || stands === null || (!isRight && !isKnown))
      return server.update(project, type, record, asked)
    // What is written beside it, by the same request.
    const rest = Object.fromEntries(
      Object.entries(asked.changes).filter(([name]) => name !== 'size'),
    )
    const isMixed = Object.keys(rest).length > 0
    const beside = isMixed
      ? await server.update(project, type, record, {
          ...asked,
          changes: rest,
        })
      : null
    if (beside?.ok === false) return beside
    const row = server.rows().find((one) => one.id === record)
    const answer = {
      operationId: beside?.data.operationId ?? null,
      ...{ record: row ?? null, warnings: [] },
    }
    const told = (proposed: object): Awaited<ReturnType<WriteClient['updateRecord']>> =>
      ({ ok: true, data: { ...answer, ...proposed } }) as never
    const said = (one: string, isNew: boolean): object => ({
      proposed: [{ id: one, recordId: record, path: 'size', isNew }],
    })
    if (isKnown) return Promise.resolve(told({ ...said(id, true), replayed: true }))
    const before = open(record)
    if (plainOf(size) === plainOf(stands)) {
      end(before, 'withdrawn')
      const withdrawn =
        before === undefined ? {} : { withdrawn: [{ recordId: record, path: 'size' }] }
      return Promise.resolve(told({ proposed: [], ...withdrawn }))
    }
    if (before?.value === size) return Promise.resolve(told(said(before.id, false)))
    end(before, 'withdrawn')
    proposals.push({ id, record, value: size, before: stands, status: 'open' })
    return Promise.resolve(told(said(id, true)))
  }
  return {
    ...{ server, proposals, open },
    decide: (record, isYes) => {
      const one = open(record)
      if (one === undefined) return
      if (isYes) server.byOther(record, { size: one.value })
      end(one, isYes ? 'accepted' : 'rejected')
    },
    byColleague: (record, value) => {
      end(open(record), 'withdrawn')
      const id = `theirs ${String(proposals.length)}`
      proposals.push({ id, record, value, isColleague: true, status: 'open' })
    },
    client: {
      ...{ updateRecord, createRecord: server.create, revertOperation: server.revert },
      proposals: {
        list: (_project, _type, { recordIds = [] }) => {
          const found = proposals
            .filter(({ record, status }) => status === 'open' && recordIds.includes(record))
            .map(({ id, record, value, before = 'ACC', isColleague = false }) =>
              waits(id, record, {
                ...{ path: 'size', value, before, canDecide: false, canWithdraw: !isColleague },
                isChanged: sizeOf(record) !== before,
              }),
            )
          const data = { proposals: found, hasMore: false, fields: {}, lists: {}, stamp: '' }
          return Promise.resolve({ ok: true, data })
        },
        withdraw: (_project, _type, { ids }) => {
          const found = ids.flatMap((id) => proposals.find((one) => one.id === id) ?? [])
          const isBack = ({ status }: TestProposal): boolean =>
            status === 'open' || status === 'withdrawn'
          const back = found.filter(isBack)
          for (const one of back) one.status = 'withdrawn'
          const withdrawn = back.map(({ id }) => id)
          const skipped = ids
            .filter((id) => !withdrawn.includes(id))
            .map((id) => ({
              id,
              code: found.some((one) => one.id === id) ? 'decided' : 'not_found',
            }))
          return Promise.resolve({ ok: true, data: { withdrawn, skipped } })
        },
      },
    },
  }
}
