// İş 3's four criteria on installing packages (docs/05-faz1-is-listesi.md, decision 0012), through
// the HTTP API on a real, migrated scratch database, connected as the application role, with the
// repository's own packages composed once for this file. Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import {
  adminRoleKeys,
  applyPatch,
  EMPTY_INSTALL_BASE,
  validateDefinition,
  type JsonObject,
} from '@qualitek/definition'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PackagesDeps } from '../../app.ts'
import { loadCatalog } from '../../packages/catalog.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { captureLogger } from '../../test-support/fakes.ts'
import {
  failure,
  installed,
  ownedProject,
  postInstall,
  postRevert,
  projectRows,
  reverted,
  viewProject,
} from '../../test-support/installs.ts'
import { packageFolder, writeClashes } from '../../test-support/package-folder.ts'
import { listProjects } from '../../test-support/projects.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let real: PackagesDeps

beforeAll(async () => {
  h = await createDbHarness()
  real = packagesDeps(loadCatalog())
})

afterAll(async () => {
  await h?.close()
})

const rowsOf = (projectId: string): ReturnType<typeof projectRows> =>
  projectRows(harness().db, projectId)

/** A project nothing was installed in: no version, patch, operation or role. */
const UNTOUCHED = {
  currentDefinitionId: null,
  versions: [],
  patches: [],
  operations: [],
  members: [expect.objectContaining({ role_keys: [] })],
}

describe('1: a project installed with core, welding and piping', () => {
  it('has a valid definition that lists the three packages with their versions', async () => {
    const { app } = harness().app({ packages: real })
    const own = await ownedProject(app, 'Üç Paketli Proje')
    const id = randomUUID()
    const res = await postInstall(app, own.user, own.projectId, ['piping', 'core', 'welding'], id)
    expect(res.status).toBe(201)
    const listed = [
      { id: 'core', version: '1.2.1' },
      { id: 'welding', version: '1.6.0' },
      { id: 'piping', version: '1.11.0' },
    ]
    const project = {
      id: own.projectId,
      accountId: own.accountId,
      accountName: 'Kurulum Firma',
      name: 'Üç Paketli Proje',
      code: null,
      timezone: 'Europe/Istanbul',
      status: 'active',
      setupPending: false,
      createdAt: expect.any(String) as string,
      isDemo: false,
      demoReady: false,
      packages: listed.map((p) => ({ ...p, label: real.catalog.byId.get(p.id)?.label })),
      remainingInstalls: 4,
    }
    const createdAt = expect.stringMatching(/^\d{4}-.*Z$/) as string
    expect(await res.json()).toEqual({
      success: true,
      error: null,
      data: { install: { id, createdAt, packages: listed }, project },
    })

    const rows = await rowsOf(own.projectId)
    const document = rows.versions[0]?.document as JsonObject
    expect(validateDefinition(document)).toEqual([])
    const stored = document['project'] as JsonObject
    const packages = stored['packages'] as Readonly<Record<string, JsonObject>>
    expect(new Set(Object.keys(packages))).toEqual(new Set(['core', 'welding', 'piping']))
    for (const p of listed) expect(packages[p.id]?.['version'], p.id).toBe(p.version)
    expect(stored['name']).toBe('Üç Paketli Proje')

    const view = await viewProject(app, own.user, own.projectId)
    expect(view.project).toEqual(project)
    expect(view.install).toEqual({ id, createdAt, remainingInstalls: 4, canRevert: true })
    const list = await listProjects(app, own.user)
    expect(list[0]?.projects[0]).toMatchObject({ id: own.projectId, setupPending: false })

    const roles = adminRoleKeys(document)
    expect(roles.length).toBeGreaterThan(0)
    expect(rows.members).toEqual([{ user_id: own.user.id, role_keys: roles, active: true }])
    expect(view.access.roleKeys).toEqual(roles)
    expect(rows.patches[0]?.impact).toMatchObject({
      rolesGranted: roles,
      // The digest of each installed package is on record, in catalog order.
      packages: listed.map((p) => ({ ...p, sha256: real.catalog.byId.get(p.id)?.sha256 })),
    })
  })
})

describe('2: the installation is one patch, undone in one step', () => {
  it('writes one patch, version and operation; one request undoes it; it can be installed again', async () => {
    const { app } = harness().app({ packages: real })
    const own = await ownedProject(app)
    const installId = await installed(app, own, ['core', 'welding'])
    const before = await rowsOf(own.projectId)
    const versionId = before.versions[0]?.id
    expect(before.currentDefinitionId).toBe(versionId)
    expect(before.versions).toEqual([
      expect.objectContaining({
        version_no: 1,
        source: 'package_install',
        parent_id: null,
        schema_version: '1',
      }),
    ])
    expect(before.patches).toEqual([
      expect.objectContaining({
        id: installId,
        status: 'applied',
        base_version_id: null,
        result_version_id: versionId,
        reverts_patch_id: null,
        decided_by: own.user.id,
      }),
    ])
    const installOperation = {
      id: expect.any(String) as string,
      kind: 'definition_change',
      source_ref: `definition_patch:${installId}`,
      reverts_operation_id: null,
      actor_id: own.user.id,
    }
    expect(before.operations).toEqual([installOperation])
    // The stored patch alone reproduces the stored version.
    const replayed = applyPatch(EMPTY_INSTALL_BASE, before.patches[0]?.patch)
    expect(replayed.ok && replayed.definition).toEqual(before.versions[0]?.document)

    const revertId = randomUUID()
    const res = await postRevert(app, own.user, own.projectId, installId, revertId)
    expect(res.status).toBe(201)
    const pending = { setupPending: true, packages: [], remainingInstalls: 4 }
    expect(await res.json()).toMatchObject({ data: { project: { id: own.projectId, ...pending } } })
    const after = await rowsOf(own.projectId)
    expect(after.currentDefinitionId).toBeNull()
    // The version and the installation's patch stay as they were (rule 4).
    expect(after.versions).toEqual(before.versions)
    expect(after.patches).toEqual([
      before.patches[0],
      {
        id: revertId,
        status: 'reverted',
        base_version_id: versionId,
        result_version_id: null,
        reverts_patch_id: installId,
        patch: { ops: [] },
        impact: { rolesCleared: 1 },
        decided_by: own.user.id,
      },
    ])
    expect(after.operations).toEqual([
      before.operations[0],
      {
        ...installOperation,
        kind: 'revert',
        source_ref: `definition_patch:${revertId}`,
        reverts_operation_id: before.operations[0]?.id,
      },
    ])
    expect(after.members).toEqual([{ user_id: own.user.id, role_keys: [], active: true }])
    expect(await viewProject(app, own.user, own.projectId)).toMatchObject({
      project: pending,
      install: null,
    })

    await installed(app, own, ['core'])
    const again = await rowsOf(own.projectId)
    expect(again.versions.map((v) => v.version_no)).toEqual([1, 2])
    expect(again.members[0]?.role_keys.length).toBeGreaterThan(0)
  })
})

