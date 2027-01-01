/** The check of a new record (decision 0014 §5, §6 "Firma alanını yazma"), and whose it becomes. */
import { given, partyOf, writtenPaths } from './changes.ts'
import type { Changes } from './changes.ts'
import type { RecordGrant } from './grant.ts'
import { refuse, refuseFields } from './refusal.ts'
import type { FieldRefusal, Refusal } from './refusal.ts'
import type { Access, CompiledType, HowWritten, Permit } from './types.ts'

/** `owner`: the party to write as the owner of the new record, filled in for a role that opens only its own. */
export type CreateCheck = { readonly ok: true; readonly owner: string | null } | Refusal

/** An own role opens records for its party only. An assigned one opens them for others too: it is their creator. */
export const opensOnlyOwn = ({ reach }: Permit): boolean =>
  reach !== 'all' && !reach.some((way) => way.kind === 'creator')

interface Request {
  readonly type: CompiledType
  readonly read: RecordGrant<'read'>
  readonly create: RecordGrant<'create'>
  readonly changes: Changes
  readonly how: HowWritten
}

function opens(permit: Permit, { type, changes }: Request, owner: string | null): boolean {
  if (!opensOnlyOwn(permit)) return true
  // where the type has an owner field, being the second party is not enough
  const party = type.partyField === undefined ? partyOf(given(changes, type.secondField)) : owner
  return party !== null && party === permit.partyId
}

/** The answer when the record gets this owner. */
function checkFor(request: Request, owner: string | null): CreateCheck {
  const { type, read, create, changes, how } = request
  const permits = create.permits.filter((permit) => opens(permit, request, owner))
  const refused = writtenPaths(type, changes).flatMap((path): FieldRefusal[] => {
    if (!read.permits.some((p) => p.visible.has(path))) return [{ path, code: 'unknown_field' }]
    // naming its own party is what the engine writes anyway
    const own = path === type.partyField && permits.some(opensOnlyOwn)
    const gives = ({ writable, loadable }: Permit): boolean =>
      writable.has(path) || (how.loads && loadable.has(path))
    const isBrought = how.loads && how.gives?.has(path) === true
    if (permits.length === 0 || own || isBrought || permits.some(gives)) return []
    return [{ path, code: 'field_read_only' }]
  })
  const partyPath = type.partyField ?? type.secondField ?? ''
  const party: readonly FieldRefusal[] =
    permits.length === 0 ? [{ path: partyPath, code: 'party_not_allowed' }] : []
  return refuseFields([...party, ...refused]) ?? { ok: true, owner }
}

/**
 * Without an owner in the request the record becomes that of the person's party when one of the roles opens only its
 * own; then every role is asked about that record. So another role beside it takes nothing away, neither here nor from
 * what the person may do with the record afterwards (§2). Without such a role nothing is filled in.
 */
export function checkCreate(
  access: Access,
  typeId: string,
  changes: Changes,
  how: HowWritten = { loads: false },
): CreateCheck {
  const type = access.compiled.types.get(typeId)
  const read = access.record(typeId, 'read')
  if (type === undefined || read === null) return refuse('not_found')
  const create = access.record(typeId, 'create')
  if (create === null) return refuse('forbidden')
  const request: Request = { type, read, create, changes, how }
  const asked = given(changes, type.partyField)
  const own = create.permits.find(opensOnlyOwn)?.partyId ?? null
  const fillIn = type.partyField !== undefined && asked === null
  return checkFor(request, fillIn ? own : partyOf(asked))
}
