// How the letter-or-digit rule of the database and its JavaScript copy are compared on every code
// point. Each side reads its own Unicode tables: PostgreSQL its built-in ones (unicode_version()),
// Node its ICU (process.versions.unicode). On the same Unicode version the two must agree exactly.
// On different versions they may differ only on code points that the accepting side assigns and
// the refusing side does not know yet (unassigned there); a code point unassigned on both sides
// must never be accepted by either. The database decides (decision 0010, "Bilinen sınırlar").
import type pg from 'pg'

export interface AgreementInput {
  readonly databaseVersion: string
  readonly javascriptVersion: string
  /** Accepted code points on each side, in ascending order. */
  readonly database: readonly number[]
  readonly javascript: readonly number[]
  /** Whether the code point is unassigned in the database's Unicode version. */
  readonly unassignedInDatabase: (cp: number) => boolean
  /** Whether the code point is unassigned in the JavaScript runtime's Unicode version. */
  readonly unassignedInJavaScript: (cp: number) => boolean
}

export interface Agreement {
  /** Code points accepted by exactly one side, ascending. */
  readonly disagreeing: readonly number[]
  /** The disagreeing code points the rules above do not allow, ascending. */
  readonly unexplained: readonly number[]
  /** Why the comparison fails, or null when it passes. */
  readonly problem: string | null
}

/** How many code points a failure message lists. */
const LISTED = 20

const hex = (cp: number): string => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`

const listed = (cps: readonly number[]): string =>
  cps.slice(0, LISTED).map(hex).join(', ') + (cps.length > LISTED ? ', …' : '')

/** Code points in exactly one of two ascending lists, ascending. */
export function symmetricDifference(a: readonly number[], b: readonly number[]): number[] {
  const inA = new Set(a)
  const inB = new Set(b)
  return [...a.filter((cp) => !inB.has(cp)), ...b.filter((cp) => !inA.has(cp))].sort(
    (x, y) => x - y,
  )
}

/** Code points in the first ascending list and not in the second. */
const minus = (a: readonly number[], b: readonly number[]): number[] => {
  const inB = new Set(b)
  return a.filter((cp) => !inB.has(cp))
}

/** A Unicode version as both sides report it: digits and dots, e.g. "16.0". */
const VERSION = /^\d+(\.\d+)*$/

function requireVersion(side: string, version: string): void {
  if (!VERSION.test(version)) {
    throw new Error(`${side} Unicode version is missing or unreadable (${JSON.stringify(version)})`)
  }
}

/**
 * The comparison, without any database: see the file comment. Throws when either Unicode version
 * is missing, so that an unknown setup never falls into the tolerant comparison.
 */
export function judgeAgreement(input: AgreementInput): Agreement {
  requireVersion('database', input.databaseVersion)
  requireVersion('JavaScript', input.javascriptVersion)
  const disagreeing = symmetricDifference(input.database, input.javascript)
  const sameVersion = input.databaseVersion === input.javascriptVersion
  // Tolerated: a letter only the newer side knows, accepted there and unknown to the other side.
  const newerInJavaScript = (cp: number): boolean =>
    input.unassignedInDatabase(cp) && !input.unassignedInJavaScript(cp)
  const newerInDatabase = (cp: number): boolean =>
    input.unassignedInJavaScript(cp) && !input.unassignedInDatabase(cp)
  const unexplained = sameVersion
    ? disagreeing
    : [
        ...minus(input.javascript, input.database).filter((cp) => !newerInJavaScript(cp)),
        ...minus(input.database, input.javascript).filter((cp) => !newerInDatabase(cp)),
      ].sort((x, y) => x - y)
  if (unexplained.length === 0) return { disagreeing, unexplained, problem: null }
  const versions = `database Unicode ${input.databaseVersion}, JavaScript Unicode ${input.javascriptVersion}`
  const problem = sameVersion
    ? `${String(disagreeing.length)} code points differ on the same Unicode version (${versions}): ${listed(disagreeing)}`
    : `${String(disagreeing.length)} code points differ (${versions}); ${String(unexplained.length)} of them are not a letter only the accepting side's newer version knows: ${listed(unexplained)}`
  return { disagreeing, unexplained, problem }
}

const UNASSIGNED_IN_JAVASCRIPT = /^\p{Cn}$/u

export const unassignedInJavaScript = (cp: number): boolean =>
  UNASSIGNED_IN_JAVASCRIPT.test(String.fromCodePoint(cp))

/**
 * Compares the database's accepted code points with JavaScript's on this setup: reads the
 * database's Unicode version and, for the disagreeing code points only, unicode_assigned().
 */
export async function agreementWithDatabase(
  client: pg.Client,
  database: readonly number[],
  javascript: readonly number[],
): Promise<Agreement> {
  const version = await client.query<{ v: string | null }>('select unicode_version() as v')
  const disagreeing = symmetricDifference(database, javascript)
  const unassigned = await client.query<{ cps: number[] | null }>(
    `select array_agg(i) as cps from unnest($1::int4[]) as i where not unicode_assigned(chr(i))`,
    [disagreeing],
  )
  const unassignedInDatabase = new Set(unassigned.rows[0]?.cps ?? [])
  return judgeAgreement({
    databaseVersion: version.rows[0]?.v ?? '',
    javascriptVersion: process.versions.unicode ?? '',
    database,
    javascript,
    unassignedInDatabase: (cp) => unassignedInDatabase.has(cp),
    unassignedInJavaScript,
  })
}
