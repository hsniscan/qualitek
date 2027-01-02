/**
 * Which places of the records in a file the person's uploads of that same file have changed since it was taken out, or
 * have asked to change: what still waits, and what was written with somebody's yes (decision 0035 §5).
 */
import type { ScopedDb } from '@qualitek/db/query'
import { openProposals } from '../proposals/open.ts'
import type { RecordWriter } from '../write/writer.ts'
import { changesAfter } from './compare-after.ts'
import { grantedTo, placeOf, uploadsOf } from './file-uploads.ts'

export interface AgainAsked {
  readonly type: string
  readonly source: string
  /** Null: a mark that is not known. */
  readonly marks: readonly ({ readonly id: string; readonly seq: bigint } | null)[]
  readonly paths: readonly string[]
}

/**
 * For each mark, by their place in `paths`; null: the person has not uploaded the file before. Only links the person is told of
 * count, and only what their own side waits for, but whether they see the field on that record is for the caller to ask.
 */
export async function writtenByFile(
  tx: ScopedDb,
  reader: Pick<RecordWriter, 'access' | 'models' | 'at' | 'userId' | 'partyId'>,
  { type, source, marks, paths }: AgainAsked,
): Promise<readonly (readonly number[])[] | null> {
  const model = reader.models.types.get(type)
  if (model === undefined) return null
  const uploads = await uploadsOf(tx, reader, { type, operation: null, source })
  if (uploads.runs.size === 0) return null
  const since = new Map<string, bigint>()
  for (const mark of marks) {
    const before = mark === null ? undefined : since.get(mark.id)
    if (mark !== null && (before === undefined || mark.seq < before)) since.set(mark.id, mark.seq)
  }
  const after = await changesAfter(tx, reader, model, uploads, since)
  const granted = await grantedTo(tx, reader, uploads, [...since.keys()])
  const open = await openProposals(tx, reader, [...since.keys()])
  // where nothing stood the cell of the file is empty, and an empty one takes back nothing
  const isAsked = (id: string, path: string): boolean => {
    const waits = open.get(id)?.get(path)
    return waits?.runId != null && waits.before !== null && uploads.runs.has(waits.runId)
  }
  return marks.map((mark) =>
    mark === null
      ? []
      : paths.flatMap((path, n) =>
          after.wrote(mark.id, mark.seq, path, granted.get(placeOf(mark.id, path))) ||
          isAsked(mark.id, path)
            ? [n]
            : [],
        ),
  )
}
