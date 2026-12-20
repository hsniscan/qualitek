// Creates or updates the application's database roles. Roles are cluster-wide objects, so this
// runs before the migrations, not inside one. The password is turned into a SCRAM-SHA-256
// verifier here (scram.ts) and only the verifier is sent; it is never logged.
import type pg from 'pg'
import { ConfigError } from './config.ts'
import type { AppRoleSettings } from './config.ts'
import { scramSha256Verifier } from './scram.ts'

/**
 * NOLOGIN group role that carries every privilege the application has. Migrations grant to this
 * name, so no migration needs to know APP_DB_USER.
 */
export const APP_ACCESS_ROLE = 'qualitek_app_access'

const ROLE_LIMITS = 'NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION'

/**
 * Reset on every run for the login role: an adopted role with a past VALID UNTIL or a
 * CONNECTION LIMIT of 0 could not log in otherwise.
 */
const LOGIN_LIMITS = "CONNECTION LIMIT -1 VALID UNTIL 'infinity'"

/** The part of a pg client the role setup uses. */
export interface RoleClient {
  query<R extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<pg.QueryResult<R>>
  escapeIdentifier(value: string): string
  escapeLiteral(value: string): string
}

export function assertDistinctAppRole(app: AppRoleSettings, ownerUser: string): void {
  if (app.user === ownerUser) {
    throw new ConfigError(
      'APP_DB_USER, POSTGRES_USER ile aynı olamaz: uygulama tablo sahibi olmayan bir rolle bağlanır ' +
        '(CLAUDE.md, kural 3). .env dosyanız eski olabilir; APP_DB_USER ve APP_DB_PASSWORD ' +
        'satırlarını .env.example dosyasındaki gibi güncelleyin. / APP_DB_USER must differ from ' +
        'POSTGRES_USER; refresh these lines of your .env from .env.example.',
    )
  }
  if (app.user === APP_ACCESS_ROLE) {
    throw new ConfigError(`APP_DB_USER, ${APP_ACCESS_ROLE} olamaz / must not be ${APP_ACCESS_ROLE}`)
  }
}

async function roleExists(client: RoleClient, name: string): Promise<boolean> {
  const result = await client.query('select 1 from pg_roles where rolname = $1', [name])
  return result.rowCount === 1
}

/** What the catalog says about one role; read before the runner changes anything. */
interface RoleFacts {
  /** LOGIN (reported for the group only), SUPERUSER and the other administrative attributes. */
  readonly attributes: readonly string[]
  readonly owns: readonly string[]
  /** Roles it is a member of, except `parent`. */
  readonly member_of: readonly string[]
  /**
   * Roles that are members of it, except `allowed_member` and except the runner's own membership
   * without INHERIT and without SET that PostgreSQL adds when a CREATEROLE non-superuser creates
   * a role: that member can manage the membership but never use the role's privileges.
   */
  readonly members: readonly string[]
  /** It holds its membership in `parent` WITH ADMIN OPTION (it could hand the group out). */
  readonly admin_in_parent: boolean
  /** ACL entries naming it (table, column, database, schema, default privileges...). */
  readonly acl_entries: number
  /** Row level security policies naming it (TO role). */
  readonly policy_entries: number
  /** pg_db_role_setting rows for it, in any database or in all of them. */
  readonly settings: number
}

/**
 * Reads a role's facts. pg_shdepend covers every database of the cluster: deptype 'o' is
 * ownership, 'a' (and 'i', initial privileges) an ACL entry, 'r' a policy. pg_class, pg_namespace
 * and pg_database are read as well for ownership in the target database.
 */
