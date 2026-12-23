import { useEffect, useState } from 'react'
import type { Account } from '../api/projects-client.ts'
import type { AccountsStore } from './use-accounts.ts'

/**
 * One account of the list: null when it is not in it, undefined while that is not known. The list
 * can be read again while a page is open (an earlier project finishes installing): the page stays
 * on the account it last had, so nothing typed is lost and nothing jumps.
 */
export function useAccount(
  { state, ensure }: Pick<AccountsStore, 'state' | 'ensure'>,
  accountId: string,
): Account | null | undefined {
  useEffect(() => {
    ensure()
  }, [ensure, state.kind])

  const [last, setLast] = useState<Account | null>(null)
  const found =
    state.kind === 'ready' ? (state.accounts.find(({ id }) => id === accountId) ?? null) : undefined
  if (found !== undefined && found !== last) setLast(found)
  return found === undefined && last?.id === accountId ? last : found
}
