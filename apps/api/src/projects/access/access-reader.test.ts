// What is kept of a definition and what is written about it (decision 0014 §11, "Önbellek").
import { describe, expect, it } from 'vitest'
import { compileAccess, type CompiledAccess } from '@qualitek/engine'
import type { JsonObject } from '@qualitek/definition'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { call, captureLogger } from '../../test-support/fakes.ts'
import {
  ACCOUNT,
  AT,
  COOKIE,
  inProject,
  peopleFixture,
  PROJECT as PAGE_PROJECT,
} from '../../test-support/people.ts'
import {
  SAMPLE_AREA,
  SAMPLE_ROLES,
  SAMPLE_TYPE,
  sampleDefinition,
  sampleRole,
} from '../../test-support/sample-definition.ts'
import { scriptedDb } from '../../test-support/scripted-db.ts'
import {
  COMPILED_LIMIT,
  createAccessReader,
  LOGGED_PROBLEMS,
  WARNED_LIMIT,
} from './access-reader.ts'

const id = (n: number): string => `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}`
const [V1, V2, PROJECT, OTHER_PROJECT, USER] = [1, 2, 3, 4, 5].map(id) as [
  string,
  string,
  string,
  string,
  string,
]

const scopeOf = (over: Partial<ProjectScope> = {}): ProjectScope => ({
  userId: USER,
  accountId: USER,
  projectId: PROJECT,
  accountRole: null,
  isMember: true,
  roleKeys: ['sample_viewer'],
  partyId: null,
  projectStatus: 'active',
  hasDefinition: true,
  definitionVersionId: V1,
  ...over,
})

interface Fixture {
  readonly read: ReturnType<typeof createAccessReader>['read']
  readonly models: ReturnType<typeof createAccessReader>['models']
  readonly tx: ScopedDb
  readonly parameters: readonly (readonly unknown[])[]
  readonly compiled: readonly JsonObject[]
  readonly lines: () => readonly Readonly<Record<string, unknown>>[]
  readonly text: () => string
}

function fixture(document: unknown = sampleDefinition(), limit?: number): Fixture {
  const { tx, parameters } = scriptedDb([
    { when: /^select document from definition_version/, rows: [{ document }] },
  ])
  const compiled: JsonObject[] = []
  const compile = (definition: JsonObject): CompiledAccess => {
    compiled.push(definition)
    return compileAccess(definition)
  }
  const log = captureLogger()
  const { read, models } = createAccessReader({
    logger: log.logger,
    compile,
    ...(limit === undefined ? {} : { limit }),
  })
  const lines = (): readonly Record<string, unknown>[] =>
    log.lines.map((line) => JSON.parse(line) as Record<string, unknown>)
  return { read, models, tx, parameters, compiled, lines, text: log.text }
}

describe('the rights come from the scope', () => {
  it('roles, party and ownership decide', async () => {
    const { read, tx } = fixture()
    const viewer = await read(tx, scopeOf())
    expect(viewer?.definition).toBe('view')
    expect(viewer?.record(SAMPLE_TYPE, 'create')).not.toBeNull()
    expect(viewer?.people).toBeNull()

    const none = await read(tx, scopeOf({ roleKeys: [] }))
    expect(none?.record(SAMPLE_TYPE, 'read')).toBeNull()
    const ended = await read(tx, scopeOf({ isMember: false }))
    expect(ended?.record(SAMPLE_TYPE, 'read')).toBeNull()

    const party = id(9)
    const worker = await read(tx, scopeOf({ roleKeys: ['sample_worker'], partyId: party }))
    expect(worker?.record(SAMPLE_TYPE, 'read')?.permits).toMatchObject([{ partyId: party }])

    const owner = await read(tx, scopeOf({ accountRole: 'owner', isMember: false }))
    expect(owner).toMatchObject({ definition: 'edit', manageRoles: true })
    // Another role of the account gives nothing (decision 0014 §2).
    const other = await read(tx, scopeOf({ accountRole: 'project_manager', roleKeys: [] }))
    expect(other).toMatchObject({ definition: 'none', manageRoles: false })
  })

  it('a project without a definition: null, and nothing is read', async () => {
    const { read, tx, parameters } = fixture()
    const scope = scopeOf({ hasDefinition: false, definitionVersionId: null, accountRole: 'owner' })
    expect(await read(tx, scope)).toBeNull()
    expect(parameters).toEqual([])
  })
})

