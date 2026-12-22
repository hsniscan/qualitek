// Projects with people on a real scratch database (decision 0013). Whatever has a route is done
// through it; the owner of the database only adds people who would come by an invitation, and reads.
// Every value is made up (rule 9), role ids included.
import { randomBytes, randomUUID } from 'node:crypto'
import { withClient, type ScratchDatabase } from '@qualitek/db/testing'
import type { JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import type { PackagesDeps } from '../app.ts'
import { createInstallCache } from '../packages/install-cache.ts'
import type { PartyKind } from '../people/views.ts'
import { uniqueEmail } from './db-harness.ts'
import { installed, joinProject, ownedProject, type OwnedProject } from './installs.ts'
import { fakeEntry, testPackagesDeps } from './packages.ts'
import { asOwner, registerUser, type TestUser } from './projects.ts'
import { pageOf, type Page } from './web-page.ts'

const role = (over: JsonObject): JsonObject => ({
  label: { tr: 'Örnek rol', en: 'Sample role' },
  definition: 'none',
  manage_users: false,
  ai_spend: false,
  party_kind: 'any',
  party_scope: 'all',
  ...over,
})

/** `sample_lead` makes a manager; `sample_admin` is the role an installation gives. */
const ROLES: JsonObject = {
  sample_admin: role({ definition: 'edit', manage_users: true, ai_spend: true }),
  sample_lead: role({ manage_users: true }),
  sample_viewer: role({ definition: 'view' }),
  sample_worker: role({ party_kind: 'subcontractor', party_scope: 'own' }),
}

/** The small catalog, whose packages bring the roles above. */
export const peoplePackages = (): PackagesDeps =>
  testPackagesDeps({
    installs: createInstallCache({
      compute: (ids) => ({ kind: 'ready', entry: fakeEntry(ids, 1000, ROLES) }),
    }),
  })

export interface Person {
  readonly user: TestUser
  /** The page as this person sees it. */
  readonly page: Page
}

export interface Place extends OwnedProject {
  readonly page: Page
}

export const personOf = (app: Hono, user: TestUser): Person => ({
  user,
  page: pageOf(app, user.cookie),
})

/** A new owner, their account and a project with the roles above installed. */
export async function peopledProject(app: Hono): Promise<Place> {
  const own = await ownedProject(app)
  await installed(app, own, ['base'])
  return { ...own, page: pageOf(app, own.user.cookie) }
}

/** The data of an answer; throws on a refusal. */
export async function dataOf<T>(
  answer: Promise<{ ok: true; data: T } | { ok: false; error: { code: string } }>,
): Promise<T> {
  const result = await answer
  if (!result.ok) throw new Error(`refused: ${result.error.code}`)
  return result.data
}

/** A new party of the project, through its route; gives its id. */
export async function newParty(
  place: Place,
  kind: PartyKind = 'subcontractor',
  name = `Örnek Taraf ${randomBytes(4).toString('hex')}`,
): Promise<string> {
  const id = randomUUID()
  await dataOf(place.page.addParty(place.projectId, { id, name, kind }))
  return id
}

export interface Membership {
  readonly roleKeys?: readonly string[]
  readonly partyId?: string | null
}

/** A new person with an active membership, as accepting an invitation would leave it. */
export async function newMember(
  app: Hono,
  db: ScratchDatabase,
  place: OwnedProject,
  options: Membership = {},
): Promise<Person> {
  const user = await registerUser(app)
  await joinProject(db, place, user, options)
  return personOf(app, user)
}

/** The membership's id, as the people page shows it to `page`. */
export async function memberIdOf(place: Place, user: TestUser): Promise<string> {
  const { members } = await dataOf(place.page.projectPeople(place.projectId))
  const found = members.find((m) => m.userId === user.id)
  if (found === undefined) throw new Error('not in the project')
  return found.id
}

export interface Invited {
  readonly email?: string
  readonly roleKeys?: readonly string[]
  readonly by?: TestUser
}

/** An open invitation, written by the database's owner until its functions are here; its id. */
export async function invited(
  db: ScratchDatabase,
  place: OwnedProject,
  partyId: string,
  { email = uniqueEmail('davetli'), roleKeys = ['sample_viewer'], by = place.user }: Invited = {},
): Promise<string> {
  const id = randomUUID()
  await asOwner(db, [
    [
      `insert into invitation (id, account_id, project_id, email, role_keys, party_id, token_hash,
                               expires_at, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, now() + interval '7 days', $8)`,
      [id, place.accountId, place.projectId, email, roleKeys, partyId, randomBytes(32), by.id],
    ],
  ])
  return id
}

export const emailOf = async (db: ScratchDatabase, user: TestUser): Promise<string> => {
  const [row] = await query<{ email: string }>(db, 'select email from app_user where id = $1', [
    user.id,
  ])
  return row?.email ?? ''
}

export const query = <T extends object>(
  db: ScratchDatabase,
  text: string,
  values: readonly unknown[] = [],
): Promise<readonly T[]> =>
  withClient(db.owner, async (owner) => (await owner.query<T>(text, [...values])).rows)

/**
 * What the people functions write in one account, to compare before and after: a refusal changes
 * none of it, and nothing is ever deleted.
 */
export async function peopleRows(
  db: ScratchDatabase,
  accountId: string,
): Promise<Readonly<Record<string, readonly object[]>>> {
  const tables = [
    'account_member',
    'account_member_event',
    'party',
    'project_member',
    'invitation',
    'operation',
  ]
  const rows = await Promise.all(
    tables.map((table) =>
      query(
        db,
        `select to_jsonb(t) as row from ${table} t where account_id = $1 order by to_jsonb(t)::text`,
        [accountId],
      ),
    ),
  )
  return Object.fromEntries(tables.map((table, i) => [table, rows[i] ?? []]))
}

/**
 * The people page also lists invitations, and app_project_invitations comes with 3d-2c. Until then
 * this stands in for it, on the test file's own scratch database only; a database that has the
 * real one keeps it. To be removed with 3d-2c.
 */
export const standInForInvitations = (db: ScratchDatabase): Promise<void> =>
  withClient(db.owner, async (owner) => {
    const { rows } = await owner.query<{ there: boolean }>(
      `select to_regprocedure('app_project_invitations(bytea, uuid)') is not null as there`,
    )
    if (rows[0]?.there === true) return
    await owner.query(`
      create function app_project_invitations(p_token_hash bytea, p_project_id uuid)
      returns table (invitation_id uuid, email text, role_keys text[], party_id uuid, state text,
                     created_at timestamptz, expires_at timestamptz, can_change boolean)
      language sql stable security definer set search_path = '' as $fn$
        select i.id, i.email, i.role_keys, i.party_id,
               case when i.accepted_at is not null then 'accepted'
                    when i.revoked_at is not null then 'revoked'
                    when i.expires_at <= pg_catalog.now() then 'expired' else 'open' end,
               i.created_at, i.expires_at, i.accepted_at is null and i.revoked_at is null
          from public.invitation i
         where i.project_id = p_project_id
           and public.app_project_people_level(p_token_hash, p_project_id) is not null
      $fn$;
      grant execute on function app_project_invitations(bytea, uuid) to qualitek_app_access`)
  })
