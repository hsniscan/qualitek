import { askPatiently } from '../modules/patience.ts'
import { MOST_AGAIN } from './agreed-change.ts'
import { isClosing, type Desk } from './design-desk.ts'
import { fieldOf, type ColumnSeen, type DesignRunOptions } from './design-state.ts'

// What the page of a column shows besides its name (decision 0031, "6b-2'nin tarifi", Adım 3): it comes after the page,
// and goes past the box somebody may be typing in by then. Without it the column can be renamed all the same.

/** `onGone`: the column is not in the table any more, and they are still on its page. */
export function createColumnReader(
  desk: Desk,
  { column: ask }: Pick<DesignRunOptions, 'column'>,
  onGone: () => void,
): () => void {
  const { seen } = desk
  let asks = 0
  const isOf = (field: string): boolean => {
    const { column } = seen()
    return column !== null && fieldOf(column.of) === field
  }

  const read = async (field: string): Promise<void> => {
    asks += 1
    const own = asks
    const isWanted = (): boolean => desk.isOpen() && own === asks && isOf(field) && !seen().isShut
    const put = (part: Partial<ColumnSeen>): void => {
      const { column } = seen()
      if (column !== null) desk.set({ column: { ...column, ...part } })
    }
    put({ isReading: true, unread: null })
    for (let left = MOST_AGAIN; ; left -= 1) {
      const baseVersionId = seen().design?.baseVersionId
      if (baseVersionId === undefined) return
      const result = await askPatiently(() => ask({ baseVersionId, field }), isWanted)
      if (result === null) return
      if (result.ok) {
        put({ page: result.data, readWith: baseVersionId, isReading: false })
        return
      }
      const { stage, work } = seen()
      const { error } = result
      const isChanged = error.code === 'definition_changed'
      // What is being asked or saved says the same itself; this is read once they are back on the page.
      if (work !== null || (isChanged && stage !== 'column' && stage !== 'places')) {
        put({ isReading: false })
        return
      }
      if (error.code === 'person_changed') {
        desk.leave()
        return
      }
      if (isClosing(result)) {
        desk.shut()
        return
      }
      const now = isChanged && left > 0 ? await desk.read() : null
      if (now === null && isChanged && left > 0) return
      if (now?.ok !== true) {
        put({ isReading: false, unread: now?.error ?? error })
        return
      }
      if (!isWanted()) return
      if (!now.data.columns.some((one) => fieldOf(one) === field)) {
        if (seen().work === null) onGone()
        else put({ isReading: false })
        return
      }
    }
  }

  return () => {
    const { column, isShut } = seen()
    const field = column === null ? null : fieldOf(column.of)
    if (field !== null && !isShut) void read(field)
  }
}
