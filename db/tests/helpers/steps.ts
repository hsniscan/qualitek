// Approvals as the engine will write them (decision 0014 §16; phase 2), for the tests of 0019: a
// step or a state is a step_instance row, a party's point a step_point row. The caller opens the
// transaction and the project's scope.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { buildRow, insertRow, insertStatement } from './seed.ts'
import type { Row, Tenant } from './seed.ts'
import { attempt } from '../../src/testing/scratch.ts'
import type { Outcome } from '../../src/testing/scratch.ts'

/** The roles a decision or a closed point carries in the tests; made up. */
export const ACTING_ROLES: readonly string[] = ['sample_approver']

/** A day ago: a decision written with now() comes after it (decided_at >= submitted_at). */
export const SUBMITTED_AT = new Date(Date.now() - 86_400_000)

/** An UPDATE's assignments that decide a submitted row: $2 is the person, $3 the party. */
export const decide = (status: 'approved' | 'rejected'): string =>
  `status = '${status}', decided_by = $2, decided_at = now(),
   decided_role_keys = '{sample_approver}', decided_party_id = $3`

/** The assignments that close a point: $2 is the person. */
export const closePoint = (status: 'approved' | 'waived'): string =>
  `status = '${status}', acted_by = $2, acted_at = now(), acted_role_keys = '{sample_approver}'`

/** Each approval is its own step, so attempts of different tests never collide. */
export const freshStep = (): string => `sample_step_${randomUUID().slice(0, 8)}`

export interface Approval {
  readonly by: string
  /** Null: an account owner without a party. */
  readonly party: string | null
  readonly record?: string
  readonly step?: string
}

export interface Written extends Outcome {
  readonly row: Row
}

/** Inserts a row and throws when it is refused: the preparation of what is tested. */
async function prepared(client: pg.ClientBase, t: Tenant, table: string, over: Row): Promise<Row> {
  const row = { ...(await buildRow(client, table, t)), ...over }
  await insertRow(client, table, row)
  return row
}

export const submittedStep = (client: pg.ClientBase, t: Tenant, over: Row = {}): Promise<Row> =>
  prepared(client, t, 'step_instance', {
    step: freshStep(),
    status: 'submitted',
    submitted_at: SUBMITTED_AT,
    ...over,
  })

/** Submits a step (or a state: the engine writes both alike) and approves it. */
export async function approveStep(client: pg.ClientBase, t: Tenant, a: Approval): Promise<Written> {
  const row = await submittedStep(client, t, {
    record_id: a.record ?? t.recordId,
    step: a.step ?? freshStep(),
  })
  const outcome = await attempt(
    client,
    `update step_instance set ${decide('approved')} where id = $1`,
    [row['id'], a.by, a.party],
  )
  return { ...outcome, row }
}

/** An invited point of a party on the attempt, or on a new submitted attempt of the record. */
export async function invitedPoint(
  client: pg.ClientBase,
  t: Tenant,
  party: string,
  on: { readonly attempt?: Row; readonly record?: string } = {},
): Promise<Row> {
  const step =
    on.attempt ?? (await submittedStep(client, t, { record_id: on.record ?? t.recordId }))
  return prepared(client, t, 'step_point', { step_instance_id: step['id'], party_id: party })
}

/** Opens a point of the party on an attempt of the record and approves it. */
export async function approvePoint(
  client: pg.ClientBase,
  t: Tenant,
  a: Approval & { readonly party: string; readonly attempt?: Row },
): Promise<Written> {
  const row = await invitedPoint(client, t, a.party, a)
  const outcome = await attempt(
    client,
    `update step_point set ${closePoint('approved')} where id = $1`,
    [row['id'], a.by],
  )
  return { ...outcome, row }
}

const COPIED = ['record_id', 'workflow', 'step', 'attempt_no', 'submitted_by', 'submitted_at']

/** What a revoke row of the approved attempt holds; the person has a role of the revoke list. */
export const revokeRow = (approved: Row, by: string, party: string | null = null): Row => ({
  ...Object.fromEntries(COPIED.filter((c) => c in approved).map((c) => [c, approved[c]])),
  status: 'revoked',
  decided_by: by,
  decided_at: new Date(),
  decided_role_keys: ['sample_revoker'],
  decided_party_id: party,
  revokes_step_instance_id: approved['id'],
})

export async function revoke(
  client: pg.ClientBase,
  t: Tenant,
  approved: Row,
  by: string,
  party: string | null = null,
): Promise<Written> {
  const row = { ...(await buildRow(client, 'step_instance', t)), ...revokeRow(approved, by, party) }
  return { ...(await attempt(client, ...insertStatement(client, 'step_instance', row))), row }
}

/** The parties the tests approve for; the owner writes them (no INSERT for the application). */
export interface Sides {
  readonly contractor: string
  readonly client: string
  readonly otherClient: string
  readonly subcontractor: string
}

export async function newSides(owner: pg.ClientBase, t: Tenant): Promise<Sides> {
  const party = async (kind: string): Promise<string> =>
    String((await prepared(owner, t, 'party', { kind }))['id'])
  return {
    contractor: await party('main_contractor'),
    client: await party('client'),
    otherClient: await party('client'),
    subcontractor: await party('subcontractor'),
  }
}

/** A new record of the project. */
export const newRecord = async (client: pg.ClientBase, t: Tenant): Promise<string> =>
  String((await prepared(client, t, 'record', {}))['id'])
