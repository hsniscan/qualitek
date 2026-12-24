import type { ApiResult } from '../api/contract.ts'
import type { Arrangement } from '../grid/columns/arrangement.ts'
import { askPatiently } from './patience.ts'

export interface KeeperOptions {
  readonly save: (arrangement: Arrangement) => Promise<ApiResult<unknown>>
  /** The last change was kept, or could not be. */
  readonly onKept: (isKept: boolean) => void
  /** This tab is no longer that of the person it was opened by: nothing further is sent for them. */
  readonly onOtherPerson: () => void
}

export interface ArrangementKeeper {
  readonly keep: (arrangement: Arrangement) => void
  /** Sends the last one again. */
  readonly again: () => void
}

/**
 * Keeps how a person has arranged a table (decision 0021, section 2). The screen does not wait for it.
 * One request at a time, so that an earlier change never comes after a later one; of the changes made
 * meanwhile only the last is sent, for each is the whole arrangement.
 */
export function arrangementKeeper(options: KeeperOptions): ArrangementKeeper {
  const { save, onKept, onOtherPerson } = options
  let last: Arrangement | null = null
  let waiting: Arrangement | null = null
  let isSending = false

  const send = async (): Promise<void> => {
    if (isSending) return
    isSending = true
    while (waiting !== null) {
      const arrangement: Arrangement = waiting
      waiting = null
      // One that was changed again meanwhile is let go of, also between two tries.
      const result = await askPatiently(
        () => save(arrangement),
        () => waiting === null,
      )
      if (result === null) continue
      if (!result.ok && result.error.code === 'person_changed') onOtherPerson()
      onKept(result.ok)
    }
    isSending = false
  }
  const keep = (arrangement: Arrangement): void => {
    last = arrangement
    waiting = arrangement
    void send()
  }
  return {
    keep,
    again: () => {
      if (last !== null) keep(last)
    },
  }
}
