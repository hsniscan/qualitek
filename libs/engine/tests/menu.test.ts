// The menu of a project (decision 0017 §6) on a made-up definition: which modules and tabs a person gets, in which
// order, and what is never named. The rule of each kind of view is in menu-views.test.ts, the ready roles in
// ready-roles-menu.test.ts.
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { compileAccess, effectiveAccess, menuOf } from '../src/index.ts'
import type { AccessPerson, Menu } from '../src/index.ts'
import { change, DEFINITION, person, readRealDefinition, role } from './support.ts'

const label = (text: string): object => ({ tr: `${text} tr`, en: `${text} en` })
const view = (module: string, type: string, more: object): object => ({
  ...{ type, module, label: label(`view of ${module}`) },
  ...more,
})
const grid = (module: string, type: string): object =>
  view(module, 'grid', { record_type: type, columns: ['id'] })
const pack = (id: string, kind: string): FixtureOp => ({
  at: ['project', 'packages', id],
  set: { version: '1.0.0', kind, label: label(id), requires: {} },
})

const moduleOp = (
  id: string,
  inPackage: string,
  order: number | null,
  menu: string[],
): FixtureOp => ({
  at: ['modules', id],
  set: {
    ...{ label: label(id), package: inPackage, requires: [], menu },
    ...(order === null ? {} : { order }),
  },
})

/** Two lines of work (base, extra) and a shared package; the modules are written out of order. */
const PROJECT = change(
  DEFINITION,
  pack('common', 'shared'),
  { at: ['modules'], set: {} },
  moduleOp('zebra', 'common', 1, ['doc_grid_z']),
  moduleOp('aside', 'common', null, ['doc_grid_a']),
  moduleOp('site', 'extra', 1, ['spot_grid']),
  moduleOp('papers', 'base', 2, ['doc_grid', 'proof_grid']),
  moduleOp('jobs', 'base', 1, ['job_queue', 'job_grid']),
  { at: ['views', 'doc_grid_z'], set: grid('zebra', 'doc') },
  { at: ['views', 'doc_grid_a'], set: grid('aside', 'doc') },
  { at: ['views', 'spot_grid'], set: grid('site', 'spot') },
  { at: ['views', 'doc_grid'], set: grid('papers', 'doc') },
  { at: ['views', 'proof_grid'], set: grid('papers', 'proof') },
  { at: ['views', 'job_grid'], set: grid('jobs', 'job') },
  {
    at: ['views', 'job_queue'],
    set: view('jobs', 'queue', { workflow: 'job_flow', step: 'open' }),
  },
  {
    at: ['roles', 'everything'],
    set: role({
      modules: ['jobs', 'papers', 'site', 'zebra', 'aside'],
      records: { job: ['read'], doc: ['read'], proof: ['read'], spot: ['read'] },
    }),
  },
  { at: ['roles', 'on_site'], set: role({ modules: ['site'], records: { spot: ['read'] } }) },
  // has the module papers and reads nothing its tabs show
  {
    at: ['roles', 'locked_out'],
    set: role({ modules: ['papers', 'site'], records: { spot: ['read'] } }),
  },
  // reads the documents and has no module for them
  { at: ['roles', 'reader'], set: role({ modules: [], records: { doc: ['read'] } }) },
)
const COMPILED = compileAccess(PROJECT)
const ORDER = ['base', 'extra', 'common']
const OWNER = { accountOwner: true, isMember: false, partyId: null }

const menuIn = (definition: JsonObject, order = ORDER): Menu =>
  menuOf(effectiveAccess(compileAccess(definition), person([], OWNER)), order)
const menu = (roles: readonly string[], more: Partial<AccessPerson> = {}, order = ORDER): Menu =>
  menuOf(effectiveAccess(COMPILED, person(roles, more)), order)
const ids = (all: readonly { readonly id: string }[]): string[] => all.map(({ id }) => id)

