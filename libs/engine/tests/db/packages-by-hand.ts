/**
 * Who is given which record of the ready packages, written out by hand from the sentences of decision 0020 ("Beklenen
 * tablolar", §1 to §6) and 0014 §7: a function for every role and type. Nothing here reads the definition or the code
 * under test; a type that is not named is closed to the role.
 */
import type { SmallWorld } from './by-hand.ts'
import type { TestRecord } from './world.ts'

export type NarrowRole = 'subcon_quality' | 'ndt_contractor' | 'third_party'

export interface Seen {
  /** Fields left out because other companies' work is in them; empty: none. */
  readonly closed: readonly string[]
}
export type Rules = Readonly<Record<string, (r: TestRecord) => Seen | null>>

export interface ToldChange {
  readonly record: TestRecord
  /** A field, or one of the marks of the history. */
  readonly path: string
  /** The record a link leads to, and the company work was given to. */
  readonly target?: TestRecord
  readonly party?: string
}

export interface ByHand {
  readonly rules: Readonly<Record<NarrowRole, Rules>>
  /** Whether the record is the role's own work, so that it may change it or send its step (§7, 2). */
  readonly works: (role: NarrowRole, r: TestRecord) => boolean
  /** Whether somebody with these roles is told of a change (0019 §8). */
  readonly tells: (roles: readonly NarrowRole[], change: ToldChange) => boolean
}

/** Fields of a spool the erecting subcontractor is not told (64). */
export const CLOSED_OF_SPOOL = [
  ...['weld_count', 'test_package', 'created_at', 'created_by', 'updated_at', 'updated_by'],
]

/** Only the key, in the cell of a link: the role has no list of them. */
export const ONLY_LINKED: Readonly<Record<NarrowRole, readonly string[]>> = {
  subcon_quality: ['staff'],
  ndt_contractor: [],
  third_party: [],
}

/**
 * Where a role is shown some fields only: those of its links. When a record was opened is in none of the lists; the
 * isometric and the spool of a weld are parts of its number, which is always seen (0014 §5).
 */
const LINKS_SHOWN: Readonly<
  Partial<Record<NarrowRole, Readonly<Record<string, readonly string[]>>>>
> = {
  ndt_contractor: { weld: ['iso', 'spool'] },
  third_party: { isometric: [], welder: ['qualified_wps'] },
}

/** Types whose records are assigned to an inspection company (38). */
const GIVEN_TYPES = ['weld', 'test_package', 'wpqt_request']
/** Types with a second company that has the work: the NDT company, the erecting subcontractor. */
const SECOND_TYPES = ['ndt_request', 'wpqt_request', 'isometric']

