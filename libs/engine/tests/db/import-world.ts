/** Uploads into a made-up project, for the tests of their writing and undoing (decision 0034). All values are made up. */
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import {
  checkUndoRun,
  compileRecords,
  openRun,
  readRun,
  stopRun,
  undoRun,
  writeChunk,
  writeRecords,
} from '../../src/index.ts'
import type {
  ChunkWritten,
  ImportRow,
  ImportRunView,
  PartUndone,
  UndoChecked,
  Wrote,
} from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { change, role } from '../support.ts'
import { brokenRules } from './write-checks.ts'
import { openWriteDatabase, WRITE_DEFINITION } from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

const label = { tr: 'x', en: 'x' }
const every = ['read', 'create', 'update', 'delete', 'import']
export const IMPORT_DEFINITION: JsonObject = change(
  WRITE_DEFINITION,
  {
    at: ['record_types', 'crate'],
    set: {
      ...{ label, module: 'jobs', key: ['crate_no'], party_field: 'owner' },
      fields: {
        ...{ crate_no: f('text', { required: true }), owner: f('party') },
        ...{ words: f('text'), note: f('text'), shelf: f('link', { to: 'box' }) },
        inside: f('link', { to: 'crate' }),
        packed: f('date'),
        size: f('number'),
      },
    },
  },
  {
    at: ['imports'],
    set: Object.fromEntries(
      [
        ['crates', 'upsert'],
        ['crates_again', 'update'],
      ].map(([id, mode]) => [
        id,
        { label, record_type: 'crate', mode, match: ['crate_no'], columns: [] },
      ]),
    ),
  },
  { at: ['roles', 'loader'], set: role({ records: { crate: every, box: ['read', 'create'] } }) },
  // who may not delete
  {
    at: ['roles', 'filler'],
    set: role({ records: { crate: ['read', 'create', 'update', 'import'] } }),
  },
  {
    at: ['roles', 'near_loader'],
    set: role({
      party_scope: 'own',
      records: { crate: ['read', 'update', 'import'], box: ['read'] },
    }),
  },
  {
    at: ['roles', 'blind_loader'],
    set: role({ records: { crate: every, box: ['read'] }, hidden_fields: { crate: ['packed'] } }),
  },
  { at: ['roles', 'half_import'], set: role({ records: { crate: ['read', 'import'] } }) },
  {
    at: ['roles', 'half_write'],
    set: role({ records: { crate: ['read', 'create', 'update', 'delete'] } }),
  },
)

const MODELS = compileRecords(IMPORT_DEFINITION)

/**
 * What does not hold in the project. A record that several parts of one upload have written has a version for each of
 * them and one operation: the check knows only writes of one transaction.
 */
export const brokenAfter = async (
  db: WriteDatabase,
  at: WriteProject,
): Promise<readonly string[]> =>
  (await brokenRules(db.owner, at, MODELS)).filter((one) => !/: version \d+ after \d+$/.test(one))

/** The project goes by another version from now on; the same document unless one is given. */
export async function newVersion(
  db: WriteDatabase,
  at: WriteProject,
  document: JsonObject | null = null,
): Promise<void> {
  await db.owner.query(
    `with v as (insert into definition_version (account_id, project_id, version_no, schema_version, document, source,
                                                created_by, parent_id)
       select account_id, project_id, 2, schema_version, coalesce($3::jsonb, document), source, created_by, id
         from definition_version where id = $1 returning id)
     update project set current_definition_id = (select id from v) where id = $2`,
    [at.versionId, at.projectId, document === null ? null : JSON.stringify(document)],
  )
}

export const openImportDatabase = (): Promise<WriteDatabase> => openWriteDatabase(IMPORT_DEFINITION)

export const fresh = (row: number, values: object, id: string = randomUUID()): ImportRow => ({
  ...{ op: 'create', id, type: 'crate', row },
  values: { crate_no: `C-${String(row)}`, ...values },
})
export const next = (id: string, version: number, changes: object, row = 1): ImportRow => ({
  ...{ op: 'update', id, type: 'crate', row, version },
  changes: changes as JsonObject,
})

