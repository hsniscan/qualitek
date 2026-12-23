import type { RecordGrant } from './grant.ts'
import type { Access } from './types.ts'

/** What the person reads: one grant for each type, in the order of the definition. */
export const readGrants = ({ compiled, record }: Access): readonly RecordGrant<'read'>[] =>
  [...compiled.types.keys()].flatMap((type) => record(type, 'read') ?? [])
