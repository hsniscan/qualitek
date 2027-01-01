/**
 * The write check of an existing record (decision 0014 §3, §5, §6 "Firma alanını yazma", §10). Pure: the caller reads
 * the record under its lock and passes what decides. The same role must give the action and the field, on the record as
 * it is and as it will be. The fields of a step's form are written by its own rule: checkStep, not checkUpdate.
 */
import { partyOf, writtenPaths } from './changes.ts'
import type { Changes } from './changes.ts'
import { opensOnlyOwn } from './create.ts'
import type { RecordGrant } from './grant.ts'
import { refuse, refuseFields } from './refusal.ts'
import type { FieldRefusal, Refusal } from './refusal.ts'
import type { RowMarks } from './row-marks.ts'
import type { RecordParties, RowParties, WriteAction } from './row-parties.ts'
import { rowViews } from './row-view.ts'
import type { Access, CompiledType, HowWritten, Permit } from './types.ts'

/** The record as it is now: what the row filter says of it, both for the same row. */
export interface WriteTarget<A extends WriteAction = WriteAction> {
  /** The marks of the row for the read grant. */
  readonly marks: RowMarks<'read'>
  /** Asked for the grant of the write. */
  readonly parties: RowParties<A>
}

export type WriteCheck = { readonly ok: true } | Refusal

const OK = { ok: true } as const

/** Whether a permit that writes covers a record of these parties. */
export function covers({ reach, partyId }: Permit, parties: RecordParties): boolean {
  if (reach === 'all') return true
  if (partyId === null) return false
  return reach.some(({ kind }) => {
    if (kind === 'assigned') return parties.assigned
    // linked and shared records are only read
    return kind !== 'via' && kind !== 'shared' && parties[kind] === partyId
  })
}

function partiesAfter(type: CompiledType, before: RecordParties, changes: Changes): RecordParties {
  const after = (field: string | undefined, now: string | null): string | null =>
    field !== undefined && Object.hasOwn(changes, field) ? partyOf(changes[field]) : now
  return {
    ...before,
    owner: after(type.partyField, before.owner),
    second: after(type.secondField, before.second),
  }
}

/** A narrow role never gives a record away; it chooses the second party only on its own records. */
function mayMove(permit: Permit, type: CompiledType, path: string, before: RecordParties): boolean {
  if (permit.reach === 'all') return true
  if (path === type.partyField) return false
  return path !== type.secondField || before.owner === permit.partyId
}

/**
 * Whether the permit can change the field of some record: what `covers` and `mayMove` say of all of them together. Of
 * one record only checkUpdate and writablePaths know.
 */
export function mayMoveSome(permit: Permit, type: CompiledType, path: string): boolean {
  const { reach } = permit
  if (reach === 'all') return true
  if (path === type.partyField) return false
  if (path !== type.secondField) return true
  // it is chosen on their own records: none has an owner, or theirs are only those they are the second party of
  return type.partyField !== undefined && reach.some(({ kind }) => kind !== 'second')
}

interface OpenRow {
  readonly shows: (path: string) => boolean
  readonly permits: readonly Permit[]
  readonly parties: RecordParties
}

/** What the person sees of the row and the permits of the action that cover it, or the refusal. */
function openRow<A extends WriteAction>(
  access: Access,
  typeId: string,
  action: A,
  target: WriteTarget<A>,
): OpenRow | Refusal {
  if (target.marks.id !== target.parties.id)
    throw new Error('access: the marks and the parties of two records')
  const read = access.record(typeId, 'read')
  const view = read && rowViews(read)(target.marks)
  if (view === null) return refuse('not_found')
  const grant = (
    action === 'step' ? access.step(typeId) : access.record(typeId, action)
  ) as RecordGrant<A> | null
  if (grant === null) return refuse('forbidden')
  const parties = target.parties.of(grant)
  const permits = grant.permits.filter((permit) => covers(permit, parties))
  return permits.length === 0 ? refuse('forbidden') : { shows: view.shows, permits, parties }
}

/** Whether the permit writes the field at all, this way. */
const givesField = (permit: Permit, path: string, { loads }: HowWritten): boolean =>
  permit.writable.has(path) || (loads && permit.loadable.has(path))

export function checkUpdate(
  access: Access,
  typeId: string,
  target: WriteTarget<'update'>,
  changes: Changes,
  how: HowWritten = { loads: false },
): WriteCheck {
  const type = access.compiled.types.get(typeId)
  if (type === undefined) return refuse('not_found')
  const row = openRow(access, typeId, 'update', target)
  if ('ok' in row) return row
  const after = partiesAfter(type, row.parties, changes)
  const refused = writtenPaths(type, changes).flatMap((path): FieldRefusal[] => {
    if (!row.shows(path)) return [{ path, code: 'unknown_field' }]
    const may = row.permits.some(
      (permit) =>
        givesField(permit, path, how) &&
        covers(permit, after) &&
        mayMove(permit, type, path, row.parties),
    )
    return may ? [] : [{ path, code: 'field_read_only' }]
  })
  return refuseFields(refused) ?? OK
}

