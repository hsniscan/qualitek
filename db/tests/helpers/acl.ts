// Catalog checks of who may use the tables at all (M3) and of the default privileges (L1). The
// exposure checks (exposure.ts) ask what the application role can use; these ask the ACLs
// themselves, so a grant to PUBLIC or to any third role is caught even when the application role
// never uses it.
import type pg from 'pg'
import { APP_ACCESS_ROLE } from '../../src/app-role.ts'

const NON_SYSTEM_SCHEMA = `n.nspname not in ('pg_catalog', 'information_schema')
       and n.nspname not like 'pg\\_%'`

/** A grantee as text: PUBLIC for oid 0, else the role name. */
const GRANTEE = `case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee)::text end`

interface TableAcl {
  readonly name: string
  readonly owner: string
  readonly grantees: string[]
}

/**
 * Every ordinary and partitioned table in a non-system schema (schema_migration included), with
 * its owner and every grantee of its table ACL and of its column ACLs.
 */
async function tableAcls(client: pg.ClientBase): Promise<readonly TableAcl[]> {
  const result = await client.query<TableAcl>(
    `select case when n.nspname = 'public' then c.relname
                 else n.nspname || '.' || c.relname end as name,
            pg_get_userbyid(c.relowner)::text as owner,
            array(select distinct g from (
                    select ${GRANTEE} as g from aclexplode(c.relacl) a
                    union all
                    select ${GRANTEE} from pg_attribute att, aclexplode(att.attacl) a
                     where att.attrelid = c.oid and att.attacl is not null) s
                  order by g) as grantees
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p') and ${NON_SYSTEM_SCHEMA}
      order by name`,
  )
  return result.rows
}

/**
 * One problem per table owned by anyone but `owner` and per grantee other than `owner` and
 * `group` (PUBLIC included) in a table or column ACL.
 */
export async function tableAclProblems(
  client: pg.ClientBase,
  owner: string,
  group: string = APP_ACCESS_ROLE,
): Promise<readonly string[]> {
  const problems: string[] = []
  for (const table of await tableAcls(client)) {
    if (table.owner !== owner) {
      problems.push(
        `${table.name}: sahibi ${table.owner}, göç sahibi değil / owned by ${table.owner}, not ` +
          `by the migration owner ${owner}`,
      )
    }
    for (const grantee of table.grantees) {
      if (grantee === owner || grantee === group) continue
      problems.push(
        `${table.name}: ${grantee} için yetki var / grants to ${grantee}; only the owner and ` +
          `${group} may appear in a table ACL`,
      )
    }
  }
  return problems
}

export interface DefaultAclEntry {
  readonly role: string
  /** null: the entry applies to every schema. */
  readonly schema: string | null
  /** pg_default_acl.defaclobjtype: r tables, S sequences, f functions, T types, n schemas. */
  readonly objtype: string
  /** grantee:privilege, sorted. */
  readonly entries: string[]
}

/** Every pg_default_acl row of the current database. */
export async function defaultAcls(client: pg.ClientBase): Promise<readonly DefaultAclEntry[]> {
  const result = await client.query<DefaultAclEntry>(
    `select pg_get_userbyid(d.defaclrole)::text as role,
            case when d.defaclnamespace = 0 then null
                 else d.defaclnamespace::regnamespace::text end as schema,
            d.defaclobjtype::text as objtype,
            array(select ${GRANTEE} || ':' || a.privilege_type
                    from aclexplode(d.defaclacl) a order by 1) as entries
       from pg_default_acl d
      order by role, schema nulls first, objtype`,
  )
  return result.rows
}

/**
 * The only default privilege entry the migrations leave (0001): functions the owner creates are
 * executable by the owner alone, not by PUBLIC.
 */
export const expectedDefaultAcls = (owner: string): readonly DefaultAclEntry[] => [
  { role: owner, schema: null, objtype: 'f', entries: [`${owner}:EXECUTE`] },
]
