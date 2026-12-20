// Throwaway roles for the role-setup tests. Roles are cluster-wide, so every role made here is
// recorded and dropped in afterAll (dropRoles), whatever the test did with it.
import { randomBytes } from 'node:crypto'
import type pg from 'pg'

export interface RoleTracker {
  /** A new unique role name, recorded for cleanup. The role is not created. */
  readonly name: (prefix?: string) => string
  /** Drops every recorded role that exists, after dropping what it owns in this database. */
  readonly dropAll: (client: pg.Client) => Promise<void>
}

export function roleTracker(): RoleTracker {
  const names: string[] = []
  return {
    name: (prefix = 'qualitek_tmp') => {
      const name = `${prefix}_${randomBytes(5).toString('hex')}`
      names.push(name)
      return name
    },
    dropAll: async (client) => {
      for (const role of names.toReversed()) {
        const exists = await client.query('select 1 from pg_roles where rolname = $1', [role])
        if (exists.rowCount !== 1) continue
        const quoted = client.escapeIdentifier(role)
        // Revokes its privileges, removes it from policies and drops what it owns here.
        await client.query(`drop owned by ${quoted}`)
        await client.query(`drop role ${quoted}`)
      }
    },
  }
}

/** Everything about a role that the runner could change, to prove a refusal changed nothing. */
export interface RoleSnapshot {
  readonly role: Readonly<Record<string, unknown>> | undefined
  readonly memberOf: readonly string[]
  readonly members: readonly string[]
  readonly settings: number
}

export async function snapshotRole(client: pg.ClientBase, name: string): Promise<RoleSnapshot> {
  const role = await client.query<Record<string, unknown>>(
    `select rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication,
            rolbypassrls, rolpassword
       from pg_authid where rolname = $1`,
    [name],
  )
  const memberships = await client.query<{ memberof: string[]; members: string[] }>(
    `select coalesce((select array_agg(m.roleid::regrole::text || '/' || m.admin_option::text
                                       || m.inherit_option::text || m.set_option::text
                                       order by 1)
                        from pg_auth_members m where m.member = r.oid), '{}') as memberof,
            coalesce((select array_agg(m.member::regrole::text order by 1)
                        from pg_auth_members m where m.roleid = r.oid), '{}') as members
       from pg_roles r where r.rolname = $1`,
    [name],
  )
  const settings = await client.query<{ n: number }>(
    `select count(*)::int as n from pg_db_role_setting s
      where s.setrole = (select oid from pg_roles where rolname = $1)`,
    [name],
  )
  return {
    role: role.rows[0],
    memberOf: memberships.rows[0]?.memberof ?? [],
    members: memberships.rows[0]?.members ?? [],
    settings: settings.rows[0]?.n ?? 0,
  }
}