describe('what a tab is for', () => {
  const told = (description: unknown): unknown => {
    const { modules } = menuIn(
      change(PROJECT, { at: ['views', 'spot_grid', 'description'], set: description }),
    )
    return modules.flatMap(({ views }) => views).find(({ id }) => id === 'spot_grid')
  }

  it('comes with it as the definition says', () => {
    expect(told(label('where work goes on'))).toMatchObject({
      description: label('where work goes on'),
    })
  })

  // a project installed before the packages said it, or a text the page could not read: the tab stays
  it.each([[null], [{}], ['text'], [{ tr: 'x', en: null }]])('%j is none', (written) => {
    expect(told(written)).toMatchObject({ id: 'spot_grid', description: null })
  })

  it('is not told of a tab that is closed', () => {
    const secret = label('of the closed tab')
    const compiled = compileAccess(
      change(PROJECT, { at: ['views', 'proof_grid', 'description'], set: secret }),
    )
    const shown = (roles: readonly string[]): string =>
      JSON.stringify(menuOf(effectiveAccess(compiled, person(roles)), ORDER))
    expect(shown(['everything'])).toContain('of the closed tab')
    // the module is among theirs, the records of the tab are not
    expect(shown(['locked_out'])).not.toContain('of the closed tab')
  })
})

describe('the menu', () => {
  it('has every module with its tabs, in the order of the menu, whole', () => {
    expect(COMPILED.problems).toEqual([])
    expect(menu([], OWNER)).toEqual({
      disciplines: [
        { id: 'base', label: { tr: 'base', en: 'base' } },
        { id: 'extra', label: { tr: 'extra', en: 'extra' } },
      ],
      modules: [
        {
          ...{ id: 'jobs', discipline: 'base', label: label('jobs') },
          views: [
            { id: 'job_queue', type: 'queue', label: label('view of jobs'), description: null },
            { id: 'job_grid', type: 'grid', label: label('view of jobs'), description: null },
          ],
        },
        {
          ...{ id: 'site', discipline: 'extra', label: label('site') },
          views: [
            { id: 'spot_grid', type: 'grid', label: label('view of site'), description: null },
          ],
        },
        {
          ...{ id: 'zebra', discipline: null, label: label('zebra') },
          views: [
            { id: 'doc_grid_z', type: 'grid', label: label('view of zebra'), description: null },
          ],
        },
        {
          ...{ id: 'papers', discipline: 'base', label: label('papers') },
          views: [
            { id: 'doc_grid', type: 'grid', label: label('view of papers'), description: null },
            { id: 'proof_grid', type: 'grid', label: label('view of papers'), description: null },
          ],
        },
        {
          ...{ id: 'aside', discipline: null, label: label('aside') },
          views: [
            { id: 'doc_grid_a', type: 'grid', label: label('view of aside'), description: null },
          ],
        },
      ],
    })
    expect(menu(['everything'])).toEqual(menu([], OWNER))
  })

  it('puts a module without an order last, and those of one order by id', () => {
    expect(ids(menu([], OWNER).modules)).toEqual(['jobs', 'site', 'zebra', 'papers', 'aside'])
    // 0 is an order
    const first = change(PROJECT, { at: ['modules', 'aside', 'order'], set: 0 })
    expect(ids(menuIn(first).modules)[0]).toBe('aside')
    // two without one
    const both = change(PROJECT, { at: ['modules', 'jobs', 'order'], remove: true })
    expect(ids(menuIn(both).modules).slice(-2)).toEqual(['aside', 'jobs'])
  })

  it('takes the order of the lines of work from the caller; one not listed goes last, by id', () => {
    const lines = (order: string[]): string[] => ids(menu([], OWNER, order).disciplines)
    expect(lines(['extra', 'common', 'base'])).toEqual(['extra', 'base'])
    expect(lines(['extra'])).toEqual(['extra', 'base'])
    expect(lines([])).toEqual(['base', 'extra'])
  })

  it('names a line of work only when a module of it is open', () => {
    const shown = menu(['on_site'])
    expect(ids(shown.disciplines)).toEqual(['extra'])
    expect(ids(shown.modules)).toEqual(['site'])
  })

  it('a project without a line of work: only shared modules', () => {
    const shown = menuIn(change(PROJECT, pack('base', 'shared'), pack('extra', 'shared')))
    expect(shown.disciplines).toEqual([])
    expect(shown.modules.map(({ discipline }) => discipline)).toEqual(Array(5).fill(null))
  })

  it('a module of a package that is not listed stands among the shared ones', () => {
    const shown = menuIn(change(PROJECT, { at: ['modules', 'site', 'package'], set: 'gone' }))
    expect(shown.modules.find(({ id }) => id === 'site')?.discipline).toBeNull()
    expect(ids(shown.disciplines)).toEqual(['base'])
  })

  it('leaves out a module without an open tab, and then its line of work', () => {
    const shown = menu(['locked_out'])
    expect(ids(shown.modules)).toEqual(['site'])
    expect(ids(shown.disciplines)).toEqual(['extra'])
    // one role gives the module, the other the records: together they open nothing (decision 0014 §2)
    expect(ids(menu(['locked_out', 'reader']).modules)).toEqual(['site'])
    // without a menu at all
    const bare = menuIn(change(PROJECT, { at: ['modules', 'site', 'menu'], set: [] }))
    expect(ids(bare.modules)).not.toContain('site')
  })

  it.each([null, {}, 'Site', { tr: 'x', en: 1 }])(
    'leaves out a module whose name is %j, and tells it',
    (name) => {
      const compiled = compileAccess(
        change(PROJECT, { at: ['modules', 'site', 'label'], set: name }),
      )
      const shown = menuOf(effectiveAccess(compiled, person([], OWNER)), ORDER)
      expect(ids(shown.modules)).toEqual(['jobs', 'zebra', 'papers', 'aside'])
      expect(ids(shown.disciplines)).toEqual(['base'])
      expect(compiled.problems).toEqual([
        { kind: 'module_unresolved', module: 'site', reason: 'no_name' },
      ])
    },
  )

  it.each<[string, readonly string[], Partial<AccessPerson>]>([
    ['a member without a role', [], {}],
    ['a role that is gone', ['gone'], {}],
    ['a role of another side without its party', ['sub'], { partyId: null }],
    ['the roles of an ended membership', ['everything'], { isMember: false }],
  ])('is empty for %s', (_name, roles, more) => {
    expect(menu(roles, more)).toEqual({ disciplines: [], modules: [] })
  })

  it('carries only what the menu needs', () => {
    const [first] = menu([], OWNER).modules
    expect(Object.keys(first ?? {}).sort()).toEqual(['discipline', 'id', 'label', 'views'])
    expect(Object.keys(first?.views[0] ?? {}).sort()).toEqual([
      ...['description', 'id', 'label', 'type'],
    ])
  })
})

