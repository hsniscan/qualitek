// No role takes away what another gives (decision 0014 §2), on made-up roles drawn from a fixed seed: what a person can
// see and do with one role, of a record that is there and of one just opened, is still there with a second and a third.
// The comparison is per right, so a lost one is named. Filtering and sorting are left out: they need a field on every
// row that is seen (§9).
import { expect, it } from 'vitest'
import { rowMarks } from '../src/access/row-marks.ts'
import { rowParties } from '../src/access/row-parties.ts'
import {
  checkAssign,
  checkCreate,
  checkRecordAction,
  checkStep,
  checkUpdate,
  compileAccess,
  effectiveAccess,
  rowViews,
} from '../src/index.ts'
import type {
  Access,
  PermitMark,
  RecordGrant,
  RecordParties,
  RowMarks,
  SeeAction,
  Way,
  WriteAction,
  WriteTarget,
} from '../src/index.ts'
import { change, DEFINITION, person, role, THEM, US, writeGrant } from './support.ts'

const DEFINITIONS = 150
const FIELDS = ['note', 'cost', 'done', 'crew', 'crew.hours', 'readings', 'checks.result', 'fee']
const ACTIONS = ['create', 'update', 'delete', 'export', 'assign']
const PARTIES = [US, THEM, null]
const ROLES = ['r1', 'r2', 'r3']
const ID = 'job-1'

/** The same numbers in every run, between 0 and 1. */
function numbers(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff
    return state / 0x7fffffff
  }
}
const next = numbers(42)
const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T
const some = <T>(from: readonly T[], share: number): T[] => from.filter(() => next() < share)

function madeUpRole(): object {
  const list = (share: number): object => ({ job: some(FIELDS, share) })
  return role({
    party_scope: pick(['own', 'assigned', 'all']),
    modules: ['jobs', ...some(['papers', 'site'], 0.8)],
    records: { job: ['read', ...some(ACTIONS, 0.6)] },
    ...(next() < 0.5 ? { hidden_fields: list(0.15) } : {}),
    ...(next() < 0.5 ? { readonly_fields: list(0.25) } : {}),
    ...(next() < 0.3 ? { visible_fields: list(0.5) } : {}),
  })
}

interface Job {
  readonly parties: RecordParties
  /** The receiver of a call the job is on. */
  readonly receiver: string | null
}

/** What the row filter finds out about the ways of a permit. */
function opened(way: Way, { parties, receiver }: Job, partyId: string | null): boolean {
  if (way.kind === 'via') return receiver === partyId
  if (way.kind === 'assigned') return parties.assigned
  return way.kind !== 'shared' && parties[way.kind] === partyId
}

/** The marks of the job for a grant, as the row filter will make them. */
function marksOf<A extends SeeAction>(grant: RecordGrant<A>, job: Job): RowMarks<A> {
  const marks = grant.permits.map(({ reach, partyId }): PermitMark => {
    if (reach === 'all') return true
    return reach.flatMap((way, i) => (opened(way, job, partyId) ? [{ way: i, whole: true }] : []))
  })
  return rowMarks(grant, marks, ID)
}

function seen(access: Access, action: SeeAction, job: Job): string[] {
  const grant = access.record('job', action)
  const view = grant && rowViews(grant)(marksOf(grant, job))
  if (view === null) return []
  return [`${action} row`, ...FIELDS.filter(view.shows).map((path) => `${action} ${path}`)]
}

const CHANGES: readonly Record<string, unknown>[] = [
  ...FIELDS.map((f) => ({ [f]: 1 })),
  { crew: [{ id: 'p', through: { hours: 1 } }] },
]
const text = (change: object): string => JSON.stringify(change)

/** Everything the person can do with a job that is there. */
function rightsOn(access: Access, job: Job): string[] {
  const read = access.record('job', 'read')
  if (read === null) return []
  const marks = marksOf(read, job)
  const at = <A extends WriteAction>(action: A): WriteTarget<A> | null => {
    const grant = writeGrant(access, 'job', action)
    return grant && { marks, parties: rowParties(grant, job.parties, ID) }
  }
  const [update, remove, give] = [at('update'), at('delete'), at('assign')]
  const assign = access.record('job', 'assign')
  const [step, sent] = [access.step('job'), at('step')]
  return [
    ...seen(access, 'read', job),
    ...seen(access, 'export', job),
    ...CHANGES.filter((c) => update && checkUpdate(access, 'job', update, c).ok).map(
      (c) => `update ${text(c)}`,
    ),
    ...(remove && checkRecordAction(access, 'job', 'delete', remove).ok ? ['delete'] : []),
    ...(assign && give && checkAssign(access, assign, give, 'third_party').ok ? ['assign'] : []),
    ...ROLES.filter((role) => step && sent && checkStep(access, step, [role], sent).ok).map(
      (role) => `step of ${role}`,
    ),
  ]
}

/** What the person can open, and everything they can then do with it. */
function rightsToOpen(access: Access): string[] {
  const opened = [{}, { owner: US }, { owner: THEM }].flatMap((owner) =>
    CHANGES.flatMap((c) => {
      const made = checkCreate(access, 'job', { ...c, ...owner })
      return made.ok ? [{ request: text({ ...c, ...owner }), owner: made.owner }] : []
    }),
  )
  const after = Map.groupBy(opened, (made) => made.owner)
  return [...after].flatMap(([owner, all]) => {
    const parties = { owner, second: null, creator: US, assigned: false }
    const then = rightsOn(access, { parties, receiver: null })
    return all.flatMap(({ request }) => [
      `create ${request}`,
      ...(owner === null ? [] : [`create with a party ${request}`]),
      ...then.map((right) => `create ${request}, then ${right}`),
    ])
  })
}

const rights = (access: Access, job: Job): string[] => [
  ...rightsOn(access, job),
  ...rightsToOpen(access),
]

it('a role more is never a right less', () => {
  const reached = new Set<string>()
  const lost: string[] = []
  for (let n = 0; n < DEFINITIONS; n++) {
    const roles = { r1: madeUpRole(), r2: madeUpRole(), r3: madeUpRole() }
    const compiled = compileAccess(
      change(
        DEFINITION,
        // whose a new record becomes may not depend on it
        { at: ['record_types', 'job', 'fields', 'owner', 'required'], set: next() < 0.5 },
        ...Object.entries(roles).map(([id, set]) => ({ at: ['roles', id], set })),
      ),
    )
    const job: Job = {
      parties: {
        owner: pick(PARTIES),
        second: null,
        creator: pick(PARTIES),
        assigned: next() < 0.3,
      },
      receiver: pick(PARTIES),
    }
    const [one, two, three] = [['r1'], ['r2', 'r1'], ['r3', 'r2', 'r1']].map((keys) =>
      rights(effectiveAccess(compiled, person(keys)), job),
    ) as [string[], string[], string[]]
    three.forEach((right) => reached.add(right.split(' ')[0] ?? ''))
    const gone = [
      ...one.filter((right) => !two.includes(right)),
      ...two.filter((right) => !three.includes(right)),
    ]
    lost.push(...gone.map((right) => `${String(n)}: ${right} ${JSON.stringify(roles)}`))
  }
  expect(lost.slice(0, 3)).toEqual([])
  // the draw reached every kind of right
  expect([...reached].sort()).toEqual(
    ['assign', 'create', 'delete', 'export', 'read', 'step', 'update'].sort(),
  )
})
