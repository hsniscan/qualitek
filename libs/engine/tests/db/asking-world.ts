/**
 * A list of crates whose seal belongs together and is replaced by some only, and whose looks are gathered from
 * inspections and uploaded by some only: who else writes there asks for it (decision 0034 §7). All values are made up.
 */
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { listProposals, withdrawProposals, writeRecords } from '../../src/index.ts'
import type { ProposalsWithdrawn, ToldProposal, Wrote } from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { change, role } from '../support.ts'
import { IMPORT_DEFINITION, next, uploadsOf } from './import-world.ts'
import type { Uploads } from './import-world.ts'
import { opening, row, writtenOf } from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

const label = { tr: 'x', en: 'x' }
const every = ['read', 'create', 'update', 'delete', 'import']
const changes = ['read', 'update', 'import']
const sealed = { replace_by: ['main', 'sealer'] }
const gathered = (field: string): object =>
  f('rollup', {
    ...{ from: 'inspection.crates', aggregate: 'latest', field, order_by: 'made_on' },
    ...{ importable: true, editable_by: ['main'] },
  })

export const ASKING_DEFINITION: JsonObject = change(
  IMPORT_DEFINITION,
  {
    at: ['record_types', 'inspection'],
    set: {
      ...{ label, module: 'jobs', key: ['inspection_no'] },
      fields: {
        inspection_no: f('sequence', { pattern: 'I-{000}' }),
        crates: f('link', { to: 'crate', many: true }),
        made_on: f('date', { happened: true }),
        outcome: f('choice', { options: 'colours' }),
        depth: f('number', { min: 0 }),
      },
    },
  },
  ...Object.entries({
    ...{ sealed_on: f('date', sealed), seal_no: f('text', sealed), seal: f('text', sealed) },
    // decided by itself
    stamp: f('text', sealed),
    guard: f('link', { to: 'box', ...sealed }),
    outcome: gathered('outcome'),
  }).map(([name, set]) => ({ at: ['record_types', 'crate', 'fields', name], set })),
  {
    at: ['record_types', 'crate', 'field_groups'],
    set: {
      looks: {
        ...{ label, repeat_over: 'sides' },
        fields: { outcome: gathered('outcome'), depth: gathered('depth'), remark: f('text') },
      },
    },
  },
  {
    at: ['record_types', 'crate', 'decided_together'],
    set: [['sealed_on', 'seal_no', 'seal']],
  },
  {
    at: ['roles', 'main'],
    set: role({ records: { crate: every, box: ['read', 'create'], inspection: ['read'] } }),
  },
  // may replace, in a company whose others may not
  { at: ['roles', 'sealer'], set: role({ party_scope: 'own', records: { crate: changes } }) },
  // of every company, and named nowhere
  {
    at: ['roles', 'site'],
    set: role({ records: { crate: ['create', ...changes], box: ['read'] } }),
  },
  {
    at: ['roles', 'sub'],
    set: role({ party_scope: 'own', records: { crate: changes, box: ['read'] } }),
  },
  {
    at: ['roles', 'blind_sub'],
    set: role({
      ...{ party_scope: 'own', records: { crate: changes, box: ['read'] } },
      hidden_fields: { crate: ['seal_no', 'outcome', 'stamp'] },
    }),
  },
)

/** A row of the table itself: what is kept, whoever may be told of it. */
export interface KeptProposal {
  readonly id: string
  readonly recordId: string
  readonly path: string
  readonly before: unknown
  readonly value: unknown
  readonly status: string
  readonly partyId: string | null
  readonly ownerThen: string | null
  readonly askedBy: string
  readonly runId: string | null
  readonly operationId: string | null
  readonly seq: number
  readonly decidedBy: string | null
  readonly decidedFor: string | null
}

