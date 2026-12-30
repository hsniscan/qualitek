/**
 * The sample a trial project is filled with (decision 0026 §5): the one file of packages/_samples/, read and checked
 * once before the API listens. The file says everything; this code knows no record type, no field and no sample. Values
 * are as the record writer takes them, but for three notations that may stand anywhere in them:
 * `{"$record": "<name>"}` the id of a record above it, `{"$party": "<name>"}` the id of a party, `{"$day": -12}` the
 * day twelve days before the project was opened.
 */
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { PROJECT_NAME_MAX } from '@qualitek/db/auth-rules'
import { clockAt } from '@qualitek/engine'
import { z } from 'zod'
import { CatalogError, DEFAULT_PACKAGES_DIR, type PackageCatalog } from '../packages/catalog.ts'
import { PARTY_NAME_MAX } from '../people/input.ts'
import { PARTY_KINDS, type PartyKind } from '../people/views.ts'
import { labelRule } from '../projects/validation.ts'

/** The packages folder's own: the catalog leaves out what starts with `_`. */
export const SAMPLES_FOLDER = '_samples'
const FILE_NAME = /^[a-z][a-z0-9_]*\.json$/
const DAY_MS = 86_400_000

type Values = Readonly<Record<string, unknown>>

export interface SampleRecord {
  readonly type: string
  /** Unique in the sample; records are pointed to by it, and their ids follow from it. */
  readonly name: string
  readonly values: Values
}

export interface SampleParty {
  readonly name: string
  readonly kind: PartyKind
}

export interface Sample {
  /** Which sample and which version of it, `<file>.<version>`. */
  readonly mark: string
  /** Of the project. */
  readonly name: { readonly tr: string; readonly en: string }
  readonly packages: readonly string[]
  readonly parties: readonly SampleParty[]
  /** A record points only to those above it. */
  readonly records: readonly SampleRecord[]
}

const label = (max: number): z.ZodType<string> =>
  z.string().refine((text) => text === text.trim() && labelRule(max)(text) === null)

const FILE = z.strictObject({
  version: z.int().positive(),
  name: z.strictObject({ tr: label(PROJECT_NAME_MAX), en: label(PROJECT_NAME_MAX) }),
  packages: z.array(z.string()).nonempty(),
  parties: z.array(z.strictObject({ name: label(PARTY_NAME_MAX), kind: z.enum(PARTY_KINDS) })),
  records: z
    .array(
      z.strictObject({
        type: z.string().min(1),
        name: z.string().min(1),
        values: z.record(z.string(), z.unknown()),
      }),
    )
    .nonempty(),
})

/** What the three notations stand for. */
interface Meaning {
  readonly record: (name: unknown) => unknown
  readonly party: (name: unknown) => unknown
  readonly day: (days: unknown) => unknown
}

const isObject = (value: unknown): value is Values => typeof value === 'object' && value !== null

/** The value with every notation in it replaced. Throws for an object that has a `$` name and is none of the three. */
function resolved(value: unknown, meaning: Meaning): unknown {
  if (Array.isArray(value)) return value.map((one) => resolved(one, meaning))
  if (!isObject(value)) return value
  const entries = Object.entries(value)
  if (!entries.some(([name]) => name.startsWith('$')))
    return Object.fromEntries(entries.map(([name, one]) => [name, resolved(one, meaning)]))
  const [[name, said] = ['', undefined], ...more] = entries
  if (more.length === 0) {
    if (name === '$record') return meaning.record(said)
    if (name === '$party') return meaning.party(said)
    if (name === '$day') return meaning.day(said)
  }
  throw new Error(`bilinmeyen yazım / unknown notation: ${JSON.stringify(value)}`)
}

function namesOnce(what: string, names: readonly string[]): ReadonlySet<string> {
  const seen = new Set<string>()
  for (const name of names) {
    if (seen.has(name)) throw new Error(`${what}: "${name}" iki kez / twice`)
    seen.add(name)
  }
  return seen
}

