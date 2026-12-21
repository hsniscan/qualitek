/** Package digests (decision 0012 §1): what packages/catalog.lock.json records for each package version. */
import { createHash } from 'node:crypto'
import type { Package } from '../compose/package-load.ts'
import { writeJson } from '../json/write.ts'

/**
 * sha256 (64 lowercase hex digits) of `writeJson(pkg.content)`, the loaded and merged package. Line endings and
 * formatting do not change it. The order of keys, sections and parts does, as it does in the composed definition:
 * moving parts between module files keeps the digest only when the merged order stays the same. `1` and `1.0` differ.
 */
export function packageDigest(pkg: Package): string {
  return createHash('sha256').update(writeJson(pkg.content), 'utf8').digest('hex')
}
