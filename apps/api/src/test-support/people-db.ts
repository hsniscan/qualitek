// Projects with people on a real scratch database (decision 0013). Whatever has a route is done
// through it; the owner of the database only adds people who would come by an invitation, and reads.
// Every value is made up (rule 9), role ids included.
import { randomBytes, randomUUID } from 'node:crypto'
import { withClient, type ScratchDatabase } from '@qualitek/db/testing'
import type { JsonObject } from '@qualitek/definition'
import type { Hono } from 'hono'
import type pg from 'pg'
import type { PackagesDeps } from '../app.ts'
import { createInstallCache } from '../packages/install-cache.ts'
import type { PartyKind } from '../people/views.ts'
import { uniqueEmail } from './db-harness.ts'
import { installed, joinProject, ownedProject, type OwnedProject } from './installs.ts'
import { fakeEntry, testPackagesDeps } from './packages.ts'
import { asOwner, registerUser, type TestUser } from './projects.ts'
import { SAMPLE_PARTS, SAMPLE_ROLES, sampleDefinition } from './sample-definition.ts'
import { pageOf, type Page } from './web-page.ts'

/** The small catalog, whose packages bring the roles of sample-definition.ts. */
export const peoplePackages = (roles: JsonObject = SAMPLE_ROLES): PackagesDeps =>
  testPackagesDeps({
    installs: createInstallCache({
      compute: (ids) => ({ kind: 'ready', entry: fakeEntry(ids, 1000, roles, SAMPLE_PARTS) }),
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

/** A new owner, their account and a project with those roles installed. */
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

/**
 * Makes these the roles of the project, in a new version, as changing the roles will (İş 4-6): a
 * function of its own writes it then, today only the owner of the database can.
 */
export async function setRoles(
  client: pg.ClientBase,
  { projectId, accountId, user }: OwnedProject,
  roles: JsonObject,
): Promise<void> {
  await client.query(
    `with v as (
       insert into definition_version (account_id, project_id, version_no, schema_version,
                                       document, source, parent_id, created_by)
       select $2, $1, max(version_no) + 1, '1', $3::jsonb, 'screen',
              (select current_definition_id from project where id = $1), $4
         from definition_version where project_id = $1 returning id)
     update project set current_definition_id = v.id from v where project.id = $1`,
    [projectId, accountId, JSON.stringify(sampleDefinition(roles)), user.id],
  )
}

export interface Invited {
  readonly email?: string
  readonly roleKeys?: readonly string[]
  readonly by?: TestUser
}

/**
 * An open invitation as a row of its own; its id. For what the route refuses today but could be left
 * from before: one to somebody who is a member by now, or by somebody without a level any more.
 * Everywhere else `inviteTo` asks the route.
 */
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

export interface Invite {
  readonly email?: string
  readonly roleKeys?: readonly string[]
  /** Who sends it; the place's owner unless given. */
  readonly page?: Page
}

export interface SentInvitation {
  readonly id: string
  readonly email: string
  /** What follows # in the link. */
  readonly key: string
  readonly link: string
  readonly replaced: boolean
}

/** Invites through the route, as the form does; throws on a refusal. */
export async function inviteTo(
  place: Place,
  partyId: string,
  { email = uniqueEmail('davetli'), roleKeys = ['sample_viewer'], page = place.page }: Invite = {},
): Promise<SentInvitation> {
  const id = randomUUID()
  const sent = await dataOf(page.invite(place.projectId, { id, email, roleKeys, partyId }))
  if (sent.link === null) throw new Error('an invitation without a link')
  const key = sent.link.split('#')[1] ?? ''
  return { id, email, key, link: sent.link, replaced: sent.replaced }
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
