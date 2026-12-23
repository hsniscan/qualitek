// The answer about a table with closed fields is, letter by letter, the one of a definition that never had them
// (decision 0021 §4): the cases of view-hidden.test.ts with fields, lists, columns and filters drawn at random.
import { describe, expect, it } from 'vitest'
import type { FixtureOp } from '@qualitek/definition/testing'

import { random } from './db/random-world.ts'
import type { Random } from './db/random-world.ts'
import { hiding, named, shown, withJobView } from './view-fixture.ts'

const ROUNDS = 250
/** `checks` is the group of the jobs. */
const FIELDS = {
  job: ['j1', 'j2', 'j3', 'j4', 'j5', 'j6'],
  checks: ['g1', 'g2', 'g3'],
  person: ['p1', 'p2', 'p3'],
  doc: ['d1', 'd2', 'd3'],
} as const
type Holder = keyof typeof FIELDS
const HOLDERS = Object.keys(FIELDS) as readonly Holder[]

const PATHS: readonly string[] = [
  ...FIELDS.job,
  ...FIELDS.job.map((name) => `origin.${name}`),
  ...FIELDS.doc.map((name) => `doc.${name}`),
  ...[0, 1, 2].flatMap((i) => FIELDS.person.map((name) => `workers[${String(i)}].${name}`)),
  ...['k1', 'k2'].flatMap((item) => FIELDS.checks.map((name) => `${item}.${name}`)),
  ...['workers[0]', 'doc', 'created_by', 'updated_by'],
]
const LISTS = ['moods', 'paces', 'unused']
const KINDS = ['choice', 'choice', 'choice', 'text', 'number', 'date', 'user', 'file']

const chance = (next: Random, share: number): boolean => next() < share
const pick = <T>(next: Random, all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
const some = <T>(next: Random, all: readonly T[], share: number): readonly T[] =>
  all.filter(() => chance(next, share))
const shuffled = <T>(next: Random, all: readonly T[]): readonly T[] =>
  all
    .map((one) => [next(), one] as const)
    .toSorted(([a], [b]) => a - b)
    .map(([, one]) => one)

const LAST = /[^.]+$/
/** The random field a path ends at; the other fields are never closed. */
const isClosed = (path: string, closed: ReadonlySet<string>): boolean =>
  closed.has(LAST.exec(path)?.[0] ?? '')

interface ReadyFilter {
  readonly label: object
  readonly where: object
  readonly paths: readonly string[]
}

function readyFilter(next: Random, name: string): ReadyFilter {
  const [a, b, value] = [pick(next, PATHS), pick(next, PATHS), pick(next, FIELDS.job)]
  const first = chance(next, 0.3) ? { field: a, is: `this.${value}` } : { field: a, is_not: null }
  const two = { [pick(next, ['all', 'any'])]: [first, { not: { field: b, is: 'x' } }] }
  const [where, paths] = chance(next, 0.5) ? [first, [a]] : [two, [a, b]]
  return { label: named(name), where, paths: 'is' in first ? [...paths, value] : paths }
}

interface Table {
  readonly columns: readonly string[]
  readonly summary: readonly string[]
  /** Where the group stands among the columns. */
  readonly at: number
  readonly filters: readonly string[]
  readonly sort: readonly string[]
  readonly added: readonly string[]
  readonly saved: readonly ReadyFilter[]
}

function randomTable(next: Random): Table {
  const few = (most: number): readonly string[] =>
    shuffled(next, PATHS).slice(0, Math.floor(next() * (most + 1)))
  const columns = few(14)
  return {
    columns,
    summary: some(next, FIELDS.checks, 0.5),
    at: Math.floor(next() * (columns.length + 1)),
    filters: few(5),
    sort: few(3).map((path) => (chance(next, 0.5) ? `-${path}` : path)),
    added: few(2),
    saved: ['s1', 's2', 's3'].map((name) => readyFilter(next, name)),
  }
}

/** The view as it would be written without the closed fields. */
function viewWithout(table: Table, closed: ReadonlySet<string>): object {
  const open = (paths: readonly string[]): readonly string[] =>
    paths.filter((path) => !isClosed(path, closed))
  const group = { group: 'checks', summary: open(table.summary) }
  return {
    columns: [
      ...open(table.columns.slice(0, table.at)),
      group,
      ...open(table.columns.slice(table.at)),
    ],
    ...{ frozen: open(table.columns.slice(0, 2)), sort: open(table.sort) },
    filters: open(table.filters),
    extensions: [{ module: 'site', fields: open(table.added), filters: open(table.added) }],
    saved_filters: table.saved
      .filter(({ paths }) => open(paths).length === paths.length)
      .map(({ label, where }) => ({ label, where })),
  }
}

const NOTHING: ReadonlySet<string> = new Set()

describe('a table with fields closed at random', () => {
  it('is the table of a definition without them, letter by letter', () => {
    const next = random(61)
    const counts = { closed: 0, columns: 0, lists: 0, saved: 0 }
    for (let round = 0; round < ROUNDS; round += 1) {
      const fields = HOLDERS.flatMap((holder) =>
        FIELDS[holder].map((name) => {
          const type = pick(next, KINDS)
          const options = type === 'choice' ? { options: pick(next, LISTS) } : {}
          return { holder, name, set: { type, label: named(name), ...options } }
        }),
      )
      const closed = new Set(
        some(
          next,
          fields.map(({ name }) => name),
          0.35,
        ),
      )
      const written = (gone: ReadonlySet<string>): FixtureOp[] =>
        fields
          .filter(({ name }) => !gone.has(name))
          .map(({ holder, name, set }) => ({
            at:
              holder === 'checks'
                ? ['record_types', 'job', 'field_groups', 'checks', 'fields', name]
                : ['record_types', holder, 'fields', name],
            set,
          }))
      const of = (holder: Holder, prefix = ''): string[] =>
        FIELDS[holder].filter((name) => closed.has(name)).map((name) => `${prefix}${name}`)
      const hidden = {
        job: [...of('job'), ...of('checks', 'checks.')],
        person: of('person'),
        doc: of('doc'),
      }
      const table = randomTable(next)
      const answer = shown(
        withJobView(viewWithout(table, NOTHING), ...written(NOTHING), hiding(hidden)),
      )
      const never = shown(withJobView(viewWithout(table, closed), ...written(closed), hiding({})))
      expect(JSON.stringify(answer), `round ${String(round)}`).toBe(JSON.stringify(never))
      counts.closed += closed.size
      counts.columns += answer.columns.length
      counts.lists += Object.keys(answer.lists).length
      counts.saved += answer.saved.length
    }
    // it compared something: tables with columns, lists and ready filters, and closed fields in them
    expect(Object.values(counts).every((count) => count > ROUNDS / 2)).toBe(true)
  }, 60_000)
})
