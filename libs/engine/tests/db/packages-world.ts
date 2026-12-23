/**
 * The ready packages on made-up records, for the tests of what each role of theirs is given. Every value of a record
 * names the record and the field it is of, so one that reaches somebody who may not see it is recognized wherever it
 * turns up. A project is made anew for every test.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach } from 'vitest'
import type { ScopedDb } from '@qualitek/db/query'
import { compileAccess, effectiveAccess } from '../../src/index.ts'
import type { ProjectedRecord } from '../../src/access/project.ts'
import type { Access, CompiledAccess, LinkCell } from '../../src/index.ts'
import { person, readRealDefinition } from '../support.ts'
import { readRecords } from './reader.ts'
import { assignment, openTestDatabase, record } from './world.ts'
import type { TestAssignment, TestDatabase, TestLink, TestRecord, World } from './world.ts'

/** The parties of every test: two main contractors, three subcontractors, two NDT companies, an inspection company. */
export const PARTIES = {
  MAIN: 'main_contractor',
  MAIN2: 'main_contractor',
  A: 'subcontractor',
  B: 'subcontractor',
  C: 'subcontractor',
  NDT: 'third_party',
  NDT2: 'third_party',
  INSPECTOR: 'third_party',
} as const
export type PartyName = keyof typeof PARTIES
const NAMES = Object.keys(PARTIES) as PartyName[]

/** The packages as they are, and with the files of mixed reports and packages closed (access_example.json). */
export const READY = compileAccess(readRealDefinition())
export const STRICT = compileAccess(readRealDefinition({ example: true }))

export interface Parties {
  readonly party?: PartyName
  readonly second?: PartyName
  readonly created?: PartyName
}

export interface PackagesWorld {
  readonly idOf: (name: PartyName) => string
  readonly as: (role: string, name: PartyName | null, compiled?: CompiledAccess) => Access
  readonly withRoles: (roles: readonly string[], name: PartyName) => Access
  /** A record whose fields all carry a mark of their own; opened by the main contractor unless it says otherwise. */
  readonly made: (type: string, key: string, parties?: Parties) => TestRecord
  readonly add: (
    records: readonly TestRecord[],
    links?: readonly TestLink[],
    assignments?: readonly TestAssignment[],
  ) => Promise<void>
  readonly run: (text: string, values: readonly unknown[]) => Promise<unknown>
  readonly inScope: <T>(work: (tx: ScopedDb, world: World) => Promise<T>) => Promise<T>
  readonly world: () => World
  readonly read: (who: Access, type: string) => Promise<readonly ProjectedRecord[]>
  readonly keys: (who: Access, type: string) => Promise<string[]>
  readonly one: (who: Access, type: string, key: string) => Promise<ProjectedRecord>
  /** Everything the person is given of any type, as text. */
  readonly everything: (who: Access) => Promise<string>
  readonly give: (...work: readonly (readonly [TestRecord, PartyName])[]) => Promise<void>
  readonly end: (r: TestRecord, name: PartyName) => Promise<unknown>
  readonly remove: (r: TestRecord) => Promise<unknown>
  readonly unlink: (from: TestRecord, to: TestRecord) => Promise<unknown>
  readonly toParty: (
    r: TestRecord,
    name: PartyName | null,
    column?: 'party_id' | 'second_party_id',
  ) => Promise<unknown>
}

export const cell = (r: ProjectedRecord, field: string): LinkCell => r.values[field] as LinkCell
export const keysIn = (r: ProjectedRecord, field: string): string[] =>
  cell(r, field).items.map(({ key }) => key.slice(1, -1))

/** Opens the database of a test file and makes a project for each of its tests. */
export function packagesWorld(): PackagesWorld {
  let db: TestDatabase
  let world: World
  /** An id belongs to one project. */
  let ids: ReadonlyMap<string, string>
  beforeAll(async () => {
    db = await openTestDatabase()
  })
  afterAll(() => db.close())
  beforeEach(async () => {
    ids = new Map(NAMES.map((name) => [name, randomUUID()]))
    world = await db.project(NAMES.map((name) => ({ id: idOf(name), kind: PARTIES[name] })))
  })

  const idOf = (name: PartyName): string => ids.get(name) ?? ''
  const run = (text: string, values: readonly unknown[]): Promise<unknown> =>
    db.owner.query(text, [...values])
  const read = (who: Access, type: string): Promise<readonly ProjectedRecord[]> =>
    db.inScope(world, (tx) => readRecords(tx, world, who, type))
  const add: PackagesWorld['add'] = (records, links = [], assignments = []) =>
    db.add(world, records, links, assignments)

  return {
    idOf,
    run,
    read,
    add,
    world: () => world,
    inScope: (work) => db.inScope(world, (tx) => work(tx, world)),
    as: (role, name, compiled = READY) =>
      effectiveAccess(compiled, person([role], { partyId: name === null ? null : idOf(name) })),
    withRoles: (roles, name) => effectiveAccess(READY, person(roles, { partyId: idOf(name) })),
    made: (type, key, { party, second, created = 'MAIN' } = {}) => {
      const fields = [...(READY.types.get(type)?.fields ?? [])]
      const plain = fields.filter(([, { kind }]) => kind === 'value')
      return record(type, {
        key: `<${key}>`,
        data: Object.fromEntries(plain.map(([name]) => [name, `<${key}:${name}>`])),
        party: party === undefined ? null : idOf(party),
        second: second === undefined ? null : idOf(second),
        created: idOf(created),
      })
    },
    keys: async (who, type) => (await read(who, type)).map(({ key }) => key.slice(1, -1)),
    one: async (who, type, key) => {
      const found = (await read(who, type)).find((r) => r.key === `<${key}>`)
      if (found === undefined) throw new Error(`${key} is not seen`)
      return found
    },
    everything: async (who) => {
      const all: unknown[] = []
      for (const type of READY.types.keys()) all.push(await read(who, type))
      return JSON.stringify(all)
    },
    give: (...work) =>
      add(
        [],
        [],
        work.map(([r, name]) => assignment(r, idOf(name))),
      ),
    end: (r, name) =>
      run(
        `update record_assignment set deleted_at = now(), deleted_by = $3
          where record_id = $1 and party_id = $2 and deleted_at is null`,
        [r.id, idOf(name), world.userId],
      ),
    remove: (r) =>
      run('update record set deleted_at = now(), deleted_by = $2 where id = $1', [
        r.id,
        world.userId,
      ]),
    unlink: (from, to) =>
      run(
        'update record_link set deleted_at = now(), deleted_by = $3 where from_id = $1 and to_id = $2',
        [from.id, to.id, world.userId],
      ),
    toParty: (r, name, column = 'party_id') =>
      run(`update record set ${column} = $2 where id = $1`, [
        r.id,
        name === null ? null : idOf(name),
      ]),
  }
}
