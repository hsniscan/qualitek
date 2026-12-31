// Reads the table list and the isolation rules from the PostgreSQL catalog. Nothing here is a
// hand-written table list except EXEMPT_TABLES, the named exemptions with their reasons.
import type pg from 'pg'

/** The only tables that do not carry project_id. Each needs a reason (decision 0008). */
export const EXEMPT_TABLES: Readonly<Record<string, string>> = {
  account:
    'Müşteri hesabı; projeden önce gelir. İş 2: uygulama rolünün bu tabloda hiçbir yetkisi yok; ' +
    'İş 3 erişimi dar yollarla (satır kuralı ya da SECURITY DEFINER işlev) açar.',
  app_user:
    'Kişi; hesaptan ve projeden bağımsızdır. İş 2: uygulama rolünün bu tabloda hiçbir yetkisi ' +
    'yok (password_hash, mfa_secret); İş 3 erişimi dar yollarla açar, mfa_secret doğrudan ' +
    'erişime kapalı kalır.',
  account_member: 'Hesap üyeliği; hesap düzeyinde yalıtılır (app.account_id).',
  account_member_event:
    'Hesap üyeliğinin geçmişi (kim, kimi, ne zaman sahip yaptı ya da çıkardı); hesaba aittir, ' +
    'projeye değil. Yalnız ekleme alır. Uygulama rolünün tabloda ve sırasında hiçbir yetkisi yok; ' +
    'yalnız hesap işlevleri okur ve yazar (karar 0013).',
  account_template:
    'Firma şablonu (karar 0033); hesaba aittir ve kaynak projesi silinince de durur, bu yüzden ' +
    'project_id taşımaz. Uygulama rolünün tabloda hiçbir yetkisi yok; yalnız şablon işlevleri okur ' +
    've yazar.',
  project: 'Projenin kendisi; hesap düzeyinde yalıtılır (app.account_id).',
  package: 'Hazır paket; herkese açık ya da tek hesaba ait, projeye değil.',
  app_session:
    'Kullanıcının giriş oturumu; projeden önce gelir. Uygulama rolünün hiçbir yetkisi yok; ' +
    'yalnız giriş işlevleri okur ve yazar (karar 0010).',
  auth_throttle:
    'Yanlış giriş ve kayıt sayaçları; proje ya da hesap bilinmeden tutulur. Uygulama rolünün ' +
    'hiçbir yetkisi yok; yalnız giriş işlevleri okur ve yazar (karar 0010).',
}

/** Tables the runner itself owns and the application never reads. */
const RUNNER_TABLES: ReadonlySet<string> = new Set(['schema_migration'])

/**
 * The isolation predicate every project-scoped policy must use, for USING and WITH CHECK. It is
 * compared after PostgreSQL deparses it (see expectedIsolationExpression), so spacing and casts
 * written here do not have to match the migration's text, only its meaning.
 */
export const ISOLATION_PREDICATE =
  "project_id = nullif(current_setting('app.project_id', true), '')::uuid " +
  "and account_id = nullif(current_setting('app.account_id', true), '')::uuid"

interface TableEntry {
  readonly oid: number
  readonly name: string
}

/**
 * Ordinary and partitioned tables in every schema that is not a system or temporary one
 * (pg_catalog, information_schema, pg_toast, pg_temp_N, ...). Tables in public are named bare;
 * tables elsewhere as schema.table, so a table created outside public cannot escape the checks.
 */
async function listTableEntries(client: pg.ClientBase): Promise<readonly TableEntry[]> {
  const result = await client.query<TableEntry>(`
    select c.oid::int as oid,
           case when n.nspname = 'public' then c.relname
                else n.nspname || '.' || c.relname end as name
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p')
       and n.nspname not in ('pg_catalog', 'information_schema')
       and n.nspname not like 'pg\\_%'
     order by name`)
  return result.rows.filter((row) => !RUNNER_TABLES.has(row.name))
}

export async function listTables(client: pg.ClientBase): Promise<readonly string[]> {
  return (await listTableEntries(client)).map((row) => row.name)
}

/** Every listed table that is not exempt: the tables that must be project-isolated. */
export async function listProjectTables(client: pg.ClientBase): Promise<readonly string[]> {
  return (await listTables(client)).filter((name) => !(name in EXEMPT_TABLES))
}

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim()

/**
 * Lets PostgreSQL deparse ISOLATION_PREDICATE on a throwaway temporary table with the same two
 * columns, so the expected text is produced by the same deparser as the real policies' text and
 * cannot drift from it. The predicate itself is written here, in the test, and not read from the
 * migration's helper function: a wrong helper therefore fails this check.
 */
export async function expectedIsolationExpression(client: pg.ClientBase): Promise<string> {
  const table = 'qualitek_policy_reference'
  await client.query(`create temporary table ${table} (account_id uuid, project_id uuid)`)
  try {
    await client.query(
      `create policy reference on pg_temp.${table}
         using (${ISOLATION_PREDICATE}) with check (${ISOLATION_PREDICATE})`,
    )
    const result = await client.query<{ qual: string; check: string }>(
      `select pg_get_expr(p.polqual, p.polrelid) as qual,
              pg_get_expr(p.polwithcheck, p.polrelid) as check
         from pg_policy p where p.polrelid = 'pg_temp.${table}'::regclass`,
    )
    const row = result.rows[0]
    if (row === undefined || collapse(row.qual) !== collapse(row.check)) {
      throw new Error('reference policy could not be deparsed')
    }
    return collapse(row.qual)
  } finally {
    await client.query(`drop table pg_temp.${table}`)
  }
}