async function roleFacts(
  client: RoleClient,
  name: string,
  parent: string | null,
  allowedMember: string | null,
): Promise<RoleFacts | undefined> {
  const result = await client.query<RoleFacts>(
    `with r as (select * from pg_roles where rolname = $1),
          deps as (select d.deptype from pg_shdepend d, r
                    where d.refclassid = 'pg_authid'::regclass and d.refobjid = r.oid)
     select array_remove(array[
              case when r.rolcanlogin and $4 then 'LOGIN' end,
              case when r.rolsuper then 'SUPERUSER' end,
              case when r.rolbypassrls then 'BYPASSRLS' end,
              case when r.rolcreatedb then 'CREATEDB' end,
              case when r.rolcreaterole then 'CREATEROLE' end,
              case when r.rolreplication then 'REPLICATION' end], null) as attributes,
            array_remove(array[
              case when exists (select 1 from pg_class where relowner = r.oid) then 'pg_class' end,
              case when exists (select 1 from pg_namespace where nspowner = r.oid)
                   then 'pg_namespace' end,
              case when exists (select 1 from pg_database where datdba = r.oid)
                   then 'pg_database' end,
              case when exists (select 1 from deps where deptype = 'o') then 'pg_shdepend' end],
              null) as owns,
            coalesce((select array_agg(g.rolname::text order by g.rolname)
                        from pg_auth_members m join pg_roles g on g.oid = m.roleid
                       where m.member = r.oid and g.rolname is distinct from $2), '{}') as member_of,
            coalesce((select array_agg(u.rolname::text order by u.rolname)
                        from pg_auth_members m join pg_roles u on u.oid = m.member
                       where m.roleid = r.oid and u.rolname is distinct from $3
                         and not (u.rolname = current_user and not m.inherit_option
                                  and not m.set_option)), '{}') as members,
            exists (select 1 from pg_auth_members m join pg_roles g on g.oid = m.roleid
                     where m.member = r.oid and g.rolname = $2 and m.admin_option)
              as admin_in_parent,
            (select count(*)::int from deps where deptype in ('a', 'i')) as acl_entries,
            (select count(*)::int from deps where deptype = 'r') as policy_entries,
            (select count(*)::int from pg_db_role_setting s where s.setrole = r.oid) as settings
       from r`,
    [name, parent, allowedMember, allowedMember !== null],
  )
  return result.rows[0]
}

/** The reasons common to both roles, in English (the message adds a Turkish lead). */
function commonReasons(facts: RoleFacts): string[] {
  const reasons: string[] = []
  if (facts.attributes.length > 0) reasons.push(`has ${facts.attributes.join(', ')}`)
  if (facts.owns.length > 0) reasons.push(`owns objects (${facts.owns.join(', ')})`)
  if (facts.member_of.length > 0) reasons.push(`is a member of ${facts.member_of.join(', ')}`)
  if (facts.policy_entries > 0) {
    reasons.push(
      `is named in ${String(facts.policy_entries)} row level security policies, counted in every ` +
        'database of the cluster; policies are never written TO a specific role ' +
        '(db/migrations/README.md): drop the policy or write it without TO',
    )
  }
  if (facts.settings > 0) reasons.push(`has ${String(facts.settings)} role settings`)
  return reasons
}

/** The Turkish half of the policy reason, added to the message lead when it applies. */
function policyHint(facts: RoleFacts): string {
  return facts.policy_entries > 0
    ? ' Satır kuralları hiçbir zaman belirli bir role (TO <rol>) yazılmaz; böyle bir kural ' +
        'sunucudaki her veri tabanında sayılır ve çalıştırıcı her veri tabanında durur. Kuralı ' +
        'kaldırın ya da TO olmadan yazın (db/migrations/README.md).'
    : ''
}

/**
 * Refuses to adopt an existing login role that has powers or ties beyond those the runner gives
 * it: administrative attributes, owned objects, memberships other than the group, members of its
 * own (they would inherit every application privilege), privileges or policies naming it
 * directly (the application's privileges belong to the group, so the login role has none of its
 * own), role-level settings (they would preset app.account_id or app.project_id in a session
 * that never set them) and an ADMIN OPTION on its group membership.
 */
export async function assertAdoptableRole(
  client: RoleClient,
  name: string,
  group: string = APP_ACCESS_ROLE,
): Promise<void> {
  const facts = await roleFacts(client, name, group, null)
  if (facts === undefined) throw new ConfigError(`${name}: rol bulunamadı / role not found`)
  const reasons = commonReasons(facts)
  if (facts.members.length > 0) reasons.push(`has members (${facts.members.join(', ')})`)
  if (facts.acl_entries > 0) {
    reasons.push(`holds ${String(facts.acl_entries)} privileges of its own`)
  }
  if (facts.admin_in_parent) reasons.push(`holds its ${group} membership WITH ADMIN OPTION`)
  if (reasons.length === 0) return
  throw new ConfigError(
    `APP_DB_USER (${name}) zaten var ve uygulama rolü olarak kullanılamaz: ayrıcalıklı ya da ` +
      'başka rollere bağlı bir rol sessizce düzeltilmez. APP_DB_USER için yeni, kullanılmayan bir ' +
      `ad seçin ya da rolü elle düzeltin.${policyHint(facts)} / The existing role ${name} cannot become the ` +
      `application role: it ${reasons.join('; ')}. Choose an unused name for APP_DB_USER or fix ` +
      'the role by hand.',
  )
}

