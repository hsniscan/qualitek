import { useCallback, useMemo, useRef, useState } from 'react'
import type { ApiResult } from '../api/contract.ts'
import type { OperationsClient, RecentOperation, RecentPage } from '../api/operations-client.ts'
import { useLoaded, type LoadedStore } from '../people/use-loaded.ts'

/** Every page from the newest on: what was undone since has moved the others, so none is kept from before. */
async function readPages(
  client: OperationsClient,
  projectId: string,
  pages: number,
): Promise<ApiResult<RecentPage>> {
  const read: RecentOperation[] = []
  let next: string | null = null
  for (let page = 0; page < pages; page += 1) {
    const result = await client.recentOperations(projectId, next ?? undefined)
    if (!result.ok) return result
    read.push(...result.data.operations)
    next = result.data.next
    if (next === null) break
  }
  return { ok: true, data: { operations: read, next } }
}

export interface OperationsStore extends LoadedStore<RecentPage> {
  readonly older: () => Promise<void>
  readonly isReadingOlder: boolean
}

export function useOperations(client: OperationsClient, projectId: string): OperationsStore {
  const pages = useRef(1)
  const [isReadingOlder, setReadingOlder] = useState(false)
  const load = useCallback(() => readPages(client, projectId, pages.current), [client, projectId])
  const store = useLoaded(load)
  const { refresh } = store
  const older = useCallback(async () => {
    setReadingOlder(true)
    pages.current += 1
    const result = await refresh({ keep: false })
    if (result?.ok === false) pages.current -= 1
    setReadingOlder(false)
  }, [refresh])
  return useMemo(() => ({ ...store, older, isReadingOlder }), [store, older, isReadingOlder])
}
