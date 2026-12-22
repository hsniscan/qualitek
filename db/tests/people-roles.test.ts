// Roles as the people functions see them (decision 0013 §3): which are restricted, the list a caller
// gets with what they may give, and the check of roles and party together. The helpers are private:
// the tests run them as the owner. Persons are in people-rights.test.ts.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newUserWithSession, setAccountStatus, setProjectStatus } from './helpers/accounts.ts'
import { newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import {
  ROLES,
  installedFirm,
  memberOf,
  newParty,
  plainRole,
  projectRoles,
} from './helpers/people.ts'
import type { PartyKind, RoleFields } from './helpers/people.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})

afterAll(() => teardown([app, owner], db))

async function isRestricted(role: unknown): Promise<boolean | null> {
  const r = await owner.query<{ v: boolean | null }>(
    'select app_role_is_restricted($1::jsonb) as v',
    [JSON.stringify(role)],
  )
  return r.rows[0]?.v ?? null
}

interface Check {
  readonly outcome: string
  readonly role_keys: readonly string[] | null
}

async function roleCheck(
  at: Firm,
  roles: readonly (string | null)[] | null,
  partyId: string | null,
  level: string | null = 'owner',
  required: boolean | null = true,
): Promise<Check> {
  const r = await owner.query<Check>('select * from app_role_check($1, $2, $3, $4, $5)', [
    at.projectId,
    roles,
    partyId,
    level,
    required,
  ])
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined) throw new Error('role check: not one row')
  return row
}

const refusal = (outcome: string): Check => ({ outcome, role_keys: null })
const accepted = (...role_keys: readonly string[]): Check => ({ outcome: 'ok', role_keys })

const KINDS: readonly PartyKind[] = ['main_contractor', 'subcontractor', 'client', 'third_party']

type Parties = Readonly<Record<PartyKind, string>>

const oneOfEach = async (at: Firm): Promise<Parties> => ({
  main_contractor: await newParty(app, at, 'main_contractor'),
  subcontractor: await newParty(app, at, 'subcontractor'),
  client: await newParty(app, at, 'client'),
  third_party: await newParty(app, at, 'third_party'),
})

/** The kind of a party that fits a role. */
const fitting = (kind: string): PartyKind => KINDS.find((k) => k === kind) ?? 'client'

/** The roles of the packages of this repository, read from their files; no name is written here. */
function packageRoles(): Readonly<Record<string, RoleFields>> {
  const dir = join(import.meta.dirname, '../../packages')
  const folders = readdirSync(dir, { withFileTypes: true }).filter(
    (entry) => entry.isDirectory() && !entry.name.startsWith('_'),
  )
  return Object.fromEntries(
    folders.flatMap(({ name }) => {
      const text = readFileSync(join(dir, name, 'package.json'), 'utf8')
      return Object.entries(
        (JSON.parse(text) as { roles?: Record<string, RoleFields> }).roles ?? {},
      )
    }),
  )
}

describe('a restricted role (app_role_is_restricted)', () => {
  it.each<[string, unknown, boolean]>([
    ['no power', plainRole(), false],
    ['definition "view"', plainRole({ definition: 'view' }), false],
    ['definition "edit"', plainRole({ definition: 'edit' }), true],
    ['definition "admin", a value of the future', plainRole({ definition: 'admin' }), true],
    ['definition "None"', plainRole({ definition: 'None' }), true],
    ['definition null', plainRole({ definition: null }), true],
    ['definition false', plainRole({ definition: false }), true],
    ['no definition', plainRole({ definition: undefined }), true],
    ['ai_spend true', plainRole({ ai_spend: true }), true],
    ['ai_spend "false"', plainRole({ ai_spend: 'false' }), true],
    ['ai_spend 0', plainRole({ ai_spend: 0 }), true],
    ['ai_spend null', plainRole({ ai_spend: null }), true],
    ['no ai_spend', plainRole({ ai_spend: undefined }), true],
    ['manage_users true', plainRole({ manage_users: true }), true],
    ['manage_users "true"', plainRole({ manage_users: 'true' }), true],
    ['manage_users 1', plainRole({ manage_users: 1 }), true],
    ['manage_users null', plainRole({ manage_users: null }), true],
    [
      'no manage_users, the one absence that means no',
      plainRole({ manage_users: undefined }),
      false,
    ],
    ['nothing at all', {}, true],
    ['null', null, true],
    ['text', 'viewer', true],
    ['a list', ['none', false], true],
  ])('%s', async (_label, role, expected) => {
    expect(await isRestricted(role)).toBe(expected)
  })
})