/** What the shape cannot say: names that are there once and are known, days that are not to come. */
function checkNames({ packages, parties, records }: z.infer<typeof FILE>): void {
  namesOnce('packages', packages)
  const knownParties = namesOnce(
    'parties',
    parties.map(({ name }) => name),
  )
  const above = new Set<string>()
  const known =
    (names: ReadonlySet<string>) =>
    (name: unknown): void => {
      if (typeof name !== 'string' || !names.has(name))
        throw new Error(
          `${JSON.stringify(name)} yok ya da daha aşağıda / not there or further down`,
        )
    }
  const day = (days: unknown): void => {
    if (!Number.isInteger(days) || (days as number) > 0)
      throw new Error(
        `$day ${JSON.stringify(days)}: 0 ya da eksi tam sayı / a whole number, never above 0`,
      )
  }
  const meaning: Meaning = { record: known(above), party: known(knownParties), day }
  for (const { name, values } of records) {
    try {
      if (above.has(name)) throw new Error('bu ad iki kez / this name twice')
      resolved(values, meaning)
    } catch (error) {
      throw new Error(`${name}: ${error instanceof Error ? error.message : String(error)}`, {
        cause: error,
      })
    }
    above.add(name)
  }
}

function parseSample(text: string): z.infer<typeof FILE> {
  const parsed = FILE.safeParse(JSON.parse(text))
  if (!parsed.success) throw new Error(z.prettifyError(parsed.error))
  checkNames(parsed.data)
  return parsed.data
}

/**
 * The sample of the packages folder; null for a folder without `_samples`, which offers none. Throws CatalogError when
 * it is broken, when there is not exactly one, or when it asks for a package the catalog does not have.
 */
export function readSample(catalog: PackageCatalog, dir = DEFAULT_PACKAGES_DIR): Sample | null {
  const folder = join(dir, SAMPLES_FOLDER)
  if (!existsSync(folder)) return null
  try {
    const [file, ...more] = readdirSync(folder)
    if (file === undefined || more.length > 0 || !FILE_NAME.test(file))
      throw new Error(`tek bir <ad>.json olmalı / there has to be one <name>.json`)
    const { version, ...sample } = parseSample(readFileSync(join(folder, file), 'utf8'))
    const missing = sample.packages.filter((id) => !catalog.byId.has(id))
    if (missing.length > 0)
      throw new Error(`katalogda olmayan paket / package not in the catalog: ${missing.join(', ')}`)
    return Object.freeze({ mark: `${basename(file, '.json')}.${String(version)}`, ...sample })
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new CatalogError(`Örnek veri bozuk / broken sample ${folder}: ${reason}`)
  }
}

/** The id a name has in one project: the same whenever it is asked for, and another in every other project. */
export function idInProject(projectId: string, name: string): string {
  const hex = createHash('sha256').update(`${projectId} ${name}`).digest('hex')
  const [version, variant] = [`8${hex.slice(13, 16)}`, `8${hex.slice(17, 20)}`]
  return [hex.slice(0, 8), hex.slice(8, 12), version, variant, hex.slice(20, 32)].join('-')
}

export interface SampleProject {
  readonly id: string
  readonly openedAt: Date
  readonly timeZone: string
  /** Name -> id, of every party of the sample. */
  readonly parties: ReadonlyMap<string, string>
}

export interface ReadyRecord {
  readonly type: string
  readonly id: string
  readonly values: Values
}

/**
 * The records of the sample as the writer takes them, in the order of the file. Days are counted from the one the
 * project was opened on at its site, so that they are the same however late a request is repeated.
 */
export function sampleRecords(
  { records }: Sample,
  { id: projectId, openedAt, timeZone, parties }: SampleProject,
): readonly ReadyRecord[] {
  const opened = Date.parse(`${clockAt(openedAt, timeZone).today}T00:00:00Z`)
  const ids = new Map(records.map(({ name }) => [name, idInProject(projectId, name)]))
  const idOf =
    (all: ReadonlyMap<string, string>) =>
    (name: unknown): string => {
      const id = all.get(name as string)
      if (id === undefined) throw new Error(`no id for ${JSON.stringify(name)}`)
      return id
    }
  const meaning: Meaning = {
    record: idOf(ids),
    party: idOf(parties),
    day: (days) => new Date(opened + (days as number) * DAY_MS).toISOString().slice(0, 10),
  }
  return records.map(({ type, name, values }) => ({
    ...{ type, id: idOf(ids)(name), values: resolved(values, meaning) as Values },
  }))
}