/** Whether the person is shown the field on this record, which they may change. */
export function showsOnRow(
  access: Access,
  typeId: string,
  target: WriteTarget<'update'>,
  path: string,
): boolean {
  const row = openRow(access, typeId, 'update', target)
  return !('ok' in row) && row.shows(path)
}

/**
 * Whether the person may ask for a value of this field on the record, which others upload (decision 0034 §7). Of a field
 * they may write nothing is asked here.
 */
export function mayPropose(
  access: Access,
  typeId: string,
  target: WriteTarget<'update'>,
  path: string,
): boolean {
  const row = openRow(access, typeId, 'update', target)
  return !('ok' in row) && row.shows(path) && row.permits.some((one) => one.proposable.has(path))
}

/**
 * What the person may write on this row, for the screen: the paths checkUpdate lets through. Of a party field only
 * whether it may be written at all: to which party is asked when the value is known. A group is not named, only its
 * fields: no screen writes one as a whole, and that it cannot be would tell of a field in it that is closed.
 */
export function writablePaths(
  access: Access,
  typeId: string,
  target: WriteTarget<'update'>,
): readonly string[] {
  const type = access.compiled.types.get(typeId)
  if (type === undefined) return []
  const row = openRow(access, typeId, 'update', target)
  if ('ok' in row) return []
  const paths = row.permits.flatMap((permit) =>
    [...permit.writable].filter(
      (path) =>
        type.fields.get(path)?.kind !== 'group' &&
        row.shows(path) &&
        mayMove(permit, type, path, row.parties),
    ),
  )
  return [...new Set(paths)].sort()
}

/** Deleting (and bringing back) one record. */
export function checkRecordAction(
  access: Access,
  typeId: string,
  action: 'delete',
  target: WriteTarget<'delete'>,
): WriteCheck {
  const row = openRow(access, typeId, action, target)
  return 'ok' in row ? row : OK
}

/**
 * Taking back that the record was opened, for whoever opened it and may not delete it (decision 0014 §9). Asked like the
 * opening itself, of the record as it is and of the roles of today: a role that opens records of its own party only
 * takes back those that are its party's, and one that opens them for others too those its party has opened. That the
 * person sees the record is not enough: through a link they may see one of another company.
 */
export function checkTakeBack(
  access: Access,
  typeId: string,
  target: WriteTarget<'create'>,
): WriteCheck {
  const row = openRow(access, typeId, 'create', target)
  if ('ok' in row) return row
  const { owner, second, creator } = row.parties
  const own = access.compiled.types.get(typeId)?.partyField === undefined ? second : owner
  const may = row.permits.some(
    (permit) => permit.reach === 'all' || permit.partyId === (opensOnlyOwn(permit) ? own : creator),
  )
  return may ? OK : refuse('forbidden')
}

/**
 * Sending, approving, taking back or closing a step, a state or a party point (decision 0020 §7; 0007, 2). `roles` is
 * the list the definition gives for it: submit_roles, approve_roles, revoke_roles, the roles of a transition or the role of the point. One role
 * of the person has to be in the list and have the record as its own work: a record that is only read, through a link or
 * as a shared one, is nobody's work here, and halves of two roles are not put together.
 *
 * Every route that writes a step asks this, after the record is locked, and asks no one else. Whether the step can be
 * sent now and whether a second person is needed is for the workflow to say (Phase 2).
 */
export function checkStep(
  access: Access,
  grant: RecordGrant<'step'>,
  roles: readonly string[],
  target: WriteTarget<'step'>,
): WriteCheck {
  if (access.step(grant.type) !== grant) throw new Error('access: a grant of another person')
  const row = openRow(access, grant.type, 'step', target)
  if ('ok' in row) return row
  return row.permits.some(({ role }) => role !== null && roles.includes(role))
    ? OK
    : refuse('forbidden')
}

/**
 * Ending an assignment of the record, or undoing one (decision 0014 §7, §9). Asked of the record alone: work given to a
 * party whose kind may no longer have it can still be taken back.
 */
export function checkEndAssignment(
  access: Access,
  grant: RecordGrant<'assign'>,
  target: WriteTarget<'assign'>,
): WriteCheck {
  if (access.record(grant.type, 'assign') !== grant)
    throw new Error('access: a grant of another person')
  const row = openRow(access, grant.type, 'assign', target)
  return 'ok' in row ? row : OK
}

/**
 * Giving the record to a party. `partyKind` is read from the parties of the project; null: it has no such party. That
 * and a kind the type does not name get one answer, so a party of another project cannot be told from none.
 */
export function checkAssign(
  access: Access,
  grant: RecordGrant<'assign'>,
  target: WriteTarget<'assign'>,
  partyKind: string | null,
): WriteCheck {
  const record = checkEndAssignment(access, grant, target)
  if (!record.ok) return record
  const kinds = access.compiled.types.get(grant.type)?.assignable ?? []
  return partyKind !== null && kinds.includes(partyKind) ? record : refuse('party_not_allowed')
}