/**
 * Refuses an existing group role that is not exactly what the runner sets up: NOLOGIN, without
 * administrative attributes, a member of nothing, owning nothing, without role settings or
 * policies, and with the configured login role as its only member. The privileges the
 * migrations granted to the group (ACL entries) are expected and not checked here; the catalog
 * tests check them per database. A member other than `login` is never revoked by the runner:
 * when APP_DB_USER was renamed, the operator drops or detaches the old login role.
 */
export async function assertGroupRole(
  client: RoleClient,
  group: string,
  login: string,
): Promise<void> {
  const facts = await roleFacts(client, group, null, login)
  if (facts === undefined) throw new ConfigError(`${group}: rol bulunamadı / role not found`)
  const reasons = commonReasons(facts)
  const others = facts.members
  if (others.length > 0) reasons.push(`has other members (${others.join(', ')})`)
  if (reasons.length === 0) return
  const detach =
    others.length === 0
      ? ''
      : ` APP_DB_USER (${login}) dışında bir rol de grubun üyesi; APP_DB_USER değiştiyse eski rolü ` +
        `kaldırın (drop role) ya da gruptan çıkarın (revoke ${group} from <eski rol>); çalıştırıcı ` +
        'bunu kendisi yapmaz.'
  const detachEn =
    others.length === 0
      ? ''
      : ` If APP_DB_USER was renamed, drop the old login role (drop role ...) or detach it ` +
        `(revoke ${group} from ...); the runner does not do it for you.`
  throw new ConfigError(
    `${group} grubu beklenen durumda değil; yetki grubu sessizce düzeltilmez.${detach}` +
      `${policyHint(facts)} / The ` +
      `group role ${group} is not in the expected state: it ${reasons.join('; ')}.${detachEn}`,
  )
}

/** CREATE or ALTER ROLE for the login role, with the password as a SCRAM verifier. */
export function loginRoleStatement(
  client: Pick<RoleClient, 'escapeIdentifier' | 'escapeLiteral'>,
  verb: 'create' | 'alter',
  name: string,
  verifier: string,
): string {
  if (!verifier.startsWith('SCRAM-SHA-256$')) {
    throw new ConfigError('parola özeti beklenir / a SCRAM verifier is expected')
  }
  return (
    `${verb} role ${client.escapeIdentifier(name)} LOGIN INHERIT ${ROLE_LIMITS} ${LOGIN_LIMITS} ` +
    `PASSWORD ${client.escapeLiteral(verifier)}`
  )
}

/**
 * Refuses a password the runner must not store: empty or whitespace only, or containing a control
 * character (below U+0020, or U+007F), which cannot be typed reliably and may be cut by tools that
 * read .env. The message never contains the password.
 */
export function assertUsablePassword(password: string): void {
  if (password.trim() === '') {
    throw new ConfigError('APP_DB_PASSWORD boş olamaz / APP_DB_PASSWORD must not be empty')
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(password)) {
    throw new ConfigError(
      'APP_DB_PASSWORD denetim karakteri içeremez (U+0000-U+001F, U+007F) / APP_DB_PASSWORD ' +
        'must not contain control characters',
    )
  }
}

/**
 * Ensures the group role and the login role exist with the right limits and password. Every
 * check runs before the first change: an existing login role is adopted only if
 * assertAdoptableRole accepts it, an existing group only if assertGroupRole does. The verifier
 * has a fresh random salt, so the login role's stored password is rewritten on every run (same
 * password). `group` is a parameter only so the tests can use throwaway group roles; the
 * migrations grant to APP_ACCESS_ROLE.
 */
export async function ensureAppRoles(
  client: RoleClient,
  app: AppRoleSettings,
  group: string = APP_ACCESS_ROLE,
): Promise<void> {
  assertUsablePassword(app.password)
  const loginExists = await roleExists(client, app.user)
  if (loginExists) await assertAdoptableRole(client, app.user, group)
  const groupExists = await roleExists(client, group)
  if (groupExists) await assertGroupRole(client, group, app.user)

  const quotedGroup = client.escapeIdentifier(group)
  await client.query(
    `${groupExists ? 'alter' : 'create'} role ${quotedGroup} NOLOGIN ${ROLE_LIMITS}`,
  )

  const verifier = scramSha256Verifier(app.password)
  await client.query(
    loginRoleStatement(client, loginExists ? 'alter' : 'create', app.user, verifier),
  )
  await client.query(`grant ${quotedGroup} to ${client.escapeIdentifier(app.user)}`)
}
