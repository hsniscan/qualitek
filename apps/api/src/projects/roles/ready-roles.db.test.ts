// The roles of the repository's own packages (decision 0014, "Deneme senaryosu"): the six steps the
// project owner tries, as the page sends them; what happens to each of the eleven roles; everything
// the page shows has a name; and how long it takes.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ProjectRoles, RoleChange, RoleDetails } from '../../../../web/src/api/roles-client.ts'
import { grantsChange } from '../../../../web/src/roles/draft.ts'
import { rightsOf, withAction, type RecordType } from '../../../../web/src/roles/grants.ts'
import { loadCatalog } from '../../packages/catalog.ts'
import { createRateLimiter } from '../../packages/rate-limit.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { installed, ownedProject, projectRows } from '../../test-support/installs.ts'
import {
  dataOf,
  memberIdOf,
  newMember,
  newParty,
  personOf,
  type Place,
} from '../../test-support/people-db.ts'
import { asOwner } from '../../test-support/projects.ts'
import {
  agreed,
  asking,
  changed,
  effectOf,
  refusalOf,
  rolesOf,
  takenBack,
} from '../../test-support/role-projects.ts'

vi.setConfig({ testTimeout: 240_000 })

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono

beforeAll(async () => {
  h = await createDbHarness()
  const limiter = createRateLimiter({ now: () => performance.now(), limit: 10_000 })
  app = harness().app({
    packages: packagesDeps(loadCatalog()),
    projects: { roleLimiter: limiter },
  }).app
})
afterAll(async () => {
  await h?.close()
})

async function realPlace(): Promise<Place> {
  const own = await ownedProject(app)
  await installed(app, own, ['core', 'welding', 'piping'])
  return { ...own, page: personOf(app, own.user).page }
}

const rolesNow = ({ page, projectId }: Place): Promise<ProjectRoles> =>
  dataOf(page.projectRoles(projectId))
const roleOf = ({ roles }: ProjectRoles, id: string): RoleDetails => {
  const role = roles.find((r) => r.id === id)
  if (role === undefined) throw new Error(`no role ${id}`)
  return role
}

