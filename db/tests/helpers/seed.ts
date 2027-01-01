// Builds valid rows for every project-scoped table, following the foreign keys. Table-aware on
// purpose (test code); the isolation test fails if a table in the catalog has no factory here.
// All values are made up (rule 9) and no value names a record type of any package (rule 1).
import { randomBytes, randomUUID } from 'node:crypto'
import type pg from 'pg'

export interface Tenant {
  readonly accountId: string
  readonly projectId: string
  readonly userId: string
  readonly partyId: string
  readonly definitionVersionId: string
  readonly operationId: string
  readonly recordId: string
  readonly otherRecordId: string
  readonly stepInstanceId: string
  readonly packageId: string
  /** Not there when the migrations stop before 0044. */
  readonly importMappingId?: string
  readonly importRunId?: string
  /**
   * Users created by the owner for factories that need a fresh user (project_member). The
   * application role has no access to app_user (decision 0008), so it cannot create them itself.
   */
  readonly spareUserIds: readonly string[]
  /** One seeded row id per project-scoped table. */
  readonly rows: Readonly<Record<string, string>>
}

export type Row = Readonly<Record<string, unknown>>

/** The ids a factory can point at; a Tenant once seeded, a partial one while seeding. */
type Parents = Pick<Tenant, 'accountId' | 'projectId' | 'userId' | 'spareUserIds'> &
  Partial<Omit<Tenant, 'accountId' | 'projectId' | 'userId' | 'spareUserIds' | 'rows'>>

/** Spare users per tenant; project_member rows built in one transaction rotate through them. */
const SPARE_USERS = 16

let spareCursor = 0
function spareUser(t: Parents): string {
  spareCursor += 1
  return need(t.spareUserIds[spareCursor % t.spareUserIds.length], 'spare user')
}

let counter = 0
function unique(prefix: string): string {
  counter += 1
  return `${prefix}_${String(counter)}_${randomUUID().slice(0, 8)}`
}

function need(value: string | undefined, name: string): string {
  if (value === undefined) throw new Error(`seed: ${name} is not seeded yet`)
  return value
}

/** A parameterised INSERT for one row; identifiers are quoted. */
export function insertStatement(
  client: pg.ClientBase,
  table: string,
  row: Row,
): [string, unknown[]] {
  const columns = Object.keys(row)
  const sql =
    `insert into ${client.escapeIdentifier(table)} ` +
    `(${columns.map((c) => client.escapeIdentifier(c)).join(', ')}) ` +
    `values (${columns.map((_, i) => `$${String(i + 1)}`).join(', ')})`
  return [sql, Object.values(row)]
}

export async function insertRow(
  client: pg.ClientBase,
  table: string,
  row: Row,
): Promise<pg.QueryResult> {
  const [sql, values] = insertStatement(client, table, row)
  return client.query(sql, values)
}

/** Creates a user row; the owner's job (the application role has no access to app_user). */
export async function newUser(client: pg.ClientBase): Promise<string> {
  const id = randomUUID()
  await insertRow(client, 'app_user', {
    id,
    email: `${unique('user')}@example.test`,
    display_name: 'Test User',
  })
  return id
}

type Factory = (client: pg.ClientBase, t: Parents) => Row | Promise<Row>

const base = (t: Parents): Row => ({
  id: randomUUID(),
  account_id: t.accountId,
  project_id: t.projectId,
  created_by: t.userId,
})

/**
 * One factory per project-scoped table, in an order where every parent comes first. Each call
 * returns a new valid row with fresh unique values.
 */
