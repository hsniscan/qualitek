/**
 * The made-up definition of the access tests: the fixture packages of tools/fixtures/access_packages.json plus the
 * fields and roles below. No test of a rule uses an id of a real package (rule 1); the ready roles have their own test.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { composeFixture, edited, editedFile } from '@qualitek/definition/testing'
import type { FixtureOp, PackageFiles } from '@qualitek/definition/testing'
import type { JsonObject } from '@qualitek/definition'
import { rowMarks } from '../src/access/row-marks.ts'
import { rowParties } from '../src/access/row-parties.ts'
import { compileAccess, effectiveAccess } from '../src/index.ts'
import type {
  Access,
  AccessPerson,
  PermitMark,
  RecordGrant,
  RecordParties,
  RowMarks,
  WriteAction,
  WriteTarget,
} from '../src/index.ts'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
export const readJson = (...path: string[]): unknown =>
  JSON.parse(readFileSync(join(ROOT, ...path), 'utf8'))

const label = { tr: 'x', en: 'x' }
const field = (type: string, more: object = {}): object => ({ type, label, ...more })

/** A role with every required key; `more` overrides. */
export function role(more: object = {}): object {
  return {
    label,
    party_kind: 'any',
    party_scope: 'all',
    modules: ['jobs', 'papers', 'site'],
    records: {},
    definition: 'none',
    ai_spend: false,
    ...more,
  }
}

const job = (...path: (string | number)[]): (string | number)[] => [
  'record_types',
  'job',
  'fields',
  ...path,
]

const LINK_IN_GROUP = ['record_types', 'job', 'field_groups', 'checks', 'fields', 'by']

/**
 * Gives the link inside the group an extra field. The validator refuses that (nested_container), but a definition
 * installed before the rule is not validated again.
 */
export const EXTRA_IN_GROUP: FixtureOp = {
  at: [...LINK_IN_GROUP, 'through'],
  set: { mark: field('text') },
}

const EXTRA: readonly FixtureOp[] = [
  { at: job('fee'), set: field('number', { editable_by: ['boss'] }) },
  { at: job('frozen'), set: field('text', { editable_by: [] }) },
  { at: job('job_seq'), set: field('sequence', { pattern: 'J-{0000}' }) },
  { at: job('site_code'), set: field('text', { module: 'site' }) },
  // a rollup whose value is a link
  {
    at: ['record_types', 'person', 'fields', 'last_doc'],
    set: field('rollup', { from: 'job.crew', aggregate: 'latest', field: 'doc' }),
  },
  // a link inside a group
  { at: LINK_IN_GROUP, set: field('link', { to: 'person', many: true }) },
  // reads everything; one hidden field, so a dependency that cannot be followed hides
  {
    at: ['roles', 'viewer'],
    set: role({
      records: {
        job: ['read', 'export'],
        call: ['read'],
        sheet: ['read'],
        person: ['read'],
        doc: ['read'],
        spot: ['read'],
      },
      hidden_fields: { job: ['note'] },
    }),
  },
  // reads job without its module: only as the target of a link
  { at: ['roles', 'linker'], set: role({ modules: ['papers'], records: { job: ['read'] } }) },
  // own scope, may open and delete its own jobs and calls
  {
    at: ['roles', 'maker'],
    set: role({
      party_scope: 'own',
      records: {
        job: ['read', 'create', 'update', 'delete', 'assign'],
        call: ['read', 'create', 'update'],
        card: ['read', 'update'],
        doc: ['read', 'update', 'export'],
        sheet: ['read', 'update'],
      },
    }),
  },
  // assigned scope, may open and change what it opened
  {
    at: ['roles', 'auditor'],
    set: role({
      party_scope: 'assigned',
      records: {
        job: ['read', 'create', 'update', 'assign'],
        call: ['read', 'create', 'update'],
        sheet: ['read'],
      },
    }),
  },
]

const packages = (
  readJson('tools', 'fixtures', 'access_packages.json') as { packages: PackageFiles }
).packages

export const change = (from: JsonObject, ...ops: FixtureOp[]): JsonObject =>
  edited(from, ops) as JsonObject

export const DEFINITION = change(composeFixture(packages, ['base', 'extra']), ...EXTRA)

export const US = '00000000-0000-4000-8000-00000000000a'
export const THEM = '00000000-0000-4000-8000-00000000000b'

export function person(
  roleKeys: readonly string[],
  more: Partial<AccessPerson> = {},
): AccessPerson {
  return { accountOwner: false, isMember: true, roleKeys, partyId: US, people: null, ...more }
}

const COMPILED = compileAccess(DEFINITION)

export function as(...roleKeys: string[]): Access {
  return effectiveAccess(COMPILED, person(roleKeys))
}

export const owner = effectiveAccess(
  COMPILED,
  person([], { accountOwner: true, isMember: false, partyId: null, people: 'owner' }),
)

/** Marks as a test writes them: one per permit, before it is said which grant they belong to. */
export type Marks = readonly (PermitMark | undefined)[]

/**
 * The marks of a row for the read grant of a type. A type that cannot be read has no grant and so no rows; the marks of
 * somebody who can stand in for them.
 */
export function readMarks(
  access: Access,
  type: string,
  marks: Marks,
  id: string,
): RowMarks<'read'> {
  const grant = access.record(type, 'read') ?? owner.record('job', 'read')
  if (grant === null) throw new Error('the account owner reads everything')
  return rowMarks(grant, marks, id)
}

/** The grant a write asks for; that of a step is no action of a role. */
export const writeGrant = <A extends WriteAction>(
  access: Access,
  type: string,
  action: A,
): RecordGrant<A> | null =>
  (action === 'step' ? access.step(type) : access.record(type, action)) as RecordGrant<A> | null

/**
 * The record `id` as a write finds it, for the grant of the action. Without the action nothing is asked of its parties;
 * those of somebody who has it stand in for them.
 */
export function writeTarget<A extends WriteAction>(
  access: Access,
  [type, action]: readonly [string, A],
  { marks, parties }: { readonly marks: Marks; readonly parties: RecordParties },
  id = 'r-1',
): WriteTarget<A> {
  const grant = writeGrant(access, type, action) ?? writeGrant(as('boss'), 'job', action)
  if (grant === null) throw new Error('the boss does everything with jobs')
  return { marks: readMarks(access, type, marks, id), parties: rowParties(grant, parties, id) }
}

/**
 * The three packages of the repository composed; with `example`, in the stricter form that keeps the files of mixed
 * reports and test packages closed (tools/fixtures/access_example.json).
 */
export function readRealDefinition(options: { example?: boolean } = {}): JsonObject {
  const ids = ['core', 'welding', 'piping']
  const real: PackageFiles = Object.fromEntries(
    ids.map((id) => {
      const names = readdirSync(join(ROOT, 'packages', id))
      return [id, Object.fromEntries(names.map((n) => [n, readJson('packages', id, n)]))]
    }),
  )
  if (options.example !== true) return composeFixture(real, ids)
  const { files } = readJson('tools', 'fixtures', 'access_example.json') as {
    files: Record<string, FixtureOp[]>
  }
  const written = Object.entries(files).reduce((all, [f, ops]) => editedFile(all, f, ops), real)
  return composeFixture(written, ids)
}

/** For the list of operations, where no value of the records may be doubtful (decision 0034 §4c). */
export const NO_DOUBTS = { doubts: new Map() } as const