describe('the six steps of the project owner', () => {
  it('go as they are written down', async () => {
    const place = await realPlace()
    const { page, projectId } = place

    // 1. The page says what the first change ends.
    const first = await rolesNow(place)
    expect(first).toMatchObject({ endsInstallUndo: true, lastChange: null, canManage: true })
    expect(first.roles).toHaveLength(11)

    // 2. The inspector under another name and without files, in one save.
    const source = roleOf(first, 'qc_inspector')
    const label = { tr: 'Gece vardiyası inspektörü', en: 'Night shift inspector' }
    const records = Object.fromEntries(
      Object.entries(source.grants.records).map(([type, actions]) => [
        type,
        actions.filter((action) => action !== 'export'),
      ]),
    )
    // What starts hidden and the inspector sees is opened, as his boxes show it.
    const night: RoleChange = {
      ...{ kind: 'create', label, party_kind: source.partyKind },
      grants: { ...source.grants, records },
      editable_fields: source.editableFields,
      open_fields: first.startsHidden,
    }
    const input = await asking(page, projectId, night)
    const { effect, problem } = effectOf(await dataOf(page.changeRole(projectId, input)))
    expect(problem).toBeNull()
    expect(effect).toMatchObject({ change: 'added', scope: { before: null, after: 'all' } })
    const gained = effect.gained.filter(({ kind }) => kind === 'record')
    expect(gained.length).toBeGreaterThan(25)
    expect(gained.some((right) => right.kind === 'record' && right.action === 'export')).toBe(false)
    const made = await changed(page, projectId, night)
    const after = await rolesNow(place)
    expect(roleOf(after, made.role)).toMatchObject({
      label,
      package: null,
      partyKind: source.partyKind,
    })
    expect(after.lastChange).toMatchObject({
      ...{ id: made.id, action: 'create', role: made.role, label, canRevert: true },
      by: { isMe: true },
    })

    // 3. Taken back: the new role is gone.
    await takenBack(page, projectId, made.id)
    const back = await rolesNow(place)
    expect(back.roles.map(({ id }) => id)).toEqual(first.roles.map(({ id }) => id))
    expect(back.lastChange).toMatchObject({ action: 'revert', label, canRevert: false })

    // 4. Made again and given to somebody: removing it asks where he goes.
    const again = await changed(page, projectId, night)
    const party = await newParty(place, 'main_contractor')
    const person = await newMember(app, harness().db, place, {
      roleKeys: ['read_only'],
      partyId: party,
    })
    const memberId = await memberIdOf(place, person.user)
    const choice = { roleKeys: [again.role], partyId: party, expectActive: true }
    await dataOf(page.updateMember(projectId, { memberId, ...choice }))
    const remove: RoleChange = { kind: 'remove', role: again.role }
    const asked = await dataOf(page.changeRole(projectId, await asking(page, projectId, remove)))
    expect(effectOf(asked).problem).toEqual({
      code: 'role_in_use',
      people: [{ id: memberId, name: 'Deneme Kişi' }],
    })
    await changed(page, projectId, { ...remove, move_to: 'qc_inspector' })
    expect(await rolesOf(harness().db, place, person)).toEqual(['qc_inspector'])

    // 5. The quality engineer stays, and the page can say where he is needed.
    const duty = await refusalOf(agreed(page, projectId, { kind: 'remove', role: 'qc_engineer' }))
    expect(duty.code).toBe('role_has_duty')
    const places = duty.roleRefusal?.places ?? []
    expect(places).toHaveLength(17)
    for (const { labels, at } of places) {
      expect(labels.length, at).toBeGreaterThan(0)
      for (const one of labels) expect(Object.keys(one).toSorted(), at).toEqual(['en', 'tr'])
    }

    // 6. A project manager sees that role locked, and so it is.
    await dataOf(
      page.updateMember(projectId, { memberId, ...choice, roleKeys: ['project_manager'] }),
    )
    const theirs = await dataOf(person.page.projectRoles(projectId))
    expect(roleOf(theirs, 'project_manager')).toMatchObject({
      ...{ refusal: 'restricted_role', restricted: true, onlyAdmin: true, assignable: false },
    })
    expect(roleOf(theirs, 'qc_inspector').refusal).toBeNull()
    const own: RoleChange = { kind: 'rename', role: 'project_manager', label }
    expect(await refusalOf(agreed(person.page, projectId, own))).toMatchObject({
      code: 'role_escalation',
      roleRefusal: { reason: 'restricted_role', role: 'project_manager' },
    })
    expect(theirs.lastChange).toMatchObject({ by: { isMe: false, name: 'Deneme Kişi' } })
  })
})

// Decision 0034 §5: the values of the time before the program are uploaded by three roles; their fields
// have no box on the page, which sends the lists back as it got them.
describe('who uploads the results', () => {
  const UPLOADERS = ['welding_engineer', 'project_manager', 'qc_engineer']
  const listsOf = (roles: ProjectRoles, id: string): readonly string[] =>
    (roleOf(roles, id).editableFields['weld'] ?? []).toSorted()
  const without = (
    roles: ProjectRoles,
    id: string,
    type: string,
    action: 'export' | 'update',
  ): RoleChange => {
    const table = roles.types.find((one) => one.id === type) as RecordType
    return grantsChange(id, withAction(rightsOf(roleOf(roles, id)), table, action, false), roles)
  }

  it('stays who it was when another box of each of them is saved', async () => {
    const place = await realPlace()
    const { page, projectId } = place
    const first = await rolesNow(place)
    for (const id of UPLOADERS) {
      expect(listsOf(first, id).filter((path) => path.startsWith('ndt.'))).toEqual(
        expect.arrayContaining(['ndt.report', 'ndt.request', 'ndt.result']),
      )
      const change = without(await rolesNow(place), id, 'weather_day', 'export')
      const input = await asking(page, projectId, change)
      const { effect } = effectOf(await dataOf(page.changeRole(projectId, input)))
      expect(effect.lost.filter(({ kind }) => kind === 'list')).toEqual([])
      await changed(page, projectId, change)
    }
    const after = await rolesNow(place)
    for (const id of UPLOADERS) expect(listsOf(after, id), id).toEqual(listsOf(first, id))
  })

  it('is no longer the role that stops changing welds', async () => {
    const place = await realPlace()
    const { page, projectId } = place
    await changed(
      page,
      projectId,
      without(await rolesNow(place), 'welding_engineer', 'weld', 'update'),
    )
    expect(listsOf(await rolesNow(place), 'welding_engineer')).toEqual([])
  })
})