export function byHand(world: SmallWorld, me: string): ByHand {
  const { records, links, assignments, parties } = world
  const byId = new Map(records.map((r) => [r.id, r]))
  const live = links.filter((l) => !l.deleted)
  const alive = (all: readonly (TestRecord | undefined)[], type: string): readonly TestRecord[] =>
    all.filter((r) => r !== undefined).filter((r) => r.type === type && !r.deleted)
  /** The records a field of `r` names. */
  const to = (r: TestRecord, field: string, type: string): readonly TestRecord[] =>
    alive(
      live.filter((l) => l.from === r.id && l.field === field).map((l) => byId.get(l.to)),
      type,
    )
  /** The records of a type that name `r` in a field; deleted ones too when asked. */
  const naming = (r: TestRecord, type: string, field: string, gone = false): TestRecord[] =>
    live
      .filter((l) => l.to === r.id && l.field === field)
      .map((l) => byId.get(l.from) as TestRecord)
      .filter((s) => s.type === type && (gone || !s.deleted))

  const ours = (r: TestRecord): boolean => r.party === me
  const second = (r: TestRecord): boolean => r.second === me
  const opened = (r: TestRecord): boolean => r.created === me
  const given = (r: TestRecord): boolean =>
    GIVEN_TYPES.includes(r.type) &&
    assignments.some((a) => !a.deleted && a.party === me && a.record === r.id)
  const ofMain = (r: TestRecord): boolean =>
    parties.some(({ id, kind }) => id === r.party && kind === 'main_contractor')

  const all: Seen = { closed: [] }
  const when =
    (test: (r: TestRecord) => boolean) =>
    (r: TestRecord): Seen | null =>
      test(r) ? all : null

  // ------------------------------------------------------------------ what two roles share
  const sentForNdt = (weld: TestRecord): boolean =>
    naming(weld, 'ndt_request', 'welds').some(second)
  const reportWithOurs = (r: TestRecord): boolean => ours(r) || to(r, 'welds', 'weld').some(ours)

  // ------------------------------------------------------------------ taşeron kalite
  const givenIso = (iso: TestRecord): boolean => ours(iso) || second(iso)
  function spool(r: TestRecord): Seen | null {
    if (ours(r)) return all
    if (!to(r, 'iso', 'isometric').some(second)) return null
    // a deleted weld was still made on it
    const welds = naming(r, 'weld', 'spool', true)
    return welds.length > 0 && welds.every(ours) ? all : { closed: CLOSED_OF_SPOOL }
  }
  const inOurPackage = (r: TestRecord): boolean => to(r, 'test_package', 'test_package').some(ours)
  const subcontractor: Rules = {
    weld: when((r) => ours(r) || sentForNdt(r)),
    isometric: when(givenIso),
    line: when((r) => naming(r, 'isometric', 'line').some(givenIso)),
    spool,
    test_package: when(ours),
    tp_document: when(inOurPackage),
    wps: when((r) => ours(r) || ofMain(r)),
    pqr: when((r) => ours(r) || ofMain(r)),
    welder: when(ours),
    qualification: when((r) => to(r, 'welder', 'welder').some(ours)),
    ndt_request: when((r) => ours(r) || second(r)),
    ndt_report: when(reportWithOurs),
    ncr: when(ours),
    punch_item: when((r) => ours(r) || inOurPackage(r)),
    staff: when(ours),
  }

  // ------------------------------------------------------------------ NDT firması
  const ndt: Rules = {
    weld: when((r) => ours(r) || sentForNdt(r)),
    ndt_request: when((r) => ours(r) || second(r)),
    ndt_report: when(reportWithOurs),
    ncr: when(ours),
    wpqt_request: when((r) => ours(r) || second(r)),
    wpqt_result: when(ours),
    wpqt_coupon: when((r) => to(r, 'request', 'wpqt_request').some(second)),
  }

  // ------------------------------------------------------------------ üçüncü taraf
  const mine = (r: TestRecord): boolean => ours(r) || opened(r)
  const wpsOfWork = (wps: TestRecord): boolean =>
    naming(wps, 'weld', 'wps').some(given) || naming(wps, 'wpqt_request', 'wps').some(given)
  const welderOfWeld = (welder: TestRecord): boolean =>
    naming(welder, 'weld', 'welders').some(given)
  const ofGivenTest = (r: TestRecord): boolean => to(r, 'request', 'wpqt_request').some(given)
  const inspection: Rules = {
    weld: when((r) => mine(r) || given(r)),
    isometric: when((r) => mine(r) || naming(r, 'weld', 'iso').some(given)),
    test_package: when((r) => mine(r) || given(r)),
    wps: when((r) => mine(r) || wpsOfWork(r)),
    pqr: when((r) => mine(r) || naming(r, 'wps', 'pqrs').some(wpsOfWork)),
    welder: when(
      (r) => mine(r) || welderOfWeld(r) || naming(r, 'wpqt_request', 'welder').some(given),
    ),
    qualification: when(
      (r) =>
        opened(r) ||
        to(r, 'welder', 'welder').some(welderOfWeld) ||
        to(r, 'wpqt_request', 'wpqt_request').some(given),
    ),
    wpqt_request: when((r) => mine(r) || given(r)),
    wpqt_result: when((r) => mine(r) || ofGivenTest(r)),
    wpqt_coupon: when((r) => opened(r) || ofGivenTest(r)),
    ndt_report: when((r) => mine(r) || to(r, 'welds', 'weld').some(given)),
    ncr: when(mine),
    punch_item: when(mine),
  }

  const rules = { subcon_quality: subcontractor, ndt_contractor: ndt, third_party: inspection }
  const sees = (role: NarrowRole, r: TestRecord): Seen | null =>
    r.deleted ? null : (rules[role][r.type]?.(r) ?? null)
  const tells: ByHand['tells'] = (roles, { record: r, path, target, party }) => {
    if (target !== undefined && !roles.some((role) => sees(role, target) !== null)) return false
    const field = path === '@created' ? 'created_at' : path
    return roles.some((role) => {
      const seen = ONLY_LINKED[role].includes(r.type) ? null : sees(role, r)
      if (seen === null) return false
      if (path === '@assigned_party') return GIVEN_TYPES.includes(r.type) && party === me
      if (path === '@deleted') return true
      return !seen.closed.includes(field) && (LINKS_SHOWN[role]?.[r.type]?.includes(field) ?? true)
    })
  }

  return {
    rules,
    tells,
    works: (role, r) =>
      role === 'third_party'
        ? mine(r) || given(r)
        : ours(r) || (SECOND_TYPES.includes(r.type) && second(r)),
  }
}