describe('what is kept', () => {
  it('a version is read and compiled once, whoever asks', async () => {
    const { read, tx, parameters, compiled } = fixture()
    await read(tx, scopeOf())
    await read(tx, scopeOf({ roleKeys: [] }))
    expect(compiled).toHaveLength(1)
    expect(parameters).toEqual([[PROJECT, V1]])
  })

  it('it is kept by the version: another version of the same project is another definition', async () => {
    const { read, tx, parameters } = fixture()
    await read(tx, scopeOf())
    await read(tx, scopeOf({ definitionVersionId: V2 }))
    await read(tx, scopeOf({ projectId: OTHER_PROJECT, definitionVersionId: id(6) }))
    await read(tx, scopeOf())
    expect(parameters).toEqual([
      [PROJECT, V1],
      [PROJECT, V2],
      [OTHER_PROJECT, id(6)],
    ])
  })

  it('at most fifty, unless told otherwise', async () => {
    expect(COMPILED_LIMIT).toBe(50)
    const { read, tx, parameters } = fixture()
    const versions = Array.from({ length: COMPILED_LIMIT + 1 }, (_v, i) => id(100 + i))
    for (const definitionVersionId of versions) await read(tx, scopeOf({ definitionVersionId }))
    // The second is still there; the first had to go for the last.
    await read(tx, scopeOf({ definitionVersionId: id(101) }))
    expect(parameters).toHaveLength(COMPILED_LIMIT + 1)
    await read(tx, scopeOf({ definitionVersionId: id(100) }))
    expect(parameters).toHaveLength(COMPILED_LIMIT + 2)
  })

  it('the one used longest ago goes', async () => {
    const { read, tx, parameters } = fixture(sampleDefinition(), 2)
    const readVersion = (n: number): Promise<unknown> =>
      read(tx, scopeOf({ definitionVersionId: id(n) }))
    await readVersion(1)
    await readVersion(2)
    await readVersion(1)
    await readVersion(3)
    expect(parameters).toHaveLength(3)
    await readVersion(1)
    await readVersion(3)
    expect(parameters).toHaveLength(3)
    await readVersion(2)
    expect(parameters.map(([, version]) => version)).toEqual([1, 2, 3, 2].map(id))
  })

  it('the application keeps it from one request to the next', async () => {
    const project = {
      ...{ id: PAGE_PROJECT, account_id: ACCOUNT, name: 'Proje Bir', code: null, timezone: 'UTC' },
      ...{ status: 'active', current_definition_id: null, created_at: AT, packages: null },
      ...{ installs: 0, install_id: null, install_created_at: null },
    }
    const f = peopleFixture({ answers: [{ when: /from "project"/, rows: [project] }] })
    const open = async (): Promise<unknown> =>
      (await call(f.app, inProject(''), { cookie: COOKIE })).json()
    for (const answer of [await open(), await open()]) {
      expect(answer).toMatchObject({ data: { access: { permissions: {} } } })
    }
    const reads = f.statements.filter((s) => s.startsWith('select document from'))
    expect(reads).toHaveLength(1)
  })

  it('two requests that read it at the same time compile it once', async () => {
    const { read, tx, compiled } = fixture()
    await Promise.all([read(tx, scopeOf()), read(tx, scopeOf())])
    expect(compiled).toHaveLength(1)
  })

  it.each([
    ['no row', undefined],
    ['a document that is no object', []],
  ])('%s: refused, and not kept', async (_name, document) => {
    const rows = document === undefined ? [] : [{ document }]
    const { tx, statements } = scriptedDb([{ when: /definition_version/, rows }])
    const { read } = createAccessReader({ logger: captureLogger().logger })
    await expect(read(tx, scopeOf())).rejects.toThrow('definition_version returned')
    await expect(read(tx, scopeOf())).rejects.toThrow('definition_version returned')
    expect(statements).toHaveLength(2)
  })
})