describe('the eleven roles', () => {
  it('nine cannot be removed, as the page says before anybody asks', async () => {
    const place = await realPlace()
    const { page, projectId } = place
    const { roles } = await rolesNow(place)
    const outcome = async ({ id }: RoleDetails): Promise<string> => {
      const input = await asking(page, projectId, { kind: 'remove', role: id })
      const answer = await page.changeRole(projectId, input)
      return answer.ok ? 'can be removed' : answer.error.code
    }
    const found: Record<string, string> = {}
    for (const role of roles) {
      const told = role.held.length > 0 || role.onlyAdmin
      found[role.id] = await outcome(role)
      expect(found[role.id] === 'can be removed', role.id).toBe(!told)
    }
    const free = Object.keys(found).filter((id) => found[id] === 'can be removed')
    expect(free.toSorted()).toEqual(['read_only', 'subcon_quality'])
    expect(found['project_manager']).toBe('no_admin_role')
  })
})

describe('what the page draws with', () => {
  it('has a name for every part, in both languages, and says of every field what it is', async () => {
    const place = await realPlace()
    const all = await rolesNow(place)
    expect(all.languages).toEqual(['tr', 'en'])
    const named = [...all.modules, ...all.types, ...all.roles]
    for (const { id, label } of named) {
      expect(Object.keys(label ?? {}).toSorted(), id).toEqual(['en', 'tr'])
    }
    expect(all.types).toHaveLength(27)
    const modules = new Set(all.modules.map(({ id }) => id))
    const types = all.types.map(({ id }) => id)
    for (const { id, module, fields } of all.types) {
      expect(modules.has(module ?? ''), id).toBe(true)
      for (const field of fields.flatMap((f) => [f, ...f.parts])) {
        // A name of its own, or one the page has for what the platform adds.
        expect(field.label !== null || field.builtIn !== null, `${id} ${field.path}`).toBe(true)
        expect(['id', 'version']).not.toContain(field.path)
        if (field.kind === 'link') expect(types, `${id} ${field.path}`).toContain(field.to)
        else expect(field.to, `${id} ${field.path}`).toBeNull()
        if (field.builtIn !== null && field.builtIn !== 'parent') {
          expect(field.writers, `${id} ${field.path}`).toBe('platform')
        }
      }
    }
    const job = all.types.find(({ id }) => id === 'weld')?.fields ?? []
    const of = (path: string): unknown => job.find((f) => f.path === path)
    expect(of('fitup_approved_by')).toMatchObject({
      ...{ builtIn: 'approved_by', writers: 'platform', label: { en: 'Fit-up inspection' } },
    })
    expect(of('inspection_state')).toMatchObject({ builtIn: 'state' })
    expect(of('rt_category')).toMatchObject({ writers: 'listed', alwaysSeen: false })
    expect(of('weld_no')).toMatchObject({ writers: 'role', alwaysSeen: true })
    expect(roleOf(all, 'qc_engineer').editableFields).toMatchObject({
      weld: expect.arrayContaining(['rt_category', 'cancel_flag']) as unknown,
    })
  })
})

