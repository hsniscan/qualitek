/**
 * Work in memory that a request may make long is done in pieces: between them the server answers everybody else. The
 * locks of the write are held meanwhile, as they are while the database is asked.
 */
import { setImmediate } from 'node:timers/promises'

/** So long the others wait at most, beside the piece that is just being done. */
const PIECE_MS = 20

/** To be awaited between two pieces: it lets the others go first when enough was done since the last time. */
export function breather(): () => Promise<void> {
  let since = performance.now()
  return async () => {
    if (performance.now() - since < PIECE_MS) return
    await setImmediate()
    since = performance.now()
  }
}