interface Sent {
  readonly digest?: string
  readonly last?: boolean
  readonly proposes?: boolean
}

export interface Uploads {
  /** `fileSource`: of a file that was taken out of the table. */
  readonly open: (
    who: Writer,
    importId?: string,
    id?: string,
    fileSource?: string,
  ) => Promise<string>
  readonly send: (
    who: Writer,
    runId: string,
    part: number,
    rows: readonly ImportRow[],
    more?: Sent,
  ) => Promise<ChunkWritten>
  readonly look: (who: Writer, runId: string) => Promise<ImportRunView | null>
  readonly stop: (who: Writer, runId: string) => Promise<string>
  readonly check: (who: Writer, runId: string, before?: number | null) => Promise<UndoChecked>
  readonly undo: (who: Writer, runId: string, part: number) => Promise<PartUndone>
  /** Every part from the last to the first. */
  readonly undoAll: (who: Writer, runId: string) => Promise<readonly PartUndone[]>
  readonly edit: (who: Writer, id: string, changes: object) => Promise<Wrote>
  readonly crates: () => Promise<readonly Crate[]>
}
export interface Crate {
  readonly id: string
  readonly key: string
  readonly data: JsonObject
  readonly deleted: boolean
  readonly version: number
}

export function uploadsOf(db: WriteDatabase, at: WriteProject): Uploads {
  const crates: Uploads['crates'] = async () => {
    const { rows } = await db.owner.query<Crate>(
      `select id, key, data, version, deleted_at is not null as deleted from record
        where project_id = $1 and type = 'crate' order by key, id`,
      [at.projectId],
    )
    return rows
  }
  const undo: Uploads['undo'] = (who, id, part) =>
    db.write(at, who, (tx, writer) => undoRun(tx, writer, { id, person: who.userId, part }))
  const look: Uploads['look'] = (who, id) =>
    db.write(at, who, (tx, writer) => readRun(tx, writer, id))
  return {
    ...{ crates, undo, look },
    open: async (who, importId = 'crates', id = randomUUID(), fileSource) => {
      const opened = await db.write(at, who, (tx, writer) =>
        openRun(tx, writer, id, {
          ...{ person: who.userId, type: 'crate', importId, mappingId: null },
          ...{ fileName: 'list.xlsx', fileHash: 'a'.repeat(64), fileRows: 9 },
          ...(fileSource === undefined ? {} : { fileSource }),
        }),
      )
      if (opened.outcome !== 'opened') throw new Error(opened.outcome)
      return id
    },
    send: (who, runId, part, rows, { digest = String(part), last = false, ...more } = {}) =>
      db.write(at, who, (tx, writer) =>
        writeChunk(tx, writer, {
          ...{ runId, part, rows, last, digest, person: who.userId, planned: rows.length, ...more },
        }),
      ),
    stop: (who, id) =>
      db.write(at, who, async (tx, writer) => {
        return (await stopRun(tx, writer, { id, person: who.userId })).outcome
      }),
    check: (who, id, before = null) =>
      db.write(at, who, (tx, writer) =>
        checkUndoRun(tx, writer, { id, person: who.userId, before }),
      ),
    undoAll: async (who, id) => {
      const all: PartUndone[] = []
      for (;;) {
        const run = await look(who, id)
        if (run === null || run.nextUndo === null) return all
        const undone = await undo(who, id, run.nextUndo)
        all.push(undone)
        if (undone.outcome !== 'undone') return all
      }
    },
    edit: async (who, id, changes) => {
      const now = (await crates()).find((one) => one.id === id)
      return db.write(at, who, (tx, writer) =>
        writeRecords(tx, writer, {
          ...{ requestId: randomUUID(), person: who.userId },
          rows: [
            {
              op: 'update',
              type: 'crate',
              id,
              version: now?.version ?? 0,
              changes: changes,
            },
          ],
        }),
      )
    },
  }
}
