/**
 * How the columns of a file are read, kept for the next one (decision 0034 §6). A setting beside the project and no
 * record: it has no operation and no history, and the version keeps two people from writing over each other. One of the
 * other side, of another type or project, or one that was deleted is not there.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject, isLive } from '../../access/sql-parts.ts'
import type { InProject } from '../../access/sql-parts.ts'
import { restarting } from '../write/restart.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { MappingDocument } from './contract.ts'
import { mappingSide, mergedWith, toldOf, toldPart } from './mapping-told.ts'
import type { MappingSide } from './mapping-told.ts'

export const MAPPING_LIMITS = {
  /** Told at once, those used last first. */
  listed: 50,
  /** Of the document as it is sent. */
  bytes: 256 * 1024,
  /** Of what is kept, with the rows this person is not told of; the database takes no more (0044). */
  storedBytes: 512 * 1024,
} as const

export interface MappingView {
  readonly id: string
  readonly name: string
  readonly sheetName: string | null
  readonly headerHash: string
  readonly usedAt: string
  readonly version: number
  readonly document: MappingDocument
}
export interface MappingRequest {
  readonly person: string
  readonly name: string
  readonly sheetName: string | null
  readonly headerHash: string
  /** As it was read; null: a new one. */
  readonly version: number | null
  readonly document: MappingDocument
}

export type MappingsRead =
  | { readonly ok: true; readonly mappings: readonly MappingView[] }
  | { readonly ok: false; readonly code: 'forbidden' }
export type MappingSaved =
  | { readonly outcome: 'saved'; readonly mapping: MappingView }
  | {
      readonly outcome:
        'person_changed' | 'forbidden' | 'not_found' | 'version_conflict' | 'too_large'
    }

type Stored = Omit<MappingView, 'usedAt'> & { readonly usedAt: Date }

const COLUMNS = sql`
  m.id, m.name, m.sheet_name as "sheetName", m.header_hash as "headerHash", m.used_at as "usedAt", m.version,
  m.document`

const ofSide = (
  at: InProject,
  type: string,
  { partyId }: MappingSide,
): ReturnType<typeof sql> => sql`
  ${inProject('m', at)} and m.record_type = ${type} and ${isLive('m')}
  and m.party_id is not distinct from ${partyId}::uuid`

const viewOf = (stored: Stored, document: MappingDocument): MappingView => {
  const { id, name, sheetName, headerHash, usedAt, version } = stored
  return { id, name, sheetName, headerHash, usedAt: usedAt.toISOString(), version, document }
}

/** Whether an upload of this person may name it. */
export async function hasMapping(
  tx: ScopedDb,
  { access, at }: Pick<RecordWriter, 'access' | 'at'>,
  id: string,
  type: string,
): Promise<boolean> {
  const side = mappingSide(access, type)
  if (side === null) return false
  const { rows } = await sql`
    select 1 from import_mapping m where m.id = ${id}::uuid and ${ofSide(at, type, side)}`.execute(
    tx,
  )
  return rows.length > 0
}

export async function readMappings(
  tx: ScopedDb,
  writer: RecordWriter,
  type: string,
): Promise<MappingsRead> {
  const side = mappingSide(writer.access, type)
  if (side === null) return { ok: false, code: 'forbidden' }
  const { rows } = await sql<Stored>`
    select ${COLUMNS} from import_mapping m where ${ofSide(writer.at, type, side)}
     order by m.used_at desc, m.id limit ${MAPPING_LIMITS.listed}`.execute(tx)
  const documents = rows.map(({ document }) => document)
  const told = await toldOf(tx, writer, type, side, documents)
  return { ok: true, mappings: rows.map((row) => viewOf(row, toldPart(row.document, told))) }
}

