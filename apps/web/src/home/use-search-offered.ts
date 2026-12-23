import { useState } from 'react'
import type { Account } from '../api/projects-client.ts'
import { needsSearch } from './find-projects.ts'

/**
 * Whether the list has a search. Once there, it stays for as long as the list is on screen: the list
 * can be read again and be shorter, and the field may have the focus and half a word in it.
 */
export function useSearchOffered(accounts: readonly Account[]): boolean {
  const needed = needsSearch(accounts)
  const [offered, setOffered] = useState(needed)
  if (needed && !offered) setOffered(true)
  return needed || offered
}