describe('the record types of the version', () => {
  it('are kept beside the rights and given for them', async () => {
    const { read, models, tx, parameters } = fixture()
    const [one, other] = [await read(tx, scopeOf()), await read(tx, scopeOf({ roleKeys: [] }))]
    if (one === null || other === null) throw new Error('no rights')
    expect(models(one).types.get(SAMPLE_TYPE)).toMatchObject({ id: SAMPLE_TYPE, ready: true })
    // the same object for everybody who works with the version
    expect(models(other)).toBe(models(one))
    const next = await read(tx, scopeOf({ definitionVersionId: V2 }))
    expect(next && models(next)).not.toBe(models(one))
    expect(parameters).toHaveLength(2)
  })

  it('stay with rights that are still in use when the version is forgotten', async () => {
    const { read, models, tx } = fixture(sampleDefinition(), 1)
    const first = await read(tx, scopeOf())
    await read(tx, scopeOf({ definitionVersionId: V2 }))
    expect(first && models(first).types.has(SAMPLE_TYPE)).toBe(true)
  })

  it('are never those of rights another reader worked out', async () => {
    const [mine, theirs] = [fixture(), fixture()]
    const rights = await theirs.read(theirs.tx, scopeOf())
    if (rights === null) throw new Error('no rights')
    expect(() => mine.models(rights)).toThrow('not worked out here')
  })

  it('that cannot be written: one error for the version, with ids and the reason', async () => {
    const definition = sampleDefinition()
    const types = definition['record_types'] as Record<string, { fields: object }>
    const sample = types[SAMPLE_TYPE] ?? { fields: {} }
    const odd = { type: 'text', pattern: '(', label: { tr: 'Gizli Ad', en: 'x' } }
    const { read, tx, lines, text } = fixture({
      ...definition,
      record_types: {
        ...types,
        [SAMPLE_TYPE]: { ...sample, fields: { ...sample.fields, odd } },
      },
    })
    await read(tx, scopeOf())
    await read(tx, scopeOf())
    expect(lines()).toMatchObject([
      {
        ...{ level: 'error', message: 'record types that are not as they should be' },
        ...{ projectId: PROJECT, definitionVersionId: V1, count: 1 },
        problems: [{ type: SAMPLE_TYPE, path: 'odd', reason: 'pattern' }],
      },
    ])
    expect(text()).not.toContain('Gizli')
  })

  it('and a rule that looks up a table and does not run: once for the version, and the type is written', async () => {
    const lookup = { table: SAMPLE_TYPE, match: ['x'] }
    const rule = {
      id: 'rates',
      label: { tr: 'Gizli Ad', en: 'x' },
      record_type: SAMPLE_TYPE,
      lookup,
    }
    const { read, models, tx, lines, text } = fixture({ ...sampleDefinition(), rules: [rule] })
    const rights = await read(tx, scopeOf())
    await read(tx, scopeOf())
    expect(lines()).toMatchObject([
      {
        ...{ level: 'error', message: 'rules that look up a table and do not run', count: 1 },
        problems: [{ type: SAMPLE_TYPE, rule: 'rates', reason: 'table' }],
      },
    ])
    expect(text()).not.toContain('Gizli')
    expect(rights && models(rights).types.get(SAMPLE_TYPE)?.ready).toBe(true)
  })
})

