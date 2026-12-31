import { useCallback, useMemo, useRef, useState } from 'react'
import type { ApiError, ApiResult } from '../api/contract.ts'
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

/** The page after those that are there, put below them. */
async function readOlder(
  client: OperationsClient,
  projectId: string,
  { operations, next }: RecentPage,
): Promise<ApiResult<RecentPage>> {
  const result = await client.recentOperations(projectId, next ?? undefined)
  if (!result.ok) return result
  return {
    ok: true,
    data: { operations: [...operations, ...result.data.operations], next: result.data.next },
  }
}

export interface OperationsStore extends LoadedStore<RecentPage> {
  /** Reads the next page only; one that cannot be read leaves the others where they are. */
  readonly older: () => Promise<void>
  readonly isReadingOlder: boolean
  readonly olderError: ApiError | null
}

export function useOperations(client: OperationsClient, projectId: string): OperationsStore {
  const pages = useRef(1)
  /** Set for the one reading that goes on below these. */
  const below = useRef<RecentPage | null>(null)
  const [isReadingOlder, setReadingOlder] = useState(false)
  const [olderError, setOlderError] = useState<ApiError | null>(null)
  const load = useCallback(() => {
    const shown = below.current
    below.current = null
    return shown === null
      ? readPages(client, projectId, pages.current)
      : readOlder(client, projectId, shown)
  }, [client, projectId])
  const store = useLoaded(load)
  const { refresh, newest } = store
  const older = useCallback(async () => {
    setReadingOlder(true)
    setOlderError(null)
    below.current = newest()
    const result = await refresh({ keep: true })
    if (result?.ok === true) pages.current += 1
    else if (result !== null) setOlderError(result.error)
    setReadingOlder(false)
  }, [refresh, newest])
  return useMemo(
    () => ({ ...store, older, isReadingOlder, olderError }),
    [store, older, isReadingOlder, olderError],
  )
}