describe('the eleven roles of the packages in this repository', () => {
  it('what an owner and a manager see and may give, and to which parties', async () => {
    const roles = packageRoles()
    const names = Object.keys(roles)
    expect(names).toHaveLength(11)
    const at = await installedFirm(app, { ...roles, lead: ROLES.lead })
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    const parties = await oneOfEach(at)

    // Written again from the files, in other words than the SQL.
    const powerful = names.filter((n) => {
      const r = roles[n] ?? {}
      return r['definition'] === 'edit' || r['ai_spend'] === true || r['manage_users'] === true
    })
    const narrow = names.filter((n) => roles[n]?.['party_scope'] === 'own')
    expect(powerful).toHaveLength(1)
    expect(narrow).toHaveLength(2)

    for (const [user, level] of [
      [at.boss, 'owner'],
      [manager, 'manager'],
    ] as const) {
      const all = await projectRoles(app, user.token, at.projectId)
      const listed = all.filter((r) => names.includes(r.role_key))
      expect(listed.map((r) => r.role_key)).toEqual(names.toSorted())
      for (const role of listed) {
        const { role_key: key, party_kind: kind } = role
        expect(role, key).toEqual({
          role_key: key,
          label: roles[key]?.['label'],
          party_kind: roles[key]?.['party_kind'],
          needs_party: narrow.includes(key),
          sees_all: !narrow.includes(key),
          restricted: powerful.includes(key),
          assignable: level === 'owner' || !powerful.includes(key),
        })
        const check = await roleCheck(at, [key], parties[fitting(kind)], level)
        expect(check.outcome === 'ok', key).toBe(role.assignable)
        // Every other kind of party is refused, unless the role is for any.
        for (const other of KINDS.filter((k) => k !== fitting(kind))) {
          const { outcome } = await roleCheck(at, [key], parties[other])
          expect(outcome, `${key}, ${other}`).toBe(kind === 'any' ? 'ok' : 'party_mismatch')
        }
        const alone = await roleCheck(at, [key], null, 'owner', false)
        expect(alone.outcome, key).toBe(narrow.includes(key) ? 'party_required' : 'ok')
      }
    }
  })
})

describe('app_project_roles', () => {
  it('made-up roles: assignable says what app_role_check says, in byte order', async () => {
    const at = await installedFirm(app, {
      ...ROLES,
      as_text: plainRole({ manage_users: 'true' }),
      as_null: plainRole({ manage_users: null }),
      left_out: plainRole({ manage_users: undefined }),
      no_ai: plainRole({ ai_spend: undefined }),
      no_definition: plainRole({ definition: undefined }),
      no_kind: plainRole({ party_kind: undefined }),
      assigned: plainRole({ party_scope: 'assigned' }),
      no_scope: plainRole({ party_scope: undefined }),
      Upper: plainRole(),
    })
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    const parties = await oneOfEach(at)
    for (const [user, level] of [
      [at.boss, 'owner'],
      [manager, 'manager'],
    ] as const) {
      const roles = await projectRoles(app, user.token, at.projectId)
      expect(roles).toHaveLength(16)
      expect(roles[0]?.role_key).toBe('Upper')
      for (const role of roles) {
        const party = parties[fitting(role.party_kind)]
        const check = await roleCheck(at, [role.role_key], party, level)
        expect(check.outcome, role.role_key).toBe(role.assignable ? 'ok' : 'role_not_allowed')
      }
      const which = (field: 'restricted' | 'needs_party' | 'assignable'): readonly string[] =>
        roles.filter((r) => r[field]).map((r) => r.role_key)
      const powerful = ['as_null', 'as_text', 'boss', 'editor', 'lead', 'no_ai', 'no_definition']
      expect(which('restricted')).toEqual(powerful)
      expect(which('needs_party')).toEqual(['assigned', 'no_scope', 'sub_qc'])
      expect(roles.every((r) => r.sees_all !== r.needs_party)).toBe(true)
      expect(which('assignable')).toHaveLength(level === 'owner' ? 16 : 9)
      expect(roles.find((r) => r.role_key === 'no_kind')?.party_kind).toBe('any')
    }
  })

  it('no row without a level, without a definition or in an account that is not active', async () => {
    const at = await installedFirm(app)
    const member = await memberOf(app, owner, at, { roles: ['viewer'] })
    const former = await memberOf(app, owner, at, { roles: ['lead'], active: false })
    const stranger = await newUserWithSession(app)
    for (const user of [member, former, stranger]) {
      expect(await projectRoles(app, user.token, at.projectId)).toEqual([])
    }
    const empty = await newFirm(app)
    expect(await projectRoles(app, empty.boss.token, empty.projectId)).toEqual([])
    expect(await projectRoles(app, at.boss.token, empty.projectId)).toEqual([])
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await projectRoles(app, at.boss.token, at.projectId)).toHaveLength(7)
    await setAccountStatus(owner, at.accountId, 'suspended')
    expect(await projectRoles(app, at.boss.token, at.projectId)).toEqual([])
  })
})

