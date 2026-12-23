/**
 * Who sees what of a small world, worked out in memory without the code under test: the ways of every type of
 * definition.ts written out by hand, one function each.
 */
import type { TypeName } from './definition.ts'
import type { TestAssignment, TestLink, TestParty, TestRecord } from './world.ts'

export interface Opened {
  readonly way: number
  readonly whole: boolean
}
export type NarrowScope = 'own' | 'assigned'

export interface SmallWorld {
  readonly parties: readonly TestParty[]
  readonly records: readonly TestRecord[]
  readonly links: readonly TestLink[]
  readonly assignments: readonly TestAssignment[]
}

type Rule = (r: TestRecord) => readonly (Opened | false)[]

export function rulesOf(
  { parties, records, links, assignments }: SmallWorld,
  me: string,
): Readonly<Record<TypeName, Readonly<Record<NarrowScope, Rule>>>> {
  const byId = new Map(records.map((r) => [r.id, r]))
  const at = (id: string): TestRecord => byId.get(id) as TestRecord
  /** What the live links of a field point to, whatever became of it. */
  const to = (r: TestRecord, field: string): TestRecord[] =>
    links.filter((l) => !l.deleted && l.field === field && l.from === r.id).map((l) => at(l.to))
  /** The records of a type whose live links of a field point to `r`. */
  const from = (r: TestRecord, type: TypeName, field: string): TestRecord[] =>
    links
      .filter((l) => !l.deleted && l.field === field && l.to === r.id)
      .map((l) => at(l.from))
      .filter((s) => s.type === type)
  const alive = (type: TypeName, all: TestRecord[]): TestRecord[] =>
    all.filter((r) => r.type === type && !r.deleted)
  const ours = (r: TestRecord): boolean => r.party === me
  const second = (r: TestRecord): boolean => r.second === me
  /** The work we were given and that was not ended; whatever became of the record. */
  const given = (r: TestRecord): boolean =>
    assignments.some((a) => !a.deleted && a.party === me && a.record === r.id)
  const every = (all: TestRecord[], test: (r: TestRecord) => boolean): boolean =>
    all.length > 0 && all.every(test)

  const opened = (way: number, open: boolean, whole = true): Opened | false =>
    open && { way, whole }
  const owner = (r: TestRecord): Opened | false => opened(0, ours(r))
  const creator = (r: TestRecord, way: number): Opened | false => opened(way, r.created === me)
  const ownerOrCreator = (r: TestRecord): (Opened | false)[] => [owner(r), creator(r, 1)]
  const orGiven: Rule = (r) => [...ownerOrCreator(r), opened(2, given(r))]
  const hasGivenSpot = (p: TestRecord): boolean =>
    alive('spot', from(p, 'spot', 'person')).some(given)
  const hasGivenJob = (doc: TestRecord): boolean =>
    alive('job', from(doc, 'job', 'doc')).some(given)
  const shared = (r: TestRecord): boolean =>
    parties.some(({ id, kind }) => id === r.party && kind === 'main_contractor')

  const viaPersonAndJob = (card: TestRecord, way: number): Opened | false => {
    const open = alive('person', to(card, 'person')).some((p) =>
      alive('job', from(p, 'job', 'crew')).some(ours),
    )
    const spots = to(card, 'person').flatMap((p) => from(p, 'spot', 'person'))
    return opened(way, open, every(spots, ours))
  }
  const calls = (p: TestRecord, jobs: (all: TestRecord[]) => TestRecord[]): TestRecord[] =>
    jobs(from(p, 'job', 'crew')).flatMap((job) => from(job, 'call', 'jobs'))

  return {
    job: {
      own: (r) => [owner(r), opened(1, alive('call', from(r, 'call', 'jobs')).some(second))],
      assigned: (r) => [
        ...orGiven(r),
        opened(3, alive('job', to(r, 'origin')).some(given)),
        opened(4, alive('job', from(r, 'job', 'origin')).some(given)),
      ],
    },
    // it has a second party, which is not being given the work
    call: { own: (r) => [owner(r), opened(1, second(r))], assigned: orGiven },
    sheet: {
      own: (r) => {
        const jobs = to(r, 'jobs')
        const docs = alive('job', jobs).flatMap((job) => alive('doc', to(job, 'doc')))
        const allOurs = every(jobs, (job) => job.type === 'job' && ours(job))
        return [
          owner(r),
          opened(1, alive('job', jobs).some(ours), allOurs),
          opened(2, docs.some(ours)),
        ]
      },
      assigned: (r) => {
        const jobs = to(r, 'jobs')
        const allGiven = every(jobs, (job) => job.type === 'job' && given(job))
        return [...ownerOrCreator(r), opened(2, alive('job', jobs).some(given), allGiven)]
      },
    },
    person: {
      own: (r) => [
        owner(r),
        opened(
          1,
          alive(
            'call',
            calls(r, (jobs) => alive('job', jobs)),
          ).some(second),
          every(
            calls(r, (jobs) => jobs),
            second,
          ),
        ),
      ],
      assigned: (r) => [...orGiven(r), opened(3, hasGivenSpot(r))],
    },
    card: {
      own: (r) => [opened(0, alive('person', to(r, 'person')).some(ours)), viaPersonAndJob(r, 1)],
      assigned: (r) => [
        creator(r, 0),
        opened(1, alive('person', to(r, 'person')).some(hasGivenSpot)),
        viaPersonAndJob(r, 2),
      ],
    },
    doc: {
      own: (r) => [owner(r), opened(1, shared(r))],
      assigned: (r) => [
        ...ownerOrCreator(r),
        opened(2, hasGivenJob(r)),
        opened(3, alive('job', from(r, 'job', 'draft')).some(given)),
      ],
    },
    proof: {
      own: (r) => {
        const docs = alive('doc', from(r, 'doc', 'proofs'))
        const jobs = docs.flatMap((doc) => alive('job', from(doc, 'job', 'doc')))
        return [opened(0, jobs.some(ours))]
      },
      assigned: (r) => [
        creator(r, 0),
        opened(1, alive('doc', from(r, 'doc', 'proofs')).some(hasGivenJob)),
      ],
    },
    spot: { own: (r) => [owner(r)], assigned: orGiven },
  }
}