describe('3: a package without one it requires', () => {
  it('is refused with the reason and nothing is written', async () => {
    const { app } = harness().app({ packages: real })
    const own = await ownedProject(app)
    const missing = (requires: string): object => ({
      code: 'requirement_missing',
      package: 'piping',
      requires,
    })
    for (const [packages, problems] of [
      [['piping'], [missing('core'), missing('welding')]],
      [['core', 'piping'], [missing('welding')]],
    ] as const) {
      const res = await postInstall(app, own.user, own.projectId, packages)
      expect(res.status).toBe(422)
      expect(await res.json()).toEqual(failure('install_rejected', { problems }))
    }
    expect(await rowsOf(own.projectId)).toEqual(UNTOUCHED)
    expect((await viewProject(app, own.user, own.projectId)).project).toMatchObject({
      setupPending: true,
      remainingInstalls: 5,
    })
  })
})

describe('4: a package with an id that is already there', () => {
  it('is refused naming the id and the package that has it, and nothing is written', async () => {
    const folder = packageFolder()
    try {
      const clashes = writeClashes(folder)
      const { app } = harness().app({ packages: packagesDeps(loadCatalog(folder.dir)) })
      const own = await ownedProject(app)
      const module = await postInstall(app, own.user, own.projectId, ['clash_test', 'core'])
      expect(module.status).toBe(422)
      expect(await module.json()).toEqual(
        failure('install_rejected', {
          problems: [
            {
              code: 'id_collision',
              section: 'modules',
              id: clashes.moduleId,
              package: 'clash_test',
              installedBy: 'core',
            },
          ],
        }),
      )
      const field = await postInstall(app, own.user, own.projectId, ['field_test', 'core'])
      expect(field.status).toBe(422)
      expect(await field.json()).toEqual(
        failure('install_rejected', {
          problems: [
            {
              code: 'field_collision',
              package: 'field_test',
              recordType: clashes.recordType,
              fields: [clashes.field],
            },
          ],
        }),
      )
      expect(await rowsOf(own.projectId)).toEqual(UNTOUCHED)
    } finally {
      folder.remove()
    }
  })
})

describe('the order a client sends', () => {
  it('changes nothing: the same stored definition, patch and impact', async () => {
    const { app } = harness().app({ packages: real })
    const stored: unknown[] = []
    for (const order of [
      ['piping', 'welding', 'core'],
      ['core', 'welding', 'piping'],
    ]) {
      const own = await ownedProject(app, 'Aynı Ad')
      await installed(app, own, order)
      const rows = await rowsOf(own.projectId)
      stored.push([rows.versions[0]?.document, rows.patches[0]?.patch, rows.patches[0]?.impact])
    }
    expect(stored[0]).toEqual(stored[1])
  })
})

describe('the log', () => {
  it('has ids, packages, roles and the time; never the definition, a name or the session', async () => {
    const log = captureLogger()
    const { app } = harness().app({ packages: real, logger: log.logger })
    const own = await ownedProject(app, 'Gizli Proje Adı')
    const installId = await installed(app, own, ['core'])
    const revertId = await reverted(app, own, installId)
    expect((await postInstall(app, own.user, own.projectId, ['piping'])).status).toBe(422)
    const lines = log.lines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .filter((l) => String(l['message']).startsWith('package install'))
    const common = {
      time: expect.any(String) as string,
      userId: own.user.id,
      projectId: own.projectId,
    }
    expect(lines).toEqual([
      {
        ...common,
        level: 'info',
        message: 'package install',
        installId,
        packages: ['core@1.2.1'],
        rolesGranted: expect.any(Array) as unknown[],
        ms: expect.any(Number) as number,
      },
      {
        ...common,
        level: 'info',
        message: 'package install reverted',
        installId,
        revertId,
        rolesCleared: 1,
      },
      {
        ...common,
        level: 'warn',
        message: 'package install rejected',
        codes: ['requirement_missing', 'requirement_missing'],
      },
    ])
    const text = log.text()
    for (const secret of ['Gizli', own.user.token, own.user.cookie, 'record_types', '"ops"']) {
      expect(text, secret).not.toContain(secret)
    }
  })
})
