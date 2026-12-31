/**
 * What an upload may write (decision 0034, contract §2, rule 1): a record of its type is opened or changed only by a
 * role that may import the type as well. Two roles that have half of it each do not make one that has both (0014 §2).
 */
import type { ImportingAccess } from '../records/import/contract.ts'
import type { Access, RecordAction } from './types.ts'

export const importingAccess: ImportingAccess = (access, type) => {
  const roles = new Set(access.record(type, 'import')?.permits.map(({ role }) => role) ?? [])
  const narrowed = (action: 'create' | 'update'): ReturnType<Access['record']> =>
    access.record(type, action)?.only(({ role }) => roles.has(role)) ?? null
  // asked again, the same object
  const own = new Map<RecordAction, ReturnType<Access['record']>>([
    ['create', narrowed('create')],
    ['update', narrowed('update')],
  ])
  const record = (of: string, action: RecordAction): ReturnType<Access['record']> =>
    of === type && own.has(action) ? (own.get(action) ?? null) : access.record(of, action)
  return { ...access, record: record as Access['record'] }
}
