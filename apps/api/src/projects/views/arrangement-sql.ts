// The two functions behind it (0029). The application cannot read the table: its rows are of one person,
// and the scope of a project does not keep the people in it apart.
import { sql, type ScopedDb } from '@qualitek/db/query'
import { DatabaseContractError, onlyRow } from '../../people/rows.ts'

/** Of the person of one request and one table; the handler of a view gets nothing else of the database. */
export interface ArrangementStore {
  readonly read: () => Promise<unknown>
  /** False: the person may not enter the project any more. */
  readonly write: (data: object) => Promise<boolean>
}

interface Whose {
  readonly tokenHash: Buffer
  readonly projectId: string
  readonly viewId: string
}

export function arrangementStore(
  tx: ScopedDb,
  { tokenHash, projectId, viewId }: Whose,
): ArrangementStore {
  return {
    read: async () => {
      const { rows } = await sql<{ data: unknown }>`
        select public.app_view_preference_read(
                 ${tokenHash}, ${projectId}::uuid, ${viewId}) as data`.execute(tx)
      return (onlyRow('app_view_preference_read', rows) as { data: unknown }).data
    },
    write: async (data) => {
      const { rows } = await sql<{ outcome: unknown }>`
        select public.app_view_preference_write(
                 ${tokenHash}, ${projectId}::uuid, ${viewId},
                 ${JSON.stringify(data)}::jsonb) as outcome`.execute(tx)
      const fn = 'app_view_preference_write'
      const { outcome } = onlyRow(fn, rows) as { outcome: unknown }
      if (outcome !== 'saved' && outcome !== 'not_found')
        throw new DatabaseContractError(fn, 'an unknown outcome')
      return outcome === 'saved'
    },
  }
}
