// Changing the roles of a project on a real database (decision 0014 §13), through the page's own
// client: the five kinds of change, what each leaves behind and taking the last one back. Asking
// twice and the limits are in repeat.db.test.ts, who may do it in rights.db.test.ts, the people of a
// role in people.db.test.ts.
import { randomUUID } from 'node:crypto'
import { jsonEqual, validateDefinition, type JsonObject } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type {
  RoleChange,
  RoleDetails,
  RoleRevertInput,
} from '../../../../web/src/api/roles-client.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { postInstall, postRevert, projectRows, viewProject } from '../../test-support/installs.ts'
import { dataOf, peopledProject, query, type Place } from '../../test-support/people-db.ts'
import { asOwner } from '../../test-support/projects.ts'
import {
  agreed,
  agreedRevert,
  appliedOf,
  asking,
  changed,
  codeOf,
  CREATE,
  definitionPackages,
  documentOf,
  effectOf,
  grantsChange,
  names,
  refusalOf,
  takenBack,
  writtenRows,
} from '../../test-support/role-projects.ts'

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
const current = async ({ projectId }: Place): Promise<JsonObject> => {
  const { currentDefinitionId } = await projectRows(harness().db, projectId)
  return documentOf(harness().db, currentDefinitionId ?? '')
}
const at = (definition: JsonObject, ...path: string[]): unknown =>
  path.reduce<unknown>((node, key) => get(node as JsonObject, key), definition)

