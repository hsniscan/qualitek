/**
 * Values that wait for a yes, for the tests of who is told of them: made-up types, and rows put in by hand, since nothing
 * asks for a value yet. A sheet has a field one list of roles may replace, one of a group, and one gathered from probes
 * that only some may upload.
 */
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { listProposals } from '../../src/index.ts'
import type { ProposalPage, ProposalsAsked } from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { change, role } from '../support.ts'
import { WRITE_DEFINITION } from './write-world.ts'
import type { Work, WriteDatabase, WriteProject } from './write-world.ts'

const label = { tr: 'x', en: 'x' }
const changes = { records: { sheet: ['read', 'update'], probe: ['read'], plan: ['read'] } }

export const PROPOSAL_DEFINITION: JsonObject = change(
  WRITE_DEFINITION,
  {
    at: ['record_types', 'plan'],
    set: {
      ...{ label, module: 'jobs', key: ['no'], party_field: 'firm' },
      fields: { no: f('text', { required: true }), firm: f('party') },
    },
  },
  {
    at: ['record_types', 'probe'],
    set: {
      ...{ label, module: 'jobs', key: ['no'] },
      fields: {
        ...{ no: f('text', { required: true }), made_on: f('date'), mark: f('text') },
        of: f('link', { to: 'sheet', reverse_label: label }),
      },
    },
  },
  {
    at: ['record_types', 'sheet'],
    set: {
      ...{ label, module: 'jobs', key: ['no'], party_field: 'holder' },
      party_access: {
        ...{ field: 'helper', assignable: ['subcontractor'] },
        via: [{ link: ['plan'], party: 'firm', scopes: ['own', 'assigned'] }],
      },
      fields: {
        ...{ no: f('text', { required: true }), note: f('text'), plan: f('link', { to: 'plan' }) },
        ...{ holder: f('party'), helper: f('party') },
        seal: f('date', { replace_by: ['main', 'checker'] }),
        firm_seal: f('party', { replace_by: ['main'] }),
        mark: f('rollup', {
          ...{ from: 'probe.of', aggregate: 'latest', field: 'mark', order_by: 'made_on' },
          ...{ importable: true, editable_by: ['checker', 'narrow'] },
        }),
      },
      field_groups: {
        tests: {
          ...{ label, repeat_over: 'sides' },
          fields: { paper: f('text', { replace_by: ['main', 'narrow'] }), share: f('number') },
        },
      },
    },
  },
  { at: ['roles', 'main'], set: role(changes) },
  { at: ['roles', 'checker'], set: role({ ...changes, hidden_fields: { sheet: ['tests'] } }) },
  // writes everything of every company, and is named nowhere
  { at: ['roles', 'site'], set: role(changes) },
  { at: ['roles', 'narrow'], set: role({ ...changes, party_scope: 'own' }) },
  { at: ['roles', 'sub'], set: role({ ...changes, party_scope: 'own' }) },
  { at: ['roles', 'given'], set: role({ ...changes, party_scope: 'assigned' }) },
  { at: ['roles', 'onlooker'], set: role({ records: { sheet: ['read'] } }) },
)

export interface SheetRow {
  readonly id: string
  readonly no: string
  readonly holder: string | null
  readonly helper: string | null
  readonly creator: string | null
  readonly data: object
}
export interface ProposalRow {
  readonly id: string
  readonly recordId: string
  readonly path: string
  readonly before: unknown
  readonly value: unknown
  readonly status: 'open' | 'accepted' | 'rejected' | 'withdrawn'
  readonly partyId: string | null
  readonly ownerThen: string | null
  readonly askedBy: string
  readonly runId: string | null
  readonly decidedBy: string | null
  readonly decidedFor: string | null
  readonly note: string | null
}

/** Puts rows in as the owner of the tables does, whom no rule stops. */
export function handsOf(
  { owner }: WriteDatabase,
  at: WriteProject,
  by: string,
): {
  readonly record: (type: string, row: Partial<SheetRow>) => Promise<string>
  readonly link: (from: string, field: string, to: string) => Promise<void>
  readonly give: (recordId: string, partyId: string) => Promise<void>
  readonly run: (fileName: string, by: string) => Promise<string>
  readonly propose: (row: Partial<ProposalRow> & { readonly recordId: string }) => Promise<string>
} {
  const here = [at.accountId, at.projectId]
  return {
    record: async (type, { id = randomUUID(), no = id, data = {}, ...row }) => {
      await owner.query(
        `insert into record (id, account_id, project_id, type, key, data, definition_version_id, party_id,
                             second_party_id, created_party_id, created_by, updated_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)`,
        [
          ...[id, ...here, type, no, JSON.stringify({ no, ...data }), at.versionId],
          ...[row.holder ?? null, row.helper ?? null, row.creator ?? null, by],
        ],
      )
      return id
    },
    link: async (from, field, to) => {
      await owner.query(
        `insert into record_link (account_id, project_id, from_id, field, to_id, created_by)
         values ($1, $2, $3, $4, $5, $6)`,
        [...here, from, field, to, by],
      )
    },
    give: async (recordId, partyId) => {
      await owner.query(
        `insert into record_assignment (account_id, project_id, record_id, party_id, created_by)
         values ($1, $2, $3, $4, $5)`,
        [...here, recordId, partyId, by],
      )
    },
    run: async (fileName, who) => {
      const id = randomUUID()
      await owner.query(
        `insert into import_run (id, account_id, project_id, definition_version_id, record_type, import_id,
                                 file_name, file_hash, file_rows, created_by)
         values ($1, $2, $3, $4, 'sheet', 'x', $5, 'x', 1, $6)`,
        [id, ...here, at.versionId, fileName, who],
      )
      return id
    },
    propose: async ({ id = randomUUID(), path = 'seal', value = '2026-02-03', ...row }) => {
      const json = (one: unknown): string | null => (one == null ? null : JSON.stringify(one))
      await owner.query(
        `insert into value_proposal (id, account_id, project_id, record_type, record_id, record_seq, path, before, value,
                                     party_id, owner_party_id, run_id, created_by)
         values ($1, $2, $3, 'sheet', $4, 0, $5, $6, $7, $8, $9, $10, $11)`,
        [
          ...[id, ...here, row.recordId, path, json(row.before), json(value)],
          ...[row.partyId ?? null, row.ownerThen ?? null, row.runId ?? null, row.askedBy ?? by],
        ],
      )
      if (row.status !== undefined && row.status !== 'open')
        await owner.query(
          `update value_proposal set status = $2, decided_by = $3, decided_at = now(), decision_note = $4,
                                     decided_party_id = $5
            where id = $1`,
          [id, row.status, row.decidedBy ?? by, row.note ?? null, row.decidedFor ?? null],
        )
      return id
    },
  }
}

export const asking =
  (asked?: ProposalsAsked): Work<ProposalPage | null> =>
  (tx, writer) => {
    const grant = writer.access.record('sheet', 'read')
    if (grant === null) throw new Error('reads no sheets')
    return listProposals(tx, writer, grant, asked)
  }