export const FACTORIES: Readonly<Record<string, Factory>> = {
  party: (_c, t) => ({
    ...base(t),
    key: unique('party'),
    name: unique('Party'),
    kind: 'client',
  }),
  definition_version: (_c, t) => ({
    ...base(t),
    version_no: (counter += 1),
    schema_version: '1',
    document: { sample: true },
    source: 'screen',
  }),
  operation: (_c, t) => ({
    ...base(t),
    kind: 'edit',
    actor_id: t.userId,
    definition_version_id: need(t.definitionVersionId, 'definition_version'),
  }),
  record: (_c, t) => ({
    ...base(t),
    type: 'sample_type',
    key: unique('key'),
    definition_version_id: need(t.definitionVersionId, 'definition_version'),
    updated_by: t.userId,
  }),
  step_instance: (_c, t) => ({
    ...base(t),
    record_id: need(t.recordId, 'record'),
    workflow: 'sample_workflow',
    step: 'sample_step',
    // A draft carries its author from the start (decision 0008).
    submitted_by: t.userId,
  }),
  project_member: (_c, t) => ({
    ...base(t),
    user_id: spareUser(t),
    role_keys: ['sample_role'],
    party_id: need(t.partyId, 'party'),
  }),
  invitation: (_c, t) => ({
    ...base(t),
    email: `${unique('invite')}@example.test`,
    role_keys: ['sample_role'],
    party_id: need(t.partyId, 'party'),
    token_hash: randomBytes(32),
    expires_at: new Date(Date.now() + 7 * 86_400_000),
  }),
  definition_patch: (_c, t) => ({
    ...base(t),
    base_version_id: need(t.definitionVersionId, 'definition_version'),
    patch: { ops: [] },
  }),
  record_link: (_c, t) => ({
    ...base(t),
    from_id: need(t.recordId, 'record'),
    field: 'sample_link',
    to_id: need(t.otherRecordId, 'record'),
  }),
  // Ended: a record is assigned to a party once at a time, and a new row has to fit beside the seeded one.
  record_assignment: (_c, t) => ({
    ...base(t),
    record_id: need(t.recordId, 'record'),
    party_id: need(t.partyId, 'party'),
    deleted_at: new Date(),
    deleted_by: t.userId,
  }),
  record_row: (_c, t) => ({
    ...base(t),
    record_id: need(t.recordId, 'record'),
    field: 'sample_rows',
    row_key: unique('row'),
  }),
  record_key_history: (_c, t) => ({
    ...base(t),
    record_id: need(t.recordId, 'record'),
    old_key: unique('old'),
    operation_id: need(t.operationId, 'operation'),
  }),
  sequence_counter: (_c, t) => ({ ...base(t), sequence_key: unique('seq') }),
  step_point: (_c, t) => ({
    ...base(t),
    step_instance_id: need(t.stepInstanceId, 'step_instance'),
    party_id: need(t.partyId, 'party'),
    point_type: 'hold',
  }),
  state_history: (_c, t) => ({
    ...base(t),
    record_id: need(t.recordId, 'record'),
    workflow: 'sample_workflow',
    to_state: 'sample_state',
    changed_by: t.userId,
  }),
  record_change: (_c, t) => ({
    ...base(t),
    operation_id: need(t.operationId, 'operation'),
    record_id: need(t.recordId, 'record'),
    record_type: 'sample_type',
    path: 'sample_field',
    old_value: null,
    new_value: { value: 1 },
  }),
  import_mapping: (_c, t) => ({
    ...base(t),
    record_type: 'sample_type',
    party_id: need(t.partyId, 'party'),
    name: unique('mapping'),
    header_hash: unique('hash'),
    document: { form: 1 },
  }),
  import_run: (_c, t) => ({
    ...base(t),
    definition_version_id: need(t.definitionVersionId, 'definition_version'),
    actor_party_id: need(t.partyId, 'party'),
    record_type: 'sample_type',
    import_id: 'sample_import',
    mapping_id: t.importMappingId ?? null,
    file_name: 'sample.xlsx',
    file_hash: unique('hash'),
    file_rows: 1,
  }),
  import_chunk: (_c, t) => ({
    ...base(t),
    run_id: need(t.importRunId, 'import_run'),
    part: (counter += 1),
    digest: unique('digest'),
    reply: {},
    record_ids: [need(t.recordId, 'record')],
  }),
  value_proposal: (_c, t) => ({
    ...base(t),
    run_id: t.importRunId ?? null,
    source_operation_id: need(t.operationId, 'operation'),
    record_type: 'sample_type',
    record_id: need(t.recordId, 'record'),
    record_seq: 0,
    path: unique('place'),
    value: JSON.stringify('A'),
    party_id: need(t.partyId, 'party'),
    owner_party_id: need(t.partyId, 'party'),
  }),
  // No created_by: a row is its own person's.
  view_preference: (_c, t) => ({
    id: randomUUID(),
    account_id: t.accountId,
    project_id: t.projectId,
    user_id: t.userId,
    view_id: unique('view'),
    data: { dense: true },
  }),
}

async function setSession(client: pg.ClientBase, t: Parents): Promise<void> {
  await client.query(`select set_config('app.account_id', $1, true)`, [t.accountId])
  await client.query(`select set_config('app.project_id', $1, true)`, [t.projectId])
}

async function tableExists(client: pg.ClientBase, table: string): Promise<boolean> {
  const sql = 'select to_regclass($1) is not null as there'
  return (await client.query<{ there: boolean }>(sql, [table])).rows[0]?.there === true
}

/** Columns of a later migration: a test that stops before it seeds the row without them. */
const LATER_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  record_change: ['record_type'],
  operation: ['definition_version_id'],
}

async function withoutLaterColumns(client: pg.ClientBase, table: string, row: Row): Promise<Row> {
  const later = LATER_COLUMNS[table]
  if (later === undefined) return row
  const { rows } = await client.query<{ name: string }>(
    `select attname::text as name from pg_attribute
      where attrelid = $1::regclass and attname = any ($2::text[])`,
    [table, later],
  )
  const missing = later.filter((name) => !rows.some((r) => r.name === name))
  return Object.fromEntries(Object.entries(row).filter(([name]) => !missing.includes(name)))
}

