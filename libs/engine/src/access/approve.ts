/**
 * Who may say of a doubtful value that it is right, or take that back (decision 0034 §4c): whoever sees every field the
 * rule asks on this record, and may put another value where the mark stands, one that is there included (`replace_by`).
 * What it is compared with is only seen. The write, the undoing and the hint in an answer all ask here.
 */
import type { Doubt } from '../records/model/types.ts'
import { mayReplace } from './replace.ts'
import type { Access } from './types.ts'

/** One record, as the person has it. */
export interface ApprovedOn {
  readonly shows: (path: string) => boolean
  /** `writablePaths` of the record. */
  readonly writable: readonly string[]
}

/** To anybody else there is neither a doubt nor an approval. */
export const seesDoubt = ({ asks }: Doubt, shows: ApprovedOn['shows']): boolean =>
  asks.every(({ field }) => shows(field.path))

/** The fields the mark stands in, as in a role's field list; null: one of them is not known. */
function markedFields({ paths, asks }: Doubt): readonly string[] | null {
  const found = paths.map((path) => asks.find((one) => one.path === path)?.field.path)
  const known = found.filter((path) => path !== undefined)
  return known.length === 0 || known.length < found.length ? null : known
}

export function mayApprove(
  access: Access,
  type: string,
  doubt: Doubt,
  { shows, writable }: ApprovedOn,
): boolean {
  const fields = markedFields(doubt)
  return (
    fields !== null &&
    seesDoubt(doubt, shows) &&
    fields.every((path) => writable.includes(path) && mayReplace(access, type, path))
  )
}

/** Whether there may be a record it is so on, by the definition alone: for the list of operations. */
export function mayApproveSome(access: Access, type: string, doubt: Doubt): boolean {
  const pathsOf = (action: 'read' | 'update', name: 'visible' | 'writable'): readonly string[] =>
    (access.record(type, action)?.permits ?? []).flatMap((permit) => [...permit[name]])
  const visible = new Set(pathsOf('read', 'visible'))
  return mayApprove(access, type, doubt, {
    shows: (path) => visible.has(path),
    writable: pathsOf('update', 'writable'),
  })
}
