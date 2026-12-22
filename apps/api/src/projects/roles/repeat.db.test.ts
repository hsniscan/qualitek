// A role change that is asked for again, that changes nothing, that starts from an old definition or
// that is one too many (decision 0014 §13), on a real database and through the page's own client.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RoleChange } from '../../../../web/src/api/roles-client.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { projectRows } from '../../test-support/installs.ts'
import { dataOf, newMember, peopledProject, type Place } from '../../test-support/people-db.ts'
import { asOwner } from '../../test-support/projects.ts'
import {
  agreed,
  agreedRevert,
  asking,
  changed,
  codeOf,
  CREATE,
  definitionPackages,
  effectOf,
  grantsChange,
  names,
  refusalOf,
  takenBack,
  writtenRows,
} from '../../test-support/role-projects.ts'
import { CHANGE_LIMIT } from './change-sql.ts'
import { ROLE_REQUEST_LIMIT } from './routes.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono

beforeAll(async () => {
  h = await createDbHarness()
  app = harness().app({ packages: definitionPackages() }).app
})
afterAll(async () => {
  await h?.close()
})

const newPlace = (): Promise<Place> => peopledProject(app)
const rowsOf = (projectId: string): Promise<string> => writtenRows(harness().db, projectId)
const RENAME: RoleChange = { kind: 'rename', role: 'clerk', label: names('Desk') }
const archive = (projectId: string): Promise<void> =>
  asOwner(harness().db, [[`update project set status = 'archived' where id = $1`, [projectId]]])

describe('asking twice', () => {
  it('the same request answers as it did, whatever happened since', async () => {
    const { page, projectId } = await newPlace()
    const input = await asking(page, projectId, CREATE)
    const { seen } = effectOf(await dataOf(page.changeRole(projectId, input)))
    const agreement = { ...input, confirmed: seen }
    const first = await dataOf(page.changeRole(projectId, agreement))
    const rows = await rowsOf(projectId)
    // Its base is not in force any more, and it is answered all the same: with and without `confirmed`.
    expect(await dataOf(page.changeRole(projectId, agreement))).toEqual(first)
    expect(await dataOf(page.changeRole(projectId, input))).toEqual(first)
    expect(await rowsOf(projectId)).toBe(rows)

    await takenBack(page, projectId, input.id)
    expect(await dataOf(page.changeRole(projectId, agreement))).toEqual(first)
    await archive(projectId)
    expect(await dataOf(page.changeRole(projectId, agreement))).toEqual(first)
  })

  it('the id with another change, by another person or for the other request is a conflict', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const input = await asking(page, projectId, CREATE)
    const { seen } = effectOf(await dataOf(page.changeRole(projectId, input)))
    await dataOf(page.changeRole(projectId, { ...input, confirmed: seen }))
    const rows = await rowsOf(projectId)
    const other = { ...input, change: { ...CREATE, label: names('Other') } as RoleChange }
    expect(await codeOf(page.changeRole(projectId, other))).toBe('conflict')
    const root = await newMember(app, harness().db, place, { roleKeys: ['root'] })
    expect(await codeOf(root.page.changeRole(projectId, input))).toBe('conflict')
    const revert = { id: input.id, patchId: input.id, confirmed: null }
    expect(await codeOf(page.revertRoleChange(projectId, revert))).toBe('conflict')
    const install = (await projectRows(harness().db, projectId)).patches[0]?.id ?? ''
    expect(await codeOf(page.changeRole(projectId, { ...input, id: install }))).toBe('conflict')
    expect(
      (await projectRows(harness().db, projectId)).patches.map((patch) => patch.id).toSorted(),
    ).toEqual([install, input.id].toSorted())
    // The new member is a new row; nothing else was written.
    expect(rows).not.toBe('')
  })

  it('taking back twice is once', async () => {
    const { page, projectId } = await newPlace()
    const { id: patchId } = await changed(page, projectId, CREATE)
    const undo = { id: randomUUID(), patchId, confirmed: null }
    const { seen } = effectOf(await dataOf(page.revertRoleChange(projectId, undo)))
    const first = await dataOf(page.revertRoleChange(projectId, { ...undo, confirmed: seen }))
    expect(first).toMatchObject({ result: 'applied', change: { id: undo.id, action: 'revert' } })
    const rows = await rowsOf(projectId)
    expect(await dataOf(page.revertRoleChange(projectId, undo))).toEqual(first)
    expect(await codeOf(page.revertRoleChange(projectId, { ...undo, patchId: undo.id }))).toBe(
      'conflict',
    )
    const asked = await asking(page, projectId, CREATE)
    expect(await codeOf(page.changeRole(projectId, { ...asked, id: undo.id }))).toBe('conflict')
    expect(await rowsOf(projectId)).toBe(rows)
  })

  it('an id of another project is a conflict once it is to be written', async () => {
    const [one, two] = [await newPlace(), await newPlace()]
    const { id } = await changed(one.page, one.projectId, CREATE)
    const theirs = { ...(await asking(two.page, two.projectId, CREATE)), id }
    const { seen } = effectOf(await dataOf(two.page.changeRole(two.projectId, theirs)))
    const rows = await rowsOf(two.projectId)
    const agreement = { ...theirs, confirmed: seen }
    expect(await codeOf(two.page.changeRole(two.projectId, agreement))).toBe('conflict')
    expect(await rowsOf(two.projectId)).toBe(rows)
  })
})