describe('what is written', () => {
  it('a definition without a fault and roles that count: nothing', async () => {
    const { read, tx, lines } = fixture()
    await read(tx, scopeOf())
    expect(lines()).toEqual([])
  })

  const BROKEN = {
    ...SAMPLE_ROLES,
    broken: sampleRole({ party_scope: 'some' }),
    lost: sampleRole({ hidden_fields: { [SAMPLE_TYPE]: ['no_such_field'] } }),
  }

  it('a fault in the definition: one error when it is compiled, with ids', async () => {
    const { read, tx, lines } = fixture(sampleDefinition(BROKEN))
    await read(tx, scopeOf())
    await read(tx, scopeOf())
    expect(lines()).toEqual([
      {
        time: expect.any(String) as string,
        level: 'error',
        message: 'definition gives less than it says',
        projectId: PROJECT,
        definitionVersionId: V1,
        count: 2,
        problems: [
          { kind: 'role_broken', role: 'broken', reason: 'party_scope' },
          {
            kind: 'role_broken',
            role: 'lost',
            reason: `hidden_fields.${SAMPLE_TYPE}: no_such_field`,
          },
        ],
      },
    ])
  })

  it('a tab nobody can get is such a fault: which one and why, once', async () => {
    const definition = sampleDefinition()
    const NAME = { tr: 'Gizli Ad', en: 'Secret name' }
    const modules = { [SAMPLE_AREA]: { menu: ['no_view', 'odd_view'], label: NAME, order: 1 } }
    const views = { odd_view: { type: 'Bir Yazı', module: SAMPLE_AREA, label: NAME } }
    const { read, tx, lines } = fixture({ ...definition, modules, views })
    await read(tx, scopeOf())
    await read(tx, scopeOf({ roleKeys: [] }))
    const about = { kind: 'view_unresolved', module: SAMPLE_AREA }
    expect(lines()).toMatchObject([
      {
        ...{ level: 'error', message: 'definition gives less than it says', count: 2 },
        problems: [
          { ...about, view: 'no_view', reason: 'unknown_view' },
          { ...about, view: 'odd_view', reason: 'unknown_type' },
        ],
      },
    ])
  })

  it('a role of the person that gives nothing: one warning with the reason', async () => {
    const { read, tx, lines } = fixture(sampleDefinition(BROKEN))
    const roleKeys = ['broken', 'gone', 'sample_worker', 'sample_viewer']
    await read(tx, scopeOf({ roleKeys }))
    await read(tx, scopeOf({ roleKeys }))
    const warnings = lines().filter((line) => line['level'] === 'warn')
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatchObject({
      message: 'roles that give nothing',
      userId: USER,
      projectId: PROJECT,
      definitionVersionId: V1,
      roles: [
        { role: 'broken', reason: 'broken' },
        { role: 'gone', reason: 'unknown' },
        { role: 'sample_worker', reason: 'party_missing' },
      ],
    })
  })

  it('another version, person or role is another warning; what was said is not said again', async () => {
    const { read, tx, lines } = fixture()
    await read(tx, scopeOf({ roleKeys: ['gone'] }))
    await read(tx, scopeOf({ roleKeys: ['gone'], definitionVersionId: V2 }))
    await read(tx, scopeOf({ roleKeys: ['gone'], userId: id(8) }))
    await read(tx, scopeOf({ roleKeys: ['gone', 'gone_too'] }))
    await read(tx, scopeOf({ roleKeys: ['gone', 'gone_too'] }))
    const said = lines().map((line) => [
      line['definitionVersionId'],
      line['userId'],
      (line['roles'] as { role: string }[]).map(({ role }) => role),
    ])
    expect(said).toEqual([
      [V1, USER, ['gone']],
      [V2, USER, ['gone']],
      [V1, id(8), ['gone']],
      [V1, USER, ['gone_too']],
    ])
  })

  it('remembers so many warnings and no more', async () => {
    expect(WARNED_LIMIT).toBe(1000)
    const { tx } = fixture()
    const log = captureLogger()
    const { read } = createAccessReader({
      logger: log.logger,
      compile: () => compileAccess(sampleDefinition()),
      warnedLimit: 2,
    })
    for (const role of ['a', 'b', 'c', 'c', 'a']) await read(tx, scopeOf({ roleKeys: [role] }))
    // 'a' was forgotten for 'c'.
    expect(log.lines).toHaveLength(4)
  })

  it('no text that is not an id: not a label, not a value', async () => {
    const secret = 'Gizli Firma: ali@example.test'
    const roles = {
      [secret]: sampleRole({ party_scope: 'some' }),
      noobject: 'gizli-deger',
      lost: sampleRole({ hidden_fields: { [SAMPLE_TYPE]: [secret] } }),
      longer: sampleRole({ hidden_fields: { [SAMPLE_TYPE]: ['x'.repeat(5000)] } }),
    }
    const { read, tx, text, lines } = fixture(sampleDefinition(roles))
    await read(tx, scopeOf({ roleKeys: [secret, 'ORNEK ETIKET'] }))
    for (const word of ['Gizli', 'ali@', 'gizli-deger', 'ORNEK', 'xxxxx', 'Örnek']) {
      expect(text()).not.toContain(word)
    }
    expect(lines()[0]).toMatchObject({
      count: 4,
      problems: expect.arrayContaining([
        { kind: 'role_broken', role: '(not an id)', reason: 'party_scope' },
        { kind: 'role_broken', role: 'noobject', reason: 'not an object' },
        { kind: 'role_broken', role: 'lost', reason: '(not an id)' },
      ]) as unknown,
    })
  })

  it('many faults: the first ones and how many there are', async () => {
    const names = Array.from({ length: LOGGED_PROBLEMS + 5 }, (_v, i) => `role_${String(i)}`)
    const roles = Object.fromEntries(names.map((name) => [name, {}]))
    const { read, tx, lines } = fixture(sampleDefinition(roles))
    await read(tx, scopeOf({ roleKeys: [] }))
    const [line] = lines()
    expect(line?.['count']).toBe(names.length)
    expect(line?.['problems']).toHaveLength(LOGGED_PROBLEMS)
  })
})