describe('the five changes', () => {
  /** What the document must say afterwards of the role the change was about. */
  const CASES: readonly (readonly [
    string,
    RoleChange,
    (role: unknown, id: string, definition: JsonObject) => void,
  ])[] = [
    [
      'create',
      CREATE,
      (role, id, definition) => {
        expect(role).toMatchObject({ label: names('Night shift'), party_kind: 'any' })
        expect(role).not.toHaveProperty('package')
        // Hidden from another role, so from this one too; `note` was opened.
        expect(role).toMatchObject({ hidden_fields: { job: ['cost', 'crew.hours'] } })
        expect(id).toMatch(/^role_[0-9a-f]{12}$/)
        expect(at(definition, 'record_types', 'job', 'fields', 'fee', 'editable_by')).toEqual([
          'boss',
          'clerk',
          id,
        ])
      },
    ],
    [
      'copy',
      { kind: 'copy', from: 'clerk', label: names('Second clerk') },
      (role, id, definition) => {
        const source = at(definition, 'roles', 'clerk') as JsonObject
        expect(source).toMatchObject({ package: 'base', description: { en: 'Opens' } })
        const own = Object.entries(source).filter(
          ([key]) => !['label', 'description', 'package'].includes(key),
        )
        expect(role).toEqual({ ...Object.fromEntries(own), label: names('Second clerk') })
        expect(id).toMatch(/^role_[0-9a-f]{12}$/)
      },
    ],
    [
      'rename',
      { kind: 'rename', role: 'clerk', label: names('Desk') },
      (role) => {
        expect(role).toMatchObject({
          label: names('Desk'),
          description: { tr: 'Açar', en: 'Opens' },
          package: 'base',
        })
      },
    ],
    [
      'grants',
      grantsChange('clerk', { definition: 'view' }, { job: ['crew.hours'], doc: ['title'] }),
      (role, _id, definition) => {
        expect(role).toMatchObject({ definition: 'view', package: 'base' })
        expect(at(definition, 'record_types', 'job', 'fields', 'fee', 'editable_by')).toEqual([
          'boss',
        ])
      },
    ],
    [
      'remove',
      { kind: 'remove', role: 'helper' },
      (role, _id, definition) => {
        expect(role).toBeUndefined()
        expect(JSON.stringify(definition)).not.toContain('"helper"')
      },
    ],
  ]

  it.each(CASES)('%s: shown, agreed to, written, taken back', async (kind, change, check) => {
    const place = await newPlace()
    const { page, projectId } = place
    const before = await current(place)
    const untouched = await writtenRows(harness().db, projectId)

    // Asked without an agreement: what it would do, and nothing is written.
    const input = await asking(page, projectId, change)
    const shown = effectOf(await dataOf(page.changeRole(projectId, input)))
    expect(shown.seen).toMatch(/^[0-9a-f]{64}$/)
    expect(shown.problem).toBeNull()
    expect(shown.people).toEqual({ active: 0, inactive: 0, invitations: 0 })
    const isNew = kind === 'create' || kind === 'copy'
    expect(shown.effect.role).toBe(isNew ? null : 'role' in change ? change.role : '')
    expect(shown.effect.change).toBe(isNew ? 'added' : kind === 'remove' ? 'removed' : 'changed')
    expect(await writtenRows(harness().db, projectId)).toBe(untouched)

    const applied = appliedOf(
      await dataOf(page.changeRole(projectId, { ...input, confirmed: shown.seen })),
    )
    expect(applied).toMatchObject({ id: input.id, action: kind, moved: 0, cleared: 0, revoked: 0 })
    const after = await current(place)
    check(at(after, 'roles', applied.role), applied.role, after)
    expect(validateDefinition(after).filter((e) => e.kind !== 'info')).toEqual([])

    const rows = await projectRows(harness().db, projectId)
    expect(rows.currentDefinitionId).toBe(applied.versionId)
    expect(rows.versions).toHaveLength(2)
    expect(rows.versions[1]).toMatchObject({
      ...{ id: applied.versionId, version_no: 2, source: 'screen' },
      ...{ parent_id: input.baseVersionId, schema_version: rows.versions[0]?.schema_version },
    })
    expect(rows.patches[1]).toMatchObject({
      ...{ id: input.id, status: 'applied', base_version_id: input.baseVersionId },
      ...{ result_version_id: applied.versionId, reverts_patch_id: null },
      decided_by: place.user.id,
      impact: { action: kind, change, role: applied.role, moved: 0, members: [], invitations: [] },
    })
    const { ops } = rows.patches[1]?.patch as { ops: { path: string }[] }
    expect(ops.length).toBeGreaterThan(0)
    // Only the roles and the lists they are in; the steps of a rule have no ids and are one value.
    for (const { path } of ops) {
      expect(path).toMatch(/^\/roles(\/|$)|\/(editable_by|roles|[a-z]+_roles|to|notify|do)(\/|$)/)
    }
    const operation = rows.operations.filter((o) => o.source_ref === `definition_patch:${input.id}`)
    expect(operation).toMatchObject([
      { kind: 'definition_change', actor_id: place.user.id, reverts_operation_id: null },
    ])

    const undo: RoleRevertInput = { id: randomUUID(), patchId: input.id, confirmed: null }
    const back = effectOf(await dataOf(page.revertRoleChange(projectId, undo)))
    expect(back.effect.role).toBe(applied.role)
    const undone = appliedOf(
      await dataOf(page.revertRoleChange(projectId, { ...undo, confirmed: back.seen })),
    )
    expect(undone).toMatchObject({ id: undo.id, action: 'revert', role: applied.role })
    // The document is the one of before, whatever way the change had come about.
    expect(jsonEqual(await current(place), before)).toBe(true)
    const last = await projectRows(harness().db, projectId)
    expect(last.versions[2]).toMatchObject({ source: 'revert', parent_id: applied.versionId })
    expect(last.patches[2]).toMatchObject({
      ...{ id: undo.id, status: 'reverted', reverts_patch_id: input.id },
      ...{ base_version_id: applied.versionId, result_version_id: undone.versionId },
    })
    expect((last.patches[2]?.patch as { ops: unknown[] }).ops.length).toBeGreaterThan(0)
    const undoing = last.operations.find((o) => o.source_ref === `definition_patch:${undo.id}`)
    expect(undoing).toMatchObject({ kind: 'revert', reverts_operation_id: operation[0]?.id })
  })

  it('a role made again under the old name is another role', async () => {
    const { page, projectId } = await newPlace()
    const first = await changed(page, projectId, CREATE)
    await takenBack(page, projectId, first.id)
    const second = await changed(page, projectId, CREATE)
    expect(second.role).not.toBe(first.role)
  })

  it('an id in the request is not taken for a new role', async () => {
    const { page, projectId } = await newPlace()
    for (const more of [{ role: 'root' }, { id: 'root' }]) {
      const error = await refusalOf(agreed(page, projectId, { ...CREATE, ...more }))
      expect(error.code).toBe('invalid_change')
      expect(error.roleRefusal?.wrongParts?.length).toBeGreaterThan(0)
    }
  })
})