describe('nothing to change', () => {
  it('writes no version and says so, agreed to or not', async () => {
    const { page, projectId } = await newPlace()
    const rows = await rowsOf(projectId)
    const same: RoleChange[] = [
      { kind: 'rename', role: 'clerk', label: { tr: 'clerk (tr)', en: 'clerk' } },
      grantsChange('clerk', {}),
      grantsChange('clerk', { modules: ['site', 'papers', 'jobs'], readonly_fields: {} }),
      grantsChange('helper', { manage_users: false }),
    ]
    for (const change of same) {
      const input = await asking(page, projectId, change)
      expect(await dataOf(page.changeRole(projectId, input))).toEqual({ result: 'unchanged' })
      const confirmed = { ...input, confirmed: '0'.repeat(64) }
      expect(await dataOf(page.changeRole(projectId, confirmed))).toEqual({ result: 'unchanged' })
    }
    expect(await rowsOf(projectId)).toBe(rows)
  })
})

describe('the definition is another one', () => {
  it('changed since the page read it, or never of this project: nothing is written', async () => {
    const { page, projectId } = await newPlace()
    const old = await asking(page, projectId, CREATE)
    const { seen } = effectOf(await dataOf(page.changeRole(projectId, old)))
    await changed(page, projectId, RENAME)
    const rows = await rowsOf(projectId)
    for (const input of [
      old,
      { ...old, confirmed: seen },
      { ...old, baseVersionId: randomUUID() },
    ]) {
      expect(await codeOf(page.changeRole(projectId, input))).toBe('definition_changed')
    }
    expect(await rowsOf(projectId)).toBe(rows)
  })

  it('an archived project takes no change, and shows none', async () => {
    const { page, projectId } = await newPlace()
    const { id } = await changed(page, projectId, CREATE)
    const input = await asking(page, projectId, RENAME)
    await archive(projectId)
    expect(await codeOf(page.changeRole(projectId, input))).toBe('project_archived')
    expect(await codeOf(agreedRevert(page, projectId, id))).toBe('project_archived')
    const roles = await dataOf(page.projectRoles(projectId))
    expect(roles).toMatchObject({ projectStatus: 'archived', lastChange: { canRevert: false } })
  })
})

describe('the limits', () => {
  /** That many changes, that many hours ago, as rows of the owner of the database. */
  const olderChanges = (projectId: string, count: number, hours: number): Promise<void> =>
    asOwner(harness().db, [
      [
        `with base as (select id, account_id, created_by from definition_version
                        where project_id = $1 and version_no = 1),
              made as (insert into definition_version
                (account_id, project_id, version_no, schema_version, document, source, parent_id,
                 created_by)
                select account_id, $1, 1000 * $3::int + n, '1', '{}', 'screen', base.id, created_by
                  from base, generate_series(1, $2::int) as n
                returning id, account_id, parent_id, created_by)
         insert into definition_patch (account_id, project_id, base_version_id, result_version_id,
                                       patch, status, decided_by, decided_at, created_by, created_at)
         select account_id, $1, parent_id, id, '{"ops": []}', 'applied', created_by, now(),
                created_by, now() - make_interval(hours => $3::int) from made`,
        [projectId, count, hours],
      ],
    ])

  it('fifty changes of a project in 24 hours; taking back is always possible and not counted', async () => {
    const { page, projectId } = await newPlace()
    await olderChanges(projectId, CHANGE_LIMIT, 25)
    await olderChanges(projectId, CHANGE_LIMIT - 2, 23)
    const { id } = await changed(page, projectId, CREATE)
    await takenBack(page, projectId, id)
    // The fiftieth, although fifty versions were written: taking back is not a change.
    const last = await changed(page, projectId, CREATE)
    const next = await asking(page, projectId, RENAME)
    const error = await refusalOf(page.changeRole(projectId, next))
    expect(error.code).toBe('role_change_limit_reached')
    // The oldest of the fifty is an hour from leaving.
    expect(error.retryAfterSeconds).toBeGreaterThan(3500)
    expect(error.retryAfterSeconds).toBeLessThanOrEqual(3600)
    await takenBack(page, projectId, last.id)
    expect(await codeOf(page.changeRole(projectId, next))).toBe('role_change_limit_reached')
    const other = await newPlace()
    expect(await codeOf(agreed(other.page, other.projectId, CREATE))).toBe('ok')
  })

  it('sixty requests of a person in an hour, both routes together; reading the roles is not one', async () => {
    const place = await newPlace()
    const { page, projectId } = place
    const input = await asking(page, projectId, { kind: 'remove', role: 'no_such_role' })
    const undo = { id: randomUUID(), patchId: randomUUID(), confirmed: null }
    for (let i = 0; i < ROLE_REQUEST_LIMIT / 2; i += 1) {
      expect(await codeOf(page.changeRole(projectId, input))).toBe('role_unknown')
      expect(await codeOf(page.revertRoleChange(projectId, undo))).toBe('not_found')
    }
    for (const answer of [
      page.changeRole(projectId, input),
      page.revertRoleChange(projectId, undo),
    ]) {
      const error = await refusalOf(answer)
      expect(error.code).toBe('rate_limited')
      expect(error.retryAfterSeconds).toBeGreaterThan(3500)
    }
    expect((await page.projectRoles(projectId)).ok).toBe(true)
    const root = await newMember(app, harness().db, place, { roleKeys: ['root'] })
    expect(await codeOf(root.page.changeRole(projectId, input))).toBe('role_unknown')
  })

  it('a request that is no change of roles is one of the sixty, in a project of others too', async () => {
    const [{ page }, { projectId }] = [await newPlace(), await newPlace()]
    const wrong = { kind: 'remove' } as RoleChange
    const input = { id: randomUUID(), baseVersionId: randomUUID(), change: wrong, confirmed: null }
    for (let i = 0; i < ROLE_REQUEST_LIMIT; i += 1) {
      expect(await codeOf(page.changeRole(projectId, input))).toBe('invalid_change')
    }
    expect(await codeOf(page.changeRole(projectId, input))).toBe('rate_limited')
  })
})
