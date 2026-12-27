import type { ApiResult } from '../api/contract.ts'
import type { ArchivedColumns } from '../api/views-client.ts'
import { askPatiently } from '../modules/patience.ts'
import { isClosing, type Desk } from './design-desk.ts'
import type { ArchiveSeen, DesignRunOptions } from './design-state.ts'

// The list of the columns that were taken away (decision 0031, "6b-2'nin tarifi", Adım 7). It says of which definition it
// is: whoever brings one back is asked about that one.

/** Null: nobody waits for it any more, or everything goes because of what was answered. */
export function createArchiveReader(
  desk: Desk,
  { archived: ask }: Pick<DesignRunOptions, 'archived'>,
): () => Promise<ApiResult<ArchivedColumns> | null> {
  const { seen } = desk
  let asks = 0

  return async () => {
    asks += 1
    const own = asks
    const put = (part: Partial<ArchiveSeen>): void => {
      const { archive } = seen()
      if (archive !== null) desk.set({ archive: { ...archive, ...part } })
    }
    put({ isReading: true, unread: null })
    const isWanted = (): boolean => desk.isOpen() && own === asks && seen().archive !== null
    const result = await askPatiently(ask, isWanted)
    if (result === null) return null
    if (result.ok) {
      put({ list: result.data, isReading: false })
      return result
    }
    if (result.error.code === 'person_changed') {
      desk.leave()
      return null
    }
    if (isClosing(result)) {
      desk.shut()
      return null
    }
    // While one of them is being brought back that says it itself, and the list stays as it was.
    put({ isReading: false, unread: seen().work === null ? result.error : null })
    return result
  }
}
