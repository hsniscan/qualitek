import type { ScratchDatabase } from '@qualitek/db/testing'

// Records for a test, written by the owner of the tables: the server cannot write any yet. When it can
// (decision 0019, 5-4a), they go in through it like everything else (requests.ts).

export interface MadeRecord {
  readonly id: string
  readonly type: string
  /** Its parts with "|" between them, in capitals, as the server keeps it. */
  readonly key: string
  /** The company it belongs to. */
  readonly partyId: string | null
  readonly data: object
}

export interface MadeLink {
  readonly from: string
  readonly field: string
  readonly to: string
  /** The number of its place, from 0. */
  readonly place?: number
}

export interface MadeRecords {
  readonly projectId: string
  readonly records: readonly MadeRecord[]
  readonly links: readonly MadeLink[]
}

/** In the installation's own process, which has the database. */
export async function writeRecords(
  database: ScratchDatabase,
  { projectId, records, links }: MadeRecords,
): Promise<void> {
  const owner = await database.owner()
  try {
    await owner.query('begin')
    await owner.query(
      `insert into record (id, account_id, project_id, type, key, party_id, created_party_id, data,
                           definition_version_id, created_by, updated_by)
       select r.id, p.account_id, p.id, r.type, r.key, r."partyId", r."partyId", r.data,
              p.current_definition_id, p.created_by, p.created_by
         from project p, jsonb_to_recordset($2::jsonb)
              r (id uuid, type text, key text, "partyId" uuid, data jsonb)
        where p.id = $1`,
      [projectId, JSON.stringify(records)],
    )
    await owner.query(
      `insert into record_link (account_id, project_id, from_id, field, to_id, position, created_by)
       select p.account_id, p.id, l."from", l.field, l."to", coalesce(l.place, 0), p.created_by
         from project p, jsonb_to_recordset($2::jsonb)
              l ("from" uuid, field text, "to" uuid, place int)
        where p.id = $1`,
      [projectId, JSON.stringify(links)],
    )
    await owner.query('commit')
    // As the server would find them after a while of use.
    await owner.query('analyze record, record_link')
  } finally {
    await owner.end()
  }
}

/** Nothing is written in the project any more, and all of it is still read. */
export async function archive(database: ScratchDatabase, projectId: string): Promise<void> {
  const owner = await database.owner()
  try {
    await owner.query(`update project set status = 'archived' where id = $1`, [projectId])
  } finally {
    await owner.end()
  }
}

export interface CutDemo {
  readonly id: string
  readonly name: string
  /** A project of the same company account. */
  readonly beside: string
}

export async function cutDemo(database: ScratchDatabase, demo: CutDemo): Promise<void> {
  const owner = await database.owner()
  try {
    await owner.query(
      `insert into project (id, account_id, name, timezone, created_by, created_at, demo_sample)
       select $1, account_id, $2, timezone, created_by, now() - interval '2 minutes', 'weld_log.1'
       from project where id = $3`,
      [demo.id, demo.name, demo.beside],
    )
  } finally {
    await owner.end()
  }
}