describe('how long it takes', () => {
  /** The goal of decision 0009; how long it takes says as much about the machine as about the code. */
  const GOAL_MS = 1000
  /**
   * The times are always written out. They are held to the goal only on a machine that has nothing else
   * to do, by whoever measures: ROLE_SPEED=1. Everywhere else, on the build server too, this only
   * finds what has become slow beyond doubt; that the lock is short is in order.db.test.ts, by order.
   */
  const LIMIT_MS = process.env['ROLE_SPEED'] === '1' ? GOAL_MS : 8 * GOAL_MS
  /** Five runs under the limit; on a busy machine more are tried, and code that is slow fails. */
  async function fiveUnder(what: string, run: () => Promise<unknown>): Promise<void> {
    const times: number[] = []
    while (times.length < 25 && times.filter((t) => t < LIMIT_MS).length < 5) {
      const start = performance.now()
      await run()
      times.push(performance.now() - start)
    }
    const fastest = times.toSorted((a, b) => a - b).slice(0, 5)
    const note = `${what}: ${fastest.map((t) => t.toFixed(0)).join(', ')} ms`
    process.stdout.write(`${note} (${String(times.length)} runs)\n`)
    expect(fastest.at(-1), note).toBeLessThan(LIMIT_MS)
  }

  it('the effect, a change, taking it back and the page', async () => {
    const place = await realPlace()
    const { page, projectId } = place
    await fiveUnder('GET roles', () => rolesNow(place))
    process.stdout.write(`GET roles: ${String(JSON.stringify(await rolesNow(place)).length)} B\n`)
    let n = 0
    const rename = (): RoleChange => {
      n += 1
      return {
        ...{ kind: 'rename', role: 'qc_inspector' },
        label: { tr: `Ad ${String(n)}`, en: `Name ${String(n)}` },
      }
    }
    const input = await asking(page, projectId, rename())
    await fiveUnder('the effect', () => page.changeRole(projectId, input))

    const once = async (change: RoleChange): Promise<() => Promise<unknown>> => {
      const asked = await asking(page, projectId, change)
      const { seen } = effectOf(await dataOf(page.changeRole(projectId, asked)))
      return () => dataOf(page.changeRole(projectId, { ...asked, confirmed: seen }))
    }
    const ready = [await once(rename())]
    await fiveUnder('a change', async () => {
      await ready.pop()?.()
      ready.push(await once(rename()))
    })
    const undo = async (): Promise<void> => {
      const { id } = await changed(page, projectId, rename())
      const asked = { id: randomUUID(), patchId: id, confirmed: null }
      const { seen } = effectOf(await dataOf(page.revertRoleChange(projectId, asked)))
      const start = performance.now()
      await dataOf(page.revertRoleChange(projectId, { ...asked, confirmed: seen }))
      undone.push(performance.now() - start)
    }
    const undone: number[] = []
    for (let i = 0; i < 5; i += 1) await undo()
    process.stdout.write(`taking back: ${undone.map((t) => t.toFixed(0)).join(', ')} ms\n`)
    expect(Math.min(...undone)).toBeLessThan(LIMIT_MS)
  })

  it('five hundred members moved to another role', async () => {
    const place = await realPlace()
    const { page, projectId, accountId, user } = place
    const party = await newParty(place, 'main_contractor')
    await asOwner(harness().db, [
      [
        `with people as (
           insert into app_user (email, display_name, password_hash)
           select 'uye' || n || '@example.test', 'Örnek Üye ' || n, u.password_hash
             from generate_series(1, 500) as n, app_user u where u.id = $4
           returning id)
         insert into project_member (account_id, project_id, user_id, role_keys, active, party_id,
                                     created_by)
         select $1, $2, id, '{read_only}', true, $3, $4 from people`,
        [accountId, projectId, party, user.id],
      ],
    ])
    const move: RoleChange = { kind: 'remove', role: 'read_only', move_to: 'client_qc' }
    const wrong = effectOf(
      await dataOf(page.changeRole(projectId, await asking(page, projectId, move))),
    )
    // Every one of them is in the way, and each is named.
    expect(wrong.problem).toMatchObject({ code: 'party_mismatch' })
    expect(wrong.problem?.people).toHaveLength(500)
    const asked = await asking(page, projectId, { ...move, move_to: 'qc_inspector' })
    const start = performance.now()
    const { seen } = effectOf(await dataOf(page.changeRole(projectId, asked)))
    const shown = performance.now()
    const done = await dataOf(page.changeRole(projectId, { ...asked, confirmed: seen }))
    const end = performance.now()
    process.stdout.write(
      `500 members: the effect ${(shown - start).toFixed(0)} ms, the change ${(end - shown).toFixed(0)} ms\n`,
    )
    expect(done).toMatchObject({ change: { moved: 500, cleared: 0, revoked: 0 } })
    // One run; db/tests/role-change-members.test.ts holds the function itself to its limit.
    expect(end - shown).toBeLessThan(2 * LIMIT_MS)
    const { patches } = await projectRows(harness().db, projectId)
    expect((patches.at(-1)?.impact as { members: unknown[] }).members).toHaveLength(500)
  })
})