async function seedAccount(
  owner: pg.ClientBase,
  accountId: string,
): Promise<{ userId: string; packageId: string }> {
  const userId = await newUser(owner)
  await insertRow(owner, 'account', { id: accountId, name: 'Test Account', created_by: userId })
  await owner.query(`select set_config('app.account_id', $1, true)`, [accountId])
  await insertRow(owner, 'account_member', {
    account_id: accountId,
    user_id: userId,
    account_role: 'owner',
    created_by: userId,
  })
  const packageId = randomUUID()
  await insertRow(owner, 'package', {
    id: packageId,
    account_id: accountId,
    key: unique('pkg'),
    version: '1.0.0',
    kind: 'shared',
    title: { tr: 'Paket', en: 'Package' },
    document: {},
    created_by: userId,
  })
  return { userId, packageId }
}

/**
 * Seeds one project with at least one valid row in every project-scoped table. Without
 * `sameAccountAs`, the project gets a new account with one user, one membership and a private
 * package; with it, the project is a second project inside that tenant's account (same user,
 * same package); with `demoSample` it is a demo project (0037). Runs as the owner (setup the application role is not meant to do), inside a
 * transaction whose session settings match the tenant, so it works whether or not the owner
 * bypasses row level security.
 */
export async function seedTenant(
  owner: pg.ClientBase,
  sameAccountAs?: Tenant,
  demoSample?: string,
): Promise<Tenant> {
  const accountId = sameAccountAs?.accountId ?? randomUUID()
  const projectId = randomUUID()
  await owner.query('begin')
  try {
    const { userId, packageId } =
      sameAccountAs === undefined
        ? await seedAccount(owner, accountId)
        : { userId: sameAccountAs.userId, packageId: sameAccountAs.packageId }
    const spareUserIds: string[] = []
    for (let i = 0; i < SPARE_USERS; i += 1) spareUserIds.push(await newUser(owner))
    await setSession(owner, { accountId, projectId, userId, spareUserIds })
    await insertRow(owner, 'project', {
      id: projectId,
      account_id: accountId,
      name: 'Test Project',
      created_by: userId,
      ...(demoSample === undefined ? {} : { demo_sample: demoSample }),
    })

    const rows: Record<string, string> = {}
    const parentKey: Readonly<Record<string, keyof Tenant>> = {
      party: 'partyId',
      definition_version: 'definitionVersionId',
      operation: 'operationId',
      record: 'recordId',
      step_instance: 'stepInstanceId',
      import_mapping: 'importMappingId',
      import_run: 'importRunId',
    }
    let current: Parents = { accountId, projectId, userId, packageId, spareUserIds }
    for (const [table, factory] of Object.entries(FACTORIES)) {
      // a test may stop the migrations before the one that makes the table
      if (!(await tableExists(owner, table))) continue
      const row = await withoutLaterColumns(owner, table, await factory(owner, current))
      await insertRow(owner, table, row)
      const id = String(row['id'])
      rows[table] = id
      const key = parentKey[table]
      if (key !== undefined) current = { ...current, [key]: id }
      if (table === 'record') {
        const other = await FACTORIES['record']?.(owner, current)
        if (other === undefined) throw new Error('seed: record factory missing')
        await insertRow(owner, 'record', other)
        current = { ...current, otherRecordId: String(other['id']) }
      }
    }
    await owner.query(`update project set current_definition_id = $1 where id = $2`, [
      current.definitionVersionId,
      projectId,
    ])
    await owner.query('commit')
    return {
      accountId,
      projectId,
      userId,
      packageId,
      spareUserIds,
      partyId: need(current.partyId, 'party'),
      definitionVersionId: need(current.definitionVersionId, 'definition_version'),
      operationId: need(current.operationId, 'operation'),
      recordId: need(current.recordId, 'record'),
      otherRecordId: need(current.otherRecordId, 'record'),
      stepInstanceId: need(current.stepInstanceId, 'step_instance'),
      ...(current.importMappingId === undefined
        ? {}
        : { importMappingId: current.importMappingId }),
      ...(current.importRunId === undefined ? {} : { importRunId: current.importRunId }),
      rows,
    }
  } catch (error) {
    await owner.query('rollback')
    throw error
  }
}

/** A fresh valid row for the table, pointing at the tenant's parents. */
export async function buildRow(client: pg.ClientBase, table: string, t: Tenant): Promise<Row> {
  const factory = FACTORIES[table]
  if (factory === undefined) {
    throw new Error(`${table}: seed.ts içinde satır üreticisi yok / no row factory for this table`)
  }
  return await factory(client, t)
}
