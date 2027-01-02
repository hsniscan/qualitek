import type { RecordGrant, SeeAction } from './grant.ts'
import type { Access } from './types.ts'

/** What the person may see by the action: one grant for each type, in the order of the definition. */
export const seeGrants = <A extends SeeAction>(
  { compiled, record }: Access,
  action: A,
): readonly RecordGrant<A>[] =>
  [...compiled.types.keys()].flatMap((type) => record(type, action) ?? [])

export const readGrants = (access: Access): readonly RecordGrant<'read'>[] =>
  seeGrants(access, 'read')