describe('what is closed', () => {
  /** The real packages with every module, view and package, and what a view is for, named so that it is found again. */
  const REAL = readRealDefinition()
  const named = (part: string, ...path: string[]): FixtureOp[] => {
    const all = path.reduce<unknown>((at, key) => (at as Record<string, unknown>)[key], REAL)
    return Object.keys(all as object).map((id) => ({
      at: [...path, id, 'label'],
      set: { tr: `<${part}:${id}>`, en: `<${part}:${id}>` },
    }))
  }
  const marked = change(
    REAL,
    ...named('module', 'modules'),
    ...named('view', 'views'),
    ...named('package', 'project', 'packages'),
    ...named('view', 'views').map(({ at, ...told }) => ({
      ...{ at: [...at.slice(0, -1), 'description'] },
      ...told,
    })),
  )
  const compiled = compileAccess(marked)
  const modules = marked['modules'] as Record<string, { readonly menu: readonly string[] }>
  const views = Object.keys(marked['views'] as object)
  const roles = Object.keys(marked['roles'] as object)
  /** To these no module is closed. */
  const WHOLE = [
    ...['project_manager', 'qc_engineer', 'welding_engineer', 'construction_engineer'],
    ...['client_qc', 'read_only'],
  ]

  it.each<[string, readonly string[]]>([
    ['no role', []],
    ...roles.map((r): [string, string[]] => [r, [r]]),
  ])('is not named, neither by its id nor by its name: %s', (_name, roleKeys) => {
    const access = effectiveAccess(compiled, person(roleKeys))
    const shown = menuOf(access, [])
    const text = JSON.stringify(shown)
    const open = new Set(shown.modules.flatMap((m) => ids(m.views)))
    const closedModules = Object.keys(modules).filter((id) => !access.modules.has(id))
    const closedViews = views.filter((id) => !open.has(id))
    expect(closedModules.length === 0, 'whole').toBe(roleKeys.some((r) => WHOLE.includes(r)))
    for (const id of closedModules) {
      expect(text).not.toContain(`<module:${id}>`)
      expect(text).not.toContain(`"${id}"`)
      expect(modules[id]?.menu.filter((v) => open.has(v))).toEqual([])
    }
    for (const id of closedViews) {
      expect(text).not.toContain(`<view:${id}>`)
      expect(text).not.toContain(`"${id}"`)
    }
    // a shared package is no line of work
    expect(text).not.toContain('<package:core>')
    expect(text.includes('<package:piping>')).toBe(
      shown.modules.some(({ discipline }) => discipline === 'piping'),
    )
  })
})