describe('taking back', () => {
  it('only the last change, once, and never an installation', async () => {
    const { page, projectId } = await newPlace()
    const install = (await projectRows(harness().db, projectId)).patches[0]?.id ?? ''
    expect(await codeOf(agreedRevert(page, projectId, install))).toBe('not_latest')
    expect(await codeOf(agreedRevert(page, projectId, randomUUID()))).toBe('not_found')
    const first = await changed(page, projectId, CREATE)
    const rename: RoleChange = { kind: 'rename', role: 'clerk', label: names('Desk') }
    const second = await changed(page, projectId, rename)
    // The change in between would be lost with it: refused before anything is shown or agreed to.
    const early = { id: randomUUID(), patchId: first.id }
    for (const confirmed of [null, 'a'.repeat(64)]) {
      expect(await codeOf(page.revertRoleChange(projectId, { ...early, confirmed }))).toBe(
        'not_latest',
      )
    }
    const undone = await takenBack(page, projectId, second.id)
    for (const id of [first.id, second.id, undone.id]) {
      expect(await codeOf(agreedRevert(page, projectId, id)), id).toBe('not_latest')
    }
  })

  it('does not find a change of another project', async () => {
    const [one, two] = [await newPlace(), await newPlace()]
    const { id } = await changed(one.page, one.projectId, CREATE)
    expect(await codeOf(agreedRevert(two.page, two.projectId, id))).toBe('not_found')
  })
})

describe('refusals of the engine', () => {
  it.each<[string, RoleChange, string, object]>([
    [
      'a duty nobody else has',
      { kind: 'remove', role: 'checker' },
      'role_has_duty',
      { role: 'checker', places: expect.any(Array) as unknown },
    ],
    [
      'a name that is taken',
      { ...CREATE, label: { tr: 'CLERK (tr)', en: 'Something' } },
      'role_name_taken',
      { role: 'clerk' },
    ],
    [
      'a role that is not there',
      { kind: 'remove', role: 'no_such_role' },
      'role_unknown',
      { role: 'no_such_role' },
    ],
    [
      'a role to move to that is not there',
      { kind: 'remove', role: 'helper', move_to: 'no_such_role' },
      'role_unknown',
      { role: 'no_such_role' },
    ],
  ])('%s', async (_name, change, code, details) => {
    const { page, projectId } = await newPlace()
    const rows = await writtenRows(harness().db, projectId)
    const error = await refusalOf(agreed(page, projectId, change))
    expect(error).toMatchObject({ code, roleRefusal: details })
    expect(await writtenRows(harness().db, projectId)).toBe(rows)
  })

  it('a duty is told with the names of its flow and step, a rejection with those of its place', async () => {
    const { page, projectId } = await newPlace()
    const duty = await refusalOf(agreed(page, projectId, { kind: 'remove', role: 'checker' }))
    expect(duty.roleRefusal?.places).toContainEqual({
      kind: 'point',
      at: '/workflows/job_flow/steps/close/points',
      reason: 'inspection_point',
      labels: [
        { tr: 'Job flow', en: 'Job flow' },
        { tr: 'x', en: 'x' },
      ],
    })
    const change = grantsChange('clerk', { records: { job: ['create'] } })
    const wrong = await refusalOf(agreed(page, projectId, change))
    expect(wrong.code).toBe('role_rejected')
    expect(wrong.roleRefusal?.rejections).toContainEqual({
      code: 'action_without_read',
      where: 'roles.clerk.records.job',
      labels: [
        { tr: 'clerk (tr)', en: 'clerk' },
        { tr: 'jobs record', en: 'jobs record' },
      ],
    })
  })

  it('the last role that manages the roles stays', async () => {
    const { page, projectId } = await newPlace()
    await changed(page, projectId, grantsChange('chief', { manage_users: false }))
    const less = grantsChange('root', { manage_users: false })
    expect(await codeOf(agreed(page, projectId, less))).toBe('no_admin_role')
    const { roles } = await dataOf(page.projectRoles(projectId))
    expect(roles.filter((r) => r.onlyAdmin).map((r) => r.id)).toEqual(['root'])
  })
})

