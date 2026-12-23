// A project keeps the package version it was installed with (decision 0012; 0019 §10): installing copies, and nothing
// raises an installed package. Here the server that installed piping 1.0.0 is gone and the one that has today's
// version answers for the project: the definition stays as it was, its roles can be changed, the installation can be
// undone, and a new installation brings today's version. Every value is made up (rule 9).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateDefinition, type JsonObject } from '@qualitek/definition'
import { CATALOG_LOCK_FILE, lockedDigest, parseCatalogLock } from '@qualitek/definition/node'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PACKAGES_DIR, loadCatalog, type PackageCatalog } from '../../packages/catalog.ts'
import { packagesDeps } from '../../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import {
  failure,
  installed,
  ownedProject,
  postInstall,
  projectRows,
  reverted,
  viewProject,
  type OwnedProject,
} from '../../test-support/installs.ts'
import { packageFolder } from '../../test-support/package-folder.ts'
import { dataOf, personOf } from '../../test-support/people-db.ts'
import { changed, takenBack } from '../../test-support/role-projects.ts'

vi.setConfig({ testTimeout: 120_000 })

const ALL = ['core', 'welding', 'piping']
const EARLIER = '1.0.0'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let earlier: PackageCatalog
let today: PackageCatalog
/** The server that installed, and the one that runs now, on the same database. */
let before: Hono
let now: Hono

beforeAll(async () => {
  h = await createDbHarness()
  const folder = packageFolder()
  try {
    for (const id of ['core', 'welding']) folder.copyReal(id)
    folder.copyPublished('piping', EARLIER)
    folder.lock()
    earlier = loadCatalog(folder.dir)
  } finally {
    folder.remove()
  }
  today = loadCatalog()
  before = harness().app({ packages: packagesDeps(earlier) }).app
  now = harness().app({ packages: packagesDeps(today) }).app
})
afterAll(async () => {
  await h?.close()
})

const versionOf = (catalog: PackageCatalog): string | undefined =>
  catalog.byId.get('piping')?.version

async function oldProject(): Promise<OwnedProject & { readonly installId: string }> {
  const own = await ownedProject(before)
  return { ...own, installId: await installed(before, own, ALL) }
}

const documents = async ({ projectId }: OwnedProject): Promise<readonly JsonObject[]> =>
  (await projectRows(harness().db, projectId)).versions.map((v) => v.document as JsonObject)

const pipingOf = async ({ user, projectId }: OwnedProject): Promise<string | undefined> => {
  const { project } = await viewProject(now, user, projectId)
  return project.packages.find((p) => p.id === 'piping')?.version
}

/** The link to the welders of a weld, as the definition has it. */
function welders(document: JsonObject | undefined): unknown {
  const at = (of: unknown, name: string): unknown => (of as JsonObject)[name]
  return ['record_types', 'weld', 'fields', 'welders'].reduce<unknown>(at, document)
}

describe('a project installed with an earlier version of a package', () => {
  it('is what was published, and today has another version', () => {
    const lock = parseCatalogLock(
      readFileSync(join(DEFAULT_PACKAGES_DIR, CATALOG_LOCK_FILE), 'utf8'),
    )
    expect(earlier.byId.get('piping')?.sha256).toBe(lockedDigest(lock, 'piping', EARLIER))
    expect(versionOf(earlier)).toBe(EARLIER)
    expect(versionOf(today)).not.toBe(EARLIER)
  })

  it('stays as it was installed, and there is no way to raise it', async () => {
    const own = await oldProject()
    expect(await pipingOf(own)).toBe(EARLIER)
    const again = await postInstall(now, own.user, own.projectId, ALL)
    expect(again.status).toBe(409)
    expect(await again.json()).toEqual(failure('already_installed'))
    const [document, ...more] = await documents(own)
    expect(more).toEqual([])
    // Valid under today's rules too, and the welders have no numbered places.
    expect(validateDefinition(document as JsonObject)).toEqual([])
    expect(welders(document)).toMatchObject({ many: true, max: 4 })
    expect(welders(document)).not.toHaveProperty('slots')
  })

  it('has its roles changed and changed back, and nothing else of it', async () => {
    const own = await oldProject()
    const { page } = personOf(now, own.user)
    const label = { tr: 'Saha inspektörü', en: 'Site inspector' }
    const made = await changed(page, own.projectId, { kind: 'rename', role: 'qc_inspector', label })
    const roles = await dataOf(page.projectRoles(own.projectId))
    expect(roles.roles.find(({ id }) => id === 'qc_inspector')?.label).toEqual(label)
    await takenBack(page, own.projectId, made.id)
    const [first, renamed, back, ...more] = await documents(own)
    expect(more).toEqual([])
    expect(back).toEqual(first)
    expect({ ...renamed, roles: null }).toEqual({ ...first, roles: null })
    expect(await pipingOf(own)).toBe(EARLIER)
  })

  it('has its installation undone, and is installed again with the version of today', async () => {
    const own = await oldProject()
    await reverted(now, own, own.installId)
    expect((await viewProject(now, own.user, own.projectId)).project.setupPending).toBe(true)
    await installed(now, own, ALL)
    expect(await pipingOf(own)).toBe(versionOf(today))
    const [first, second] = await documents(own)
    expect(welders(first)).not.toHaveProperty('slots')
    expect(welders(second)).toMatchObject({ many: true, max: 4, slots: true })
  })
})
