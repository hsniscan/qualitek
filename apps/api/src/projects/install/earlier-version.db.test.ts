// A project keeps the package versions it was installed with (decision 0012; 0014, "Kurulu projeler"; 0019 §10):
// installing copies, and nothing raises an installed package. Here the server that installed the versions 1.0.0 is gone
// and today's answers for the project. It opens and its installation can be undone, which brings today's versions; its
// roles stay as they are, because the definition does not pass the rule that every narrow role says what it reaches
// (role_scope_undefined). Every value is made up (rule 9).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  adminRoleKeys,
  composeProject,
  installPatch,
  validateDefinition,
  type JsonObject,
} from '@qualitek/definition'
import { CATALOG_LOCK_FILE, lockedDigest, parseCatalogLock } from '@qualitek/definition/node'
import { compileAccess, effectiveAccess } from '@qualitek/engine'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PACKAGES_DIR, loadCatalog, type PackageCatalog } from '../../packages/catalog.ts'
import { createInstallCache } from '../../packages/install-cache.ts'
import { PLACEHOLDER_NAME, type InstallOutcome } from '../../packages/install-compute.ts'
import { checkCatalog, packagesDeps } from '../../packages/setup.ts'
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
import { fakeEntry } from '../../test-support/packages.ts'
import { dataOf, personOf } from '../../test-support/people-db.ts'
import { agreed, refusalOf } from '../../test-support/role-projects.ts'
import { codeIn, dataIn, designer, PAINT } from '../../test-support/table-projects.ts'

vi.setConfig({ testTimeout: 120_000 })

const ALL = ['core', 'welding', 'piping']
const EARLIER = '1.0.0'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let earlier: PackageCatalog

/**
 * What the server of that day installed: the packages composed, which passed the rules of that day. Today's code would
 * not install them.
 */
function installedThen(ids: readonly string[]): InstallOutcome {
  const sources = ids.map((id) => {
    const found = earlier.byId.get(id)
    if (found === undefined) throw new Error(`no package ${id}`)
    return found.source
  })
  const project = { name: PLACEHOLDER_NAME, languages: ['tr', 'en'], parties: [] }
  const definition = composeProject({ project, packages: [...ids] }, sources)
  const [patch, adminRoles] = [installPatch(definition), adminRoleKeys(definition)]
  return { kind: 'ready', entry: { ...fakeEntry(ids), definition, patch, adminRoles } }
}
let today: PackageCatalog
/** The server that installed, and the one that runs now, on the same database. */
let before: Hono
let now: Hono

beforeAll(async () => {
  h = await createDbHarness()
  const folder = packageFolder()
  try {
    for (const id of ALL) folder.copyPublished(id, EARLIER)
    folder.lock()
    earlier = loadCatalog(folder.dir)
  } finally {
    folder.remove()
  }
  today = loadCatalog()
  const installs = createInstallCache({ compute: installedThen })
  before = harness().app({ packages: { ...packagesDeps(earlier), installs } }).app
  now = harness().app({ packages: packagesDeps(today) }).app
})
afterAll(async () => {
  await h?.close()
})

const versionOf = (catalog: PackageCatalog, id: string): string | undefined =>
  catalog.byId.get(id)?.version

async function oldProject(): Promise<OwnedProject & { readonly installId: string }> {
  const own = await ownedProject(before)
  return { ...own, installId: await installed(before, own, ALL) }
}

const documents = async ({ projectId }: OwnedProject): Promise<readonly JsonObject[]> =>
  (await projectRows(harness().db, projectId)).versions.map((v) => v.document as JsonObject)

const versionsOf = async ({ user, projectId }: OwnedProject): Promise<Record<string, string>> => {
  const { project } = await viewProject(now, user, projectId)
  return Object.fromEntries(project.packages.map(({ id, version }) => [id, version]))
}
const all = (version: (id: string) => string | undefined): object =>
  Object.fromEntries(ALL.map((id) => [id, version(id)]))

/** The link to the welders of a weld, as the definition has it. */
function welders(document: JsonObject | undefined): unknown {
  const at = (of: unknown, name: string): unknown => (of as JsonObject)[name]
  return ['record_types', 'weld', 'fields', 'welders'].reduce<unknown>(at, document)
}

