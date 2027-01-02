/** Marks of a file that was taken out, open to the eye: the sealed ones are the server's (apps/api, export-marks.ts). */
import { randomUUID } from 'node:crypto'
import { openRun, undoRun, writeChunk, writtenByFile } from '../../src/index.ts'
import type { ImportRow, OpenMark } from '../../src/index.ts'
import type { Desk } from './compare-world.ts'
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

/** What a made-up file is known by: 22 characters, as the server gives them. */
export const sourceOf = (name: string): string => name.padEnd(22, '_')
export interface FileUpload {
  readonly runId: string
  readonly parts: number
}
/** An upload with a part for each list of rows; `source` null: a file like any other. */
export async function uploaded(
  { db, at, who }: Desk,
  source: string | null,
  ...parts: readonly (readonly ImportRow[])[]
): Promise<FileUpload> {
  const runId = randomUUID()
  const opened = await db.write(at, who, (tx, writer) =>
    openRun(tx, writer, runId, {
      ...{ person: who.userId, type: 'joint', importId: 'joints', mappingId: null },
      ...{ fileName: 'list.xlsx', fileHash: 'a'.repeat(64), fileRows: 9 },
      ...(source === null ? {} : { fileSource: source }),
    }),
  )
  if (opened.outcome !== 'opened') throw new Error(opened.outcome)
  for (const [n, rows] of parts.entries()) {
    const wrote = await db.write(at, who, (tx, writer) =>
      writeChunk(tx, writer, {
        ...{ runId, part: n + 1, rows, digest: String(n), person: who.userId },
        ...{ planned: rows.length, last: n === parts.length - 1 },
      }),
    )
    if (wrote.outcome !== 'written' || wrote.response.refused.length > 0)
      throw new Error(JSON.stringify(wrote))
  }
  return { runId, parts: parts.length }
}
/** From the last part to `down`; 1: all of it. */
export async function undone(
  { db, at, who }: Desk,
  { runId, parts }: FileUpload,
  down = 1,
): Promise<void> {
  for (let part = parts; part >= down; part -= 1) {
    const { outcome } = await db.write(at, who, (tx, writer) =>
      undoRun(tx, writer, { id: runId, person: who.userId, part }),
    )
    if (outcome !== 'undone') throw new Error(outcome)
  }
}
/** What `export/open` adds of a file that was uploaded before. */
export const againOf = async (
  { db, at, who }: Desk,
  source: string,
  mark: string,
  paths: readonly string[],
): Promise<readonly string[]> => {
  const asked = { type: 'joint', source, marks: [openMark(mark)], paths }
  const found = await db.write(at, who, (tx, writer) => writtenByFile(tx, writer, asked))
  return (found?.[0] ?? []).map((n) => paths[n] ?? '')
}
