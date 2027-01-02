/** Marks of a file that was taken out, open to the eye: the sealed ones are the server's (apps/api, export-marks.ts). */
import type { OpenMark } from '../../src/index.ts'
import type { WriteDatabase } from './write-world.ts'

export async function lastSeqs(
  db: WriteDatabase,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const { rows } = await db.owner.query<{ id: string; seq: string }>(
    `select record_id as id, max(seq)::text as seq from record_change where record_id = any ($1::uuid[]) group by 1`,
    [ids],
  )
  return new Map(rows.map(({ id, seq }) => [id, seq]))
}
export const openMark: OpenMark = (mark) => {
  const [id = '', seq = ''] = mark.split(':')
  return /^[\da-f-]{36}$/u.test(id) && /^\d+$/u.test(seq) ? { id, seq: BigInt(seq) } : null
}
