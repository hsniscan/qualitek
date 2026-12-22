import type {
  AccountPeople,
  AccountPeopleClient,
  AccountPerson,
  RemovedPerson,
} from '../api/account-people-client.ts'
import type { ApiResult } from '../api/contract.ts'
import { settle, settleOwnExit } from './settle.ts'
import type { Refresh } from './use-loaded.ts'

/**
 * "before": it had been done already, so there is nothing to count. "notOwner": the person signed
 * in took themselves out and the page is closed to them, but that may be because another owner
 * took away their ownership; then they are still in their projects.
 */
export type RemovalOutcome = RemovedPerson | 'before' | 'notOwner'

export interface AccountPeopleCommands {
  readonly addOwner: (person: AccountPerson) => Promise<ApiResult<unknown>>
  readonly removeOwner: (person: AccountPerson) => Promise<ApiResult<unknown>>
  readonly removePerson: (person: AccountPerson) => Promise<ApiResult<RemovalOutcome>>
}

/** What an account owner can do to the others, and to themselves (`self`, the person signed in). */
export function accountPeopleCommands(
  client: AccountPeopleClient,
  accountId: string,
  self: string,
  refresh: Refresh<AccountPeople>,
): AccountPeopleCommands {
  const find = (page: AccountPeople, { userId }: AccountPerson): AccountPerson | undefined =>
    page.people.find((person) => person.userId === userId)

  const take = async <T>(
    person: AccountPerson,
    result: ApiResult<T>,
    done: T,
    /** What it means that this page is closed to `self` now. */
    closed: T,
    isGone: (now: AccountPerson | undefined) => boolean,
  ): Promise<ApiResult<T>> =>
    person.userId === self
      ? settleOwnExit(result, refresh, closed)
      : settle(result, refresh, (page) => (isGone(find(page, person)) ? done : null))

  return {
    addOwner: async (person) =>
      settle<unknown, AccountPeople>(
        await client.addOwner(accountId, person.userId),
        refresh,
        (page) => (find(page, person)?.isOwner === true ? true : null),
      ),
    removeOwner: async (person) =>
      take<unknown>(
        person,
        await client.removeOwner(accountId, person.userId),
        true,
        true,
        (now) => now?.isOwner !== true,
      ),
    removePerson: async (person) =>
      take<RemovalOutcome>(
        person,
        await client.removePerson(accountId, person.userId),
        'before',
        'notOwner',
        (now) => now === undefined || now.personRemoved,
      ),
  }
}
