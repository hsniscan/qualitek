import { createHash } from 'node:crypto'

/**
 * What a chunk is known by when it comes again (decision 0034, contract §2, rule 5): of the bytes as they were sent, not
 * of what was read from them.
 */
export const chunkDigest = (raw: Uint8Array): string =>
  createHash('sha256').update(raw).digest('hex')