export interface Asking {
  readonly at: WriteProject
  /** May replace and upload everything. */
  readonly main: Writer
  /** Two of one company. */
  readonly sub: Writer
  readonly colleague: Writer
  readonly up: Uploads
  /** A crate of `sub`, written by `main`; its id. Version 1. */
  readonly crate: (values?: object, owner?: string) => Promise<string>
  readonly dataOf: (id: string) => Promise<JsonObject & { readonly version: number }>
  /** A change in the table, by a page that knows of values that wait unless it is told otherwise. */
  readonly write: (
    who: Writer,
    id: string,
    changes: object,
    more?: {
      readonly version?: number
      readonly requestId?: string
      readonly proposes?: boolean | null
    },
  ) => Promise<Wrote>
  readonly kept: () => Promise<readonly KeptProposal[]>
  /** `path: before -> value` of those that wait, in the order of their paths. */
  readonly open: () => Promise<readonly string[]>
  readonly told: (who: Writer) => Promise<readonly ToldProposal[]>
  readonly withdraw: (who: Writer, ids: readonly string[]) => Promise<ProposalsWithdrawn>
  readonly count: (table: string) => Promise<number>
}

export async function askingIn(db: WriteDatabase): Promise<Asking> {
  const at = await db.project()
  const main = await db.person(at, ['main'], null)
  const sub = await db.person(at, ['sub'], at.us)
  const colleague = await db.person(at, ['sub'], at.us)
  const kept: Asking['kept'] = async () =>
    (
      await db.owner.query<KeptProposal>(
        `select id, record_id as "recordId", path, before, value, status, party_id as "partyId",
                owner_party_id as "ownerThen", created_by as "askedBy", run_id as "runId",
                source_operation_id as "operationId", record_seq::int as seq, decided_by as "decidedBy",
                decided_party_id as "decidedFor"
           from value_proposal where project_id = $1 order by record_id, path, created_at, id`,
        [at.projectId],
      )
    ).rows
  return {
    ...{ at, main, sub, colleague, kept, up: uploadsOf(db, at) },
    crate: async (values = {}, owner = at.us) => {
      const id = randomUUID()
      const { gathered: loaded = {}, ...plain } = values as { readonly gathered?: object }
      const made = { crate_no: id, owner, ...plain }
      const wrote = writtenOf(await db.write(at, main, opening([row('crate', made, id)])))
      if (wrote.refused.length > 0) throw new Error(JSON.stringify(wrote.refused))
      // gathered values, which only a file may bring
      if (Object.keys(loaded).length > 0)
        await db.owner.query('update record set data = data || $2::jsonb where id = $1', [
          ...[id, JSON.stringify(loaded)],
        ])
      return id
    },
    dataOf: async (id) => {
      const { rows } = await db.owner.query<{ data: JsonObject; version: number }>(
        'select data, version from record where id = $1',
        [id],
      )
      const [found] = rows
      if (found === undefined) throw new Error('no crate')
      return { ...found.data, version: found.version }
    },
    write: (who, id, asked, { version = 1, requestId = randomUUID(), proposes = true } = {}) =>
      db.write(at, who, (tx, writer) =>
        writeRecords(tx, writer, {
          ...{ requestId, person: who.userId },
          rows: [
            {
              ...{ op: 'update', type: 'crate', id, version, changes: asked },
              ...(proposes === null ? {} : { proposes }),
            },
          ],
        }),
      ),
    open: async () =>
      (await kept())
        .filter(({ status }) => status === 'open')
        .map(({ path, before, value }) => `${path}: ${String(before)} -> ${String(value)}`),
    told: (who) =>
      db.write(at, who, async (tx, writer) => {
        const grant = writer.access.record('crate', 'read')
        if (grant === null) throw new Error('reads no crates')
        return (await listProposals(tx, writer, grant))?.proposals ?? []
      }),
    withdraw: (who, ids) =>
      db.write(at, who, (tx, writer) => {
        const grant = writer.access.record('crate', 'read')
        if (grant === null) throw new Error('reads no crates')
        return withdrawProposals(tx, writer, grant, { person: who.userId, ids })
      }),
    count: async (table) =>
      (
        await db.owner.query<{ n: number }>(
          `select count(*)::int as n from ${table} where project_id = $1`,
          [at.projectId],
        )
      ).rows[0]?.n ?? 0,
  }
}

/** A row of a file, with texts that no field of it can hold. */
export const filed = (
  id: string,
  changes: object,
  { version = 1, line = 1, texts = {} }: { version?: number; line?: number; texts?: object } = {},
): ReturnType<typeof next> => ({
  ...next(id, version, changes, line),
  ...(Object.keys(texts).length === 0 ? {} : { texts: texts as Record<string, string> }),
})