/** The row until the transaction ends; read again when it is there, to see what the last one wrote. */
async function takeMapping(
  tx: ScopedDb,
  where: ReturnType<typeof sql>,
): Promise<Stored | undefined> {
  await restarting(() =>
    sql`select 1 from import_mapping m where ${where} for no key update nowait`.execute(tx),
  )
  const { rows } = await sql<Stored>`
    select ${COLUMNS} from import_mapping m where ${where}`.execute(tx)
  return rows[0]
}

/** The same request again finds what the first one wrote, and changes nothing. */
export async function saveMapping(
  tx: ScopedDb,
  writer: RecordWriter,
  { type, id }: { readonly type: string; readonly id: string },
  asked: MappingRequest,
): Promise<MappingSaved> {
  const { access, at, userId } = writer
  const { name, sheetName, headerHash, version, document: sent } = asked
  if (asked.person !== userId) return { outcome: 'person_changed' }
  const side = mappingSide(access, type)
  if (side === null) return { outcome: 'forbidden' }
  if (Buffer.byteLength(JSON.stringify(sent)) > MAPPING_LIMITS.bytes)
    return { outcome: 'too_large' }
  const saved = async (row: Stored): Promise<MappingSaved> => {
    const told = await toldOf(tx, writer, type, side, [row.document])
    return { outcome: 'saved', mapping: viewOf(row, toldPart(row.document, told)) }
  }

  if (version === null) {
    const told = await toldOf(tx, writer, type, side, [sent])
    const document = JSON.stringify(mergedWith(null, sent, told))
    if (!(await fits(tx, document))) return { outcome: 'too_large' }
    // an id that is taken in another project is not seen, and then there is none
    const { rows } = await sql<Stored>`
      insert into import_mapping as m (id, account_id, project_id, record_type, party_id, name, sheet_name,
                                       header_hash, document, used_at, created_by)
      values (${id}::uuid, ${at.accountId}::uuid, ${at.projectId}::uuid, ${type}, ${side.partyId}::uuid, ${name},
              ${sheetName}, ${headerHash}, ${document}::jsonb, clock_timestamp(), ${userId}::uuid)
      on conflict (id) do nothing returning ${COLUMNS}`.execute(tx)
    if (rows[0] !== undefined) return saved(rows[0])
  }

  const here = sql`m.id = ${id}::uuid and ${ofSide(at, type, side)}`
  const stored = await takeMapping(tx, here)
  if (stored === undefined) return { outcome: 'not_found' }
  const told = await toldOf(tx, writer, type, side, [stored.document, sent])
  const document = JSON.stringify(mergedWith(stored.document, sent, told))
  const { rows: compared } = await sql<{ isSame: boolean }>`
    select m.document = ${document}::jsonb and m.name = ${name} and m.header_hash = ${headerHash}
           and m.sheet_name is not distinct from ${sheetName}::text as "isSame"
      from import_mapping m where ${here}`.execute(tx)
  const isSame = compared[0]?.isSame === true
  if (version !== stored.version) return isSame ? saved(stored) : { outcome: 'version_conflict' }
  if (!isSame && !(await fits(tx, document))) return { outcome: 'too_large' }
  const { rows } = await sql<Stored>`
    update import_mapping m
       set name = ${name}, sheet_name = ${sheetName}, header_hash = ${headerHash}, document = ${document}::jsonb,
           version = m.version + ${isSame ? 0 : 1}, used_at = clock_timestamp()
     where ${here} returning ${COLUMNS}`.execute(tx)
  const [row] = rows
  if (row === undefined) throw new Error('import: a mapping that was taken is gone')
  return saved(row)
}

/** Measured as the database writes it: it puts a space after every comma and writes numbers out. */
async function fits(tx: ScopedDb, document: string): Promise<boolean> {
  const { rows } = await sql<{ fits: boolean }>`
    select octet_length(${document}::jsonb::text) <= ${MAPPING_LIMITS.storedBytes} as fits`.execute(
    tx,
  )
  return rows[0]?.fits === true
}
