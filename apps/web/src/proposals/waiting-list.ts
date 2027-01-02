import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { Proposal, ProposalGroup, ProposalsAsked } from '../api/proposals-schema.ts'
import type { ProposalsClient } from '../api/proposals-client.ts'
import { ALL, contested, groupsWithin, usableFilter, type WaitingFilter } from './proposals.ts'

// Reads what waits for the yes of this person: first by company and upload, then the values of one after the other, a
// page at a time (decision 0034 §7). It knows no React and no words.

/** Read on by itself until there are so many, or it was asked so often: many uploads may have a few values each. */
const ENOUGH = { values: 100, requests: 5 } as const

export type Unread = ErrorCode | 'outdated'
export interface WaitingState {
  readonly filter: WaitingFilter
  /** All of them, whatever the filter says; null: not read yet. */
  readonly groups: readonly ProposalGroup[] | null
  /** By `like`. */
  readonly rows: ReadonlyMap<string, readonly Proposal[]>
  /** Places more than one value waits for, by `spotOf`. */
  readonly spots: ReadonlyMap<string, readonly Proposal[]>
  /** While it is, not all is known of the rows that are there already. */
  readonly isReading: boolean
  readonly hasMore: boolean
  readonly failed: Unread | null
}
export interface WaitingList {
  readonly state: () => WaitingState
  readonly subscribe: (listener: () => void) => () => void
  /** From the beginning, with this filter, as far as anything waits for it. */
  readonly read: (filter: WaitingFilter) => Promise<void>
  /** Further; also once more where it has failed. */
  readonly more: () => Promise<void>
  readonly stop: () => void
}
/** Null: nobody waits for it any more. */
export type Ask = <T extends { readonly stamp: string }>(
  send: () => Promise<ApiResult<T>>,
  isWanted: () => boolean,
) => Promise<ApiResult<T> | null>

export interface WaitingListOptions {
  readonly client: Pick<ProposalsClient, 'groups' | 'list'>
  readonly projectId: string
  readonly type: string
  /** Of the table it was opened from. */
  readonly stamp: string
  readonly ask: Ask
}

const START: WaitingState = {
  ...{ filter: ALL, groups: null, rows: new Map(), spots: new Map() },
  ...{ isReading: true, hasMore: false, failed: null },
}

export function createWaitingList(options: WaitingListOptions): WaitingList {
  const { client, projectId, type, stamp, ask } = options
  const listeners = new Set<() => void>()
  let state = START
  /** Another number: what is on its way is not wanted any more. */
  let turn = 0
  /** Of the groups of the filter: those that are read to their end. */
  let whole: ReadonlySet<string> = new Set()
  /** All that was told of the records on the list, also by other groups. */
  let known: readonly Proposal[] = []
  const change = (next: Partial<WaitingState>): void => {
    state = { ...state, ...next }
    for (const listener of [...listeners]) listener()
  }

  /** Null: it ends here, and why is said. */
  async function told<T extends { readonly stamp: string }>(
    own: number,
    send: () => Promise<ApiResult<T>>,
  ): Promise<T | null> {
    const answer = await ask(send, () => own === turn)
    if (answer === null || own !== turn) return null
    if (answer.ok && answer.data.stamp === stamp) return answer.data
    change({ isReading: false, failed: answer.ok ? 'outdated' : answer.error.code })
    return null
  }
  const asked = (more: Partial<ProposalsAsked>): ProposalsAsked => ({
    ...{ side: 'decide', status: 'open' },
    ...more,
  })

  /** Whatever else waits for these records: another company may ask for the same place. */
  async function besides(own: number, page: readonly Proposal[]): Promise<boolean> {
    const recordIds = [...new Set(page.map(({ recordId }) => recordId))]
    let after: string | undefined
    for (;;) {
      const more = asked({ recordIds, ...(after === undefined ? {} : { after }) })
      const found = await told(own, () => client.list(projectId, type, more))
      if (found === null) return false
      known = [...known, ...found.proposals]
      after = found.proposals.at(-1)?.id
      if (!found.hasMore || after === undefined) return true
    }
  }

  async function goOn(own: number): Promise<void> {
    const { path } = state.filter
    const groups = groupsWithin(state.groups ?? [], state.filter)
    let values = 0
    for (let requests = 0; requests < ENOUGH.requests && values < ENOUGH.values; requests += 1) {
      const next = groups.find(({ like }) => !whole.has(like))
      if (next === undefined) break
      const { like } = next
      const had = state.rows.get(like) ?? []
      const after = had.at(-1)?.id
      const more = asked({
        ...{ like, ...(path === null ? {} : { path }) },
        ...(after === undefined ? {} : { after }),
      })
      const page = await told(own, () => client.list(projectId, type, more))
      if (page === null) return
      if (!page.hasMore) whole = new Set([...whole, like])
      values += page.proposals.length
      known = [...known, ...page.proposals]
      change({
        rows: new Map([...state.rows, [like, [...had, ...page.proposals]]]),
        spots: contested(known),
      })
      // One company has one value for a place; only another one can ask for it as well.
      const isAlone = (state.groups ?? []).length < 2 || page.proposals.length === 0
      if (!isAlone && !(await besides(own, page.proposals))) return
      if (!isAlone) change({ spots: contested(known) })
    }
    change({ isReading: false, hasMore: groups.some(({ like }) => !whole.has(like)) })
  }

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    read: async (filter) => {
      turn += 1
      const own = turn
      whole = new Set()
      known = []
      change({ ...START, filter, groups: state.groups })
      const found = await told(own, () => client.groups(projectId, type))
      if (found === null) return
      change({ groups: found.groups, filter: usableFilter(found.groups, filter) })
      await goOn(own)
    },
    more: async () => {
      if (state.isReading) return
      change({ isReading: true, failed: null })
      await goOn(turn)
    },
    stop: () => {
      turn += 1
    },
  }
}