describe('a project installed with an earlier version of the packages', () => {
  it('has what was published, and today there are other versions', () => {
    const lock = parseCatalogLock(
      readFileSync(join(DEFAULT_PACKAGES_DIR, CATALOG_LOCK_FILE), 'utf8'),
    )
    for (const id of ALL) {
      expect(earlier.byId.get(id)?.sha256, id).toBe(lockedDigest(lock, id, EARLIER))
      expect(versionOf(today, id), id).not.toBe(EARLIER)
    }
  })

  it('opens as it was installed, and there is no way to raise it', async () => {
    const own = await oldProject()
    expect(await versionsOf(own)).toEqual(all(() => EARLIER))
    const again = await postInstall(now, own.user, own.projectId, ALL)
    expect(again.status).toBe(409)
    expect(await again.json()).toEqual(failure('already_installed'))
    const [document, ...more] = await documents(own)
    expect(more).toEqual([])
    expect(welders(document)).toMatchObject({ many: true, max: 4 })
    expect(welders(document)).not.toHaveProperty('slots')
    // nor do its tabs say what they are for: the packages said it later
    const { page } = personOf(now, own.user)
    const { menu } = await dataOf(page.project(own.projectId))
    const tabs = menu?.modules.flatMap(({ views }) => views) ?? []
    expect(tabs.length).toBeGreaterThan(40)
    expect(tabs.filter(({ description }) => description !== null)).toEqual([])
    // the page of the roles too
    const { roles, outdated } = await dataOf(page.projectRoles(own.projectId))
    expect(roles).toHaveLength(11)
    // which says beforehand that nothing can be changed there
    expect(outdated).toBe(true)
  })

  it('reaches what it reached: the narrow roles less than today, the inspection company everything', async () => {
    const [document] = await documents(await oldProject())
    const compiled = compileAccess(document as JsonObject)
    expect(compiled.problems).toEqual([])
    const reach = (role: string, type: string): unknown =>
      effectiveAccess(compiled, {
        ...{ accountOwner: false, isMember: true, roleKeys: [role], partyId: 'p', people: null },
      }).record(type, 'read')?.permits[0]?.reach
    expect(reach('third_party', 'weld')).toBe('all')
    expect(reach('subcon_quality', 'weld')).toEqual([{ kind: 'owner' }])
    // read by the role, opened by nothing
    expect(reach('subcon_quality', 'tp_document')).toBeUndefined()
    // the quality engineer opens isometrics and spools since piping 1.5.2: here nothing changed
    const opens = (of: ReturnType<typeof compileAccess>): readonly boolean[] =>
      ['isometric', 'spool'].map(
        (type) =>
          effectiveAccess(of, {
            ...{ accountOwner: false, isMember: true, roleKeys: ['qc_engineer'], partyId: 'p' },
            people: null,
          }).record(type, 'create') !== null,
      )
    expect(opens(compiled)).toEqual([false, false])
    const own = await ownedProject(now)
    await installed(now, own, ALL)
    const [current] = await documents(own)
    expect(opens(compileAccess(current as JsonObject))).toEqual([true, true])
  })

  it('keeps its roles: any change is refused, whatever it is about, and nothing is written', async () => {
    const own = await oldProject()
    const { page } = personOf(now, own.user)
    const label = { tr: 'Saha inspektörü', en: 'Site inspector' }
    for (const change of [
      { kind: 'rename', role: 'qc_inspector', label },
      { kind: 'copy', from: 'read_only', label },
      { kind: 'remove', role: 'read_only' },
    ] as const) {
      const told = await refusalOf(agreed(page, own.projectId, change))
      expect(told.code, change.kind).toBe('definition_outdated')
      // the problems of the definition are not theirs who asked: none of them is told
      expect(told.roleRefusal).toBeUndefined()
    }
    const [document] = await documents(own)
    const broken = validateDefinition(document as JsonObject).map(({ code }) => code)
    expect(new Set(broken)).toEqual(new Set(['role_scope_undefined']))
    expect(await documents(own)).toHaveLength(1)
  })

  it('keeps its tables: the panel says so when it opens, and a column is refused', async () => {
    const own = await oldProject()
    const { design, send, body } = designer(now, own, own)
    expect(dataIn(await design())).toMatchObject({ isOutdated: true, undo: null })
    for (const confirmed of [false, true])
      expect(codeIn(await send(await body(PAINT, { confirmed })))).toBe('409 definition_outdated')
    expect(await documents(own)).toHaveLength(1)
  })

  it('has its installation undone, and is installed again with the versions of today', async () => {
    const own = await oldProject()
    await reverted(now, own, own.installId)
    expect((await viewProject(now, own.user, own.projectId)).project.setupPending).toBe(true)
    await installed(now, own, ALL)
    expect(await versionsOf(own)).toEqual(all((id) => versionOf(today, id)))
    const [first, second] = await documents(own)
    expect(welders(first)).not.toHaveProperty('slots')
    expect(welders(second)).toMatchObject({ many: true, max: 4, slots: true })
    expect(validateDefinition(second as JsonObject)).toEqual([])
  })
})

describe('a project installed today', () => {
  it('is not told so, and a mistake in a role is still named as what it is', async () => {
    const own = await ownedProject(now)
    await installed(now, own, ALL)
    const { page } = personOf(now, own.user)
    const { roles, outdated } = await dataOf(page.projectRoles(own.projectId))
    expect(outdated).toBe(false)
    const role = roles.find(({ id }) => id === 'subcon_quality')
    if (role === undefined) throw new Error('no such role')
    // a register that names no company, for a role that sees its own records alone
    const records = { ...role.grants.records, consumable: ['read' as const] }
    const told = await refusalOf(
      agreed(page, own.projectId, {
        ...{ kind: 'grants', role: role.id, grants: { ...role.grants, records } },
      }),
    )
    expect(told.code).toBe('role_rejected')
    expect(told.roleRefusal?.rejections).toMatchObject([
      { code: 'role_scope_undefined', where: 'roles.subcon_quality.records.consumable' },
    ])
  })
})

describe('a server with those packages', () => {
  it('does not start: the narrow roles do not say what they reach', () => {
    expect(() => checkCatalog(packagesDeps(earlier))).toThrow(
      /role_scope_undefined roles\.subcon_quality/,
    )
  })
})