describe('the lists of who writes a field, from the page to the definition and back', () => {
  it('editable_fields and open_fields are what the page is told afterwards', async () => {
    const { page, projectId } = await newPlace()
    const before = await dataOf(page.projectRoles(projectId))
    expect(before.startsHidden).toEqual({ job: ['cost', 'crew.hours', 'note'] })
    const listed = before.types
      .find(({ id }) => id === 'job')
      ?.fields.flatMap((f) => [f, ...f.parts])
      .filter((f) => f.writers === 'listed')
      .map((f) => f.path)
    const own = ['checks.reason', 'crew.hours', 'fee', 'frozen', 'readings.point']
    expect(listed?.toSorted()).toEqual(own)

    const made = await changed(page, projectId, {
      ...CREATE,
      grants: { ...CREATE.grants, records: { job: ['read', 'update'], doc: ['read', 'update'] } },
      editable_fields: { job: ['fee', 'readings.point'], doc: ['title'] },
      open_fields: { job: ['note', 'crew'] },
    })
    const roleNow = async (): Promise<RoleDetails> => {
      const { roles } = await dataOf(page.projectRoles(projectId))
      const role = roles.find(({ id }) => id === made.role)
      if (role === undefined) throw new Error('the role is not there')
      return role
    }
    const role = await roleNow()
    expect(role.editableFields).toEqual({ job: ['fee', 'readings.point'], doc: ['title'] })
    expect(role.grants.hidden_fields).toEqual({ job: ['cost'] })

    // Left out, the lists stay; written, they are all of them.
    const grants = { ...role.grants, definition: 'view' as const }
    await changed(page, projectId, { kind: 'grants', role: made.role, grants })
    expect((await roleNow()).editableFields).toEqual(role.editableFields)
    const fewer: RoleChange = {
      ...{ kind: 'grants', role: made.role, grants },
      editable_fields: { job: ['fee'] },
    }
    const input = await asking(page, projectId, fewer)
    const shown = effectOf(await dataOf(page.changeRole(projectId, input)))
    expect(shown.effect.lost).toContainEqual({
      ...{ kind: 'list', list: 'edit', at: '/record_types/doc/fields/title/editable_by' },
      labels: [
        { tr: 'papers record', en: 'papers record' },
        { tr: 'text', en: 'text' },
      ],
    })
    await changed(page, projectId, fewer)
    expect((await roleNow()).editableFields).toEqual({ job: ['fee'] })
  })

  it('a field everybody writes has no list, and filling an empty list is told', async () => {
    const { page, projectId } = await newPlace()
    const open = grantsChange('helper', {}, { job: ['note'] })
    expect((await refusalOf(agreed(page, projectId, open))).roleRefusal?.wrongParts).toEqual([
      { at: 'editable_fields/job/note', rule: 'no_list' },
    ])
    const fill = grantsChange('helper', {}, { job: ['frozen', 'crew.hours', 'checks.reason'] })
    const input = await asking(page, projectId, fill)
    const shown = effectOf(await dataOf(page.changeRole(projectId, input)))
    expect(shown.effect.filled.map((place) => place.at)).toEqual([
      '/record_types/job/fields/frozen/editable_by',
    ])
    await changed(page, projectId, fill)
    // Alone there, it cannot leave the list again.
    const leave = grantsChange('helper', {}, { job: ['crew.hours', 'checks.reason'] })
    expect((await refusalOf(agreed(page, projectId, leave))).code).toBe('role_has_duty')
  })
})

describe('the installation', () => {
  it('can be undone until the first change of the roles, and never after, taken back or not', async () => {
    const { page, projectId, user } = await newPlace()
    const { install } = await viewProject(app, user, projectId)
    expect(install).toMatchObject({ canRevert: true })
    const ends = async (): Promise<boolean> =>
      (await dataOf(page.projectRoles(projectId))).endsInstallUndo
    expect(await ends()).toBe(true)
    const { id } = await changed(page, projectId, CREATE)
    expect(await ends()).toBe(false)
    await takenBack(page, projectId, id)
    expect(await ends()).toBe(false)
    // No button on the page any more; an old tab hears why.
    expect((await viewProject(app, user, projectId)).install).toBeNull()
    const undo = await postRevert(app, user, projectId, install?.id ?? '')
    expect([undo.status, await undo.json()]).toMatchObject([
      409,
      { error: { code: 'install_not_current' } },
    ])
    const again = await postInstall(app, user, projectId, ['base'])
    expect(await again.json()).toMatchObject({ error: { code: 'already_installed' } })
  })

  it('a project without a definition has no roles to change', async () => {
    const { page, projectId } = await newPlace()
    await asOwner(harness().db, [
      ['update project set current_definition_id = null where id = $1', [projectId]],
    ])
    const input = { id: randomUUID(), baseVersionId: randomUUID(), change: CREATE, confirmed: null }
    expect(await codeOf(page.changeRole(projectId, input))).toBe('setup_pending')
    expect(await codeOf(page.projectRoles(projectId))).toBe('setup_pending')
    const patches = 'select 1 from definition_patch where project_id = $1'
    expect(await query(harness().db, patches, [projectId])).toHaveLength(1)
  })
})