describe('app_role_check, rule by rule', () => {
  let at: Firm
  let elsewhere: string
  let client: string

  beforeAll(async () => {
    at = await installedFirm(app, {
      ...ROLES,
      assigned: plainRole({ party_scope: 'assigned' }),
      no_scope: plainRole({ party_scope: undefined }),
      no_kind: plainRole({ party_kind: undefined }),
      null_kind: plainRole({ party_kind: null }),
      qaa: plainRole(),
      qa_lead: plainRole(),
      ...Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`r${String(i)}`, plainRole()])),
    })
    client = await newParty(app, at, 'client')
    elsewhere = await newParty(app, await installedFirm(app), 'client')
  })

  it('role_unknown: none, more than ten, repeated, null or not in the current definition', async () => {
    const many = Array.from({ length: 11 }, (_, i) => `r${String(i)}`)
    expect(await roleCheck(at, many.slice(0, 10), client)).toEqual(accepted(...many.slice(0, 10)))
    for (const roles of [
      null,
      [],
      many,
      ['viewer', 'viewer'],
      ['viewer', null],
      [null],
      ['no_such_role'],
      ['viewer', 'no_such_role'],
      ['Viewer'],
      [''],
    ]) {
      expect(await roleCheck(at, roles, client), JSON.stringify(roles)).toEqual(
        refusal('role_unknown'),
      )
    }
    // Before every other rule: a restricted role and a foreign party do not change the answer.
    expect(await roleCheck(at, ['boss', 'no_such_role'], elsewhere, 'manager')).toEqual(
      refusal('role_unknown'),
    )
  })

  it('the roles come back in byte order, whatever order they were given in', async () => {
    const expected = accepted('qa_lead', 'qaa', 'viewer')
    expect(await roleCheck(at, ['viewer', 'qaa', 'qa_lead'], client)).toEqual(expected)
    expect(await roleCheck(at, ['qaa', 'qa_lead', 'viewer'], client)).toEqual(expected)
  })

  it('role_not_allowed: a manager and a restricted role; no level at all and any role', async () => {
    for (const roles of [['boss'], ['lead'], ['editor'], ['viewer', 'editor']]) {
      expect(await roleCheck(at, roles, client, 'owner'), roles.join()).toEqual(
        accepted(...roles.toSorted()),
      )
      expect(await roleCheck(at, roles, client, 'manager'), roles.join()).toEqual(
        refusal('role_not_allowed'),
      )
    }
    expect(await roleCheck(at, ['viewer'], client, 'manager')).toEqual(accepted('viewer'))
    for (const level of [null, '', 'Owner', 'member']) {
      expect(await roleCheck(at, ['viewer'], client, level), String(level)).toEqual(
        refusal('role_not_allowed'),
      )
    }
    // Before the rules about the party.
    expect(await roleCheck(at, ['editor'], elsewhere, 'manager')).toEqual(
      refusal('role_not_allowed'),
    )
  })

  it('party_required: always when it is required, else for a role that does not see all', async () => {
    expect(await roleCheck(at, ['viewer'], null)).toEqual(refusal('party_required'))
    expect(await roleCheck(at, ['viewer'], null, 'owner', null)).toEqual(refusal('party_required'))
    expect(await roleCheck(at, ['viewer'], null, 'owner', false)).toEqual(accepted('viewer'))
    for (const role of ['sub_qc', 'assigned', 'no_scope']) {
      for (const roles of [[role], ['viewer', role]]) {
        expect(await roleCheck(at, roles, null, 'owner', false), roles.join()).toEqual(
          refusal('party_required'),
        )
      }
    }
    expect(await roleCheck(at, ['assigned'], client)).toEqual(accepted('assigned'))
  })

  it("party_unknown: another project's party, or an id that is no party", async () => {
    expect(await roleCheck(at, ['viewer'], elsewhere)).toEqual(refusal('party_unknown'))
    expect(await roleCheck(at, ['viewer'], at.projectId)).toEqual(refusal('party_unknown'))
    // Before the kinds are compared.
    expect(await roleCheck(at, ['main_qc'], elsewhere)).toEqual(refusal('party_unknown'))
  })

  it('party_mismatch: one role meant for another kind is enough', async () => {
    expect(await roleCheck(at, ['client_qc'], client)).toEqual(accepted('client_qc'))
    expect(await roleCheck(at, ['client_qc', 'viewer', 'no_kind'], client)).toEqual(
      accepted('client_qc', 'no_kind', 'viewer'),
    )
    for (const roles of [['main_qc'], ['client_qc', 'main_qc'], ['viewer', 'sub_qc']]) {
      expect(await roleCheck(at, roles, client), roles.join()).toEqual(refusal('party_mismatch'))
    }
    // Only a missing field means "any".
    expect(await roleCheck(at, ['null_kind'], client)).toEqual(refusal('party_mismatch'))
  })

  it('without a party nobody gets roles meant for two sides either', async () => {
    expect(await roleCheck(at, ['main_qc'], null, 'owner', false)).toEqual(accepted('main_qc'))
    expect(await roleCheck(at, ['main_qc', 'viewer'], null, 'owner', false)).toEqual(
      accepted('main_qc', 'viewer'),
    )
    expect(await roleCheck(at, ['main_qc', 'client_qc'], null, 'owner', false)).toEqual(
      refusal('party_mismatch'),
    )
  })
})
