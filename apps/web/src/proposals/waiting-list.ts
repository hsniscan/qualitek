import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { Proposal, ProposalGroup, ProposalsAsked } from '../api/proposals-schema.ts'
import type { ProposalsClient } from '../api/proposals-client.ts'
import {
  ALL,
  contested,
  groupsWithin,
  NO_NAMES,
  usableFilter,
  withNames,
  type Names,
  type WaitingFilter,
} from './proposals.ts'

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
  /** Of the groups and of all rows. */
  readonly names: Names
  readonly isReading: boolean
  /**
   * What else waits for the places of the rows is not known of all of them: it is being asked, or that has failed. Until
   * then nobody can be told of it, so nothing is accepted.
   */
  readonly isUnsure: boolean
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
  ...{ names: NO_NAMES, isReading: true, isUnsure: false, hasMore: false, failed: null },
}

interface Turn {
  readonly turn: number
  /** Once: what is gone again after that is said. */
  readonly mayRestart: boolean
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
  /** Rows of the list, of whose records nobody has been asked yet what else waits for them. */
  let unasked: readonly Proposal[] = []
  const change = (next: Partial<WaitingState>): void => {
    state = { ...state, ...next }
    for (const listener of [...listeners]) listener()
  }

  /** Null: it ends here, and why is said; or it goes on from the beginning. */
  async function told<T extends Names & { readonly stamp: string }>(
    own: Turn,
    send: () => Promise<ApiResult<T>>,
  ): Promise<T | null> {
    const answer = await ask(send, () => own.turn === turn)
    if (answer === null || own.turn !== turn) return null
    if (answer.ok && answer.data.stamp === stamp) {
      const names = withNames(state.names, answer.data)
      if (names !== state.names) change({ names })
      return answer.data
    }
    const failed = answer.ok ? 'outdated' : answer.error.code
    if (failed === 'not_found' && own.mayRestart) {
      // The one it was to go on from was deleted meanwhile: what is behind it, only the beginning can tell.
      await begin(state.filter, false)
      return null
    }
    change({ isReading: false, failed })
    return null
  }
  const asked = (more: Partial<ProposalsAsked>): ProposalsAsked => ({
    ...{ side: 'decide', status: 'open' },
    ...more,
  })

  /** Whatever else waits for these records: another company may ask for the same place. */
  async function besides(own: Turn, page: readonly Proposal[]): Promise<boolean> {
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

  /** What is missing of the rows that are there; false: it could not be read. */
  async function askRest(own: Turn): Promise<boolean> {
    if (unasked.length === 0) return true
    if (!(await besides(own, unasked))) return false
    unasked = []
    change({ spots: contested(known, state.names), isUnsure: false })
    return true
  }

  async function goOn(own: Turn): Promise<void> {
    if (!(await askRest(own))) return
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
      // One company has one value for a place; only another one can ask for it as well.
      if ((state.groups ?? []).length > 1) unasked = page.proposals
      change({
        rows: new Map([...state.rows, [like, [...had, ...page.proposals]]]),
        spots: contested(known, state.names),
        isUnsure: unasked.length > 0,
      })
      if (!(await askRest(own))) return
    }
    change({ isReading: false, hasMore: groups.some(({ like }) => !whole.has(like)) })
  }

  async function begin(filter: WaitingFilter, mayRestart: boolean): Promise<void> {
    turn += 1
    const own = { turn, mayRestart }
    whole = new Set()
    known = []
    unasked = []
    change({ ...START, filter, groups: state.groups, names: state.names })
    const found = await told(own, () => client.groups(projectId, type))
    if (found === null) return
    change({ groups: found.groups, filter: usableFilter(found.groups, filter) })
    await goOn(own)
  }

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    read: (filter) => begin(filter, true),
    more: async () => {
      if (state.isReading) return
      change({ isReading: true, failed: null })
      await goOn({ turn, mayRestart: true })
    },
    stop: () => {
      turn += 1
    },
  }
}