interface TableFacts {
  readonly oid: number
  readonly rls: boolean
  readonly force_rls: boolean
  readonly account_id_not_null: boolean | null
  readonly project_id_not_null: boolean | null
}

interface PolicyFacts {
  readonly polrelid: number
  readonly cmd: string
  readonly permissive: boolean
  /** The policy applies to every role (polroles = {0}, no TO clause). */
  readonly all_roles: boolean
  readonly qual: string | null
  readonly check: string | null
}

/**
 * Returns one problem per rule broken. An empty list means: every exempt table exists and has
 * no project_id; every other table has account_id and project_id NOT NULL, row level security
 * enabled and forced, and exactly one policy: permissive, for all commands and all roles (no TO
 * clause: a policy naming a role also ties that role to the table cluster-wide), whose USING and
 * WITH CHECK both deparse to exactly the isolation predicate.
 */
export async function isolationProblems(
  client: pg.ClientBase,
  exempt: Readonly<Record<string, string>> = EXEMPT_TABLES,
): Promise<readonly string[]> {
  const entries = await listTableEntries(client)
  const names = new Map(entries.map((e) => [e.oid, e.name]))
  const oids = entries.map((e) => e.oid)
  const expected = await expectedIsolationExpression(client)
  const tables = await client.query<TableFacts>(
    `
    select c.oid::int as oid,
           c.relrowsecurity as rls,
           c.relforcerowsecurity as force_rls,
           (select a.attnotnull from pg_attribute a
             where a.attrelid = c.oid and a.attname = 'account_id' and not a.attisdropped)
             as account_id_not_null,
           (select a.attnotnull from pg_attribute a
             where a.attrelid = c.oid and a.attname = 'project_id' and not a.attisdropped)
             as project_id_not_null
      from pg_class c
     where c.oid = any($1::oid[])
     order by c.relnamespace::regnamespace::text, c.relname`,
    [oids],
  )
  const policies = await client.query<PolicyFacts>(
    `select p.polrelid::int as polrelid, p.polcmd::text as cmd, p.polpermissive as permissive,
            p.polroles = '{0}'::oid[] as all_roles,
            pg_get_expr(p.polqual, p.polrelid) as qual,
            pg_get_expr(p.polwithcheck, p.polrelid) as check
       from pg_policy p where p.polrelid = any($1::oid[])`,
    [oids],
  )

  const problems: string[] = []
  const listed = new Set(names.values())
  for (const name of Object.keys(exempt)) {
    if (!listed.has(name)) {
      problems.push(`${name}: muafiyet listesinde ama tablo yok / exempt table does not exist`)
    }
  }
  const isIsolating = (p: PolicyFacts): boolean =>
    p.cmd === '*' &&
    p.permissive &&
    p.all_roles &&
    p.qual !== null &&
    p.check !== null &&
    collapse(p.qual) === expected &&
    collapse(p.check) === expected
  for (const t of tables.rows) {
    const name = names.get(t.oid) ?? String(t.oid)
    if (name in exempt) {
      if (t.project_id_not_null !== null) {
        problems.push(`${name}: muaf ama project_id taşıyor / exempt table has project_id`)
      }
      continue
    }
    if (t.account_id_not_null !== true) {
      problems.push(`${name}: account_id NOT NULL sütunu yok / no account_id NOT NULL`)
    }
    if (t.project_id_not_null !== true) {
      problems.push(`${name}: project_id NOT NULL sütunu yok / no project_id NOT NULL`)
    }
    if (!t.rls) problems.push(`${name}: satır düzeyi güvenlik kapalı / RLS not enabled`)
    if (!t.force_rls) problems.push(`${name}: FORCE ROW LEVEL SECURITY yok / RLS not forced`)
    const own = policies.rows.filter((p) => p.polrelid === t.oid)
    if (!own.some(isIsolating)) {
      problems.push(
        `${name}: USING ve WITH CHECK taşıyan, bütün rollere uygulanan yalıtım kuralı yok / no ` +
          'isolation policy (exactly the project and account predicate, for all roles)',
      )
    } else if (own.length > 1) {
      problems.push(`${name}: yalıtım kuralının yanında başka kural var / extra policies`)
    }
  }
  return problems
}

/**
 * An exempt table must either have row level security enabled and forced, or grant the given
 * role nothing at all (no table privilege, no column privilege). Returns one problem per table
 * that does neither.
 */
export async function exemptExposureProblems(
  client: pg.ClientBase,
  role: string,
  exempt: Readonly<Record<string, string>> = EXEMPT_TABLES,
): Promise<readonly string[]> {
  const result = await client.query<{ relname: string; protected: boolean; granted: boolean }>(
    `select c.relname,
            c.relrowsecurity and c.relforcerowsecurity as protected,
            has_table_privilege($2, c.oid,
              'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
              or has_any_column_privilege($2, c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
              as granted
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = any($1::text[])
      order by c.relname`,
    [Object.keys(exempt), role],
  )
  return result.rows
    .filter((row) => !row.protected && row.granted)
    .map(
      (row) =>
        `${row.relname}: muaf, satır kuralı yok ama uygulama rolüne yetki veriyor / ` +
        'exempt table without RLS grants the application role something',
    )
}
