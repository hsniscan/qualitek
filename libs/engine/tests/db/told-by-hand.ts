/**
 * What a person is told of the history of a small world, worked out in memory without the code under test (decision 0019
 * §8): the roles of definition.ts and the rules written out by hand, on top of who sees what (by-hand.ts).
 */
import { rulesOf } from './by-hand.ts'
import type { NarrowScope, Opened, SmallWorld } from './by-hand.ts'
import { ASSIGNABLE, TYPES } from './definition.ts'
import type { TypeName } from './definition.ts'
import type { HistoryOperation, TestChange } from './history.ts'
import type { TestRecord } from './world.ts'

interface HandRole {
  readonly scope: NarrowScope | 'all'
  /** What is not seen; a field with a part in it is hidden with its parts. */
  readonly hidden?: Partial<Record<TypeName, readonly string[]>>
  /** Or what is: of the types named here nothing else. */
  readonly shown?: Partial<Record<TypeName, readonly string[]>>
  readonly deletes?: true
  readonly gives?: true
  /** Reads these; of the others it sees no more than the key in a link. */
  readonly reads: readonly TypeName[]
  /** Knows the other types as the targets of links; false: they are not in the role at all. */
  readonly links?: false
}

const JOBS = ['job', 'call'] as const
const own = { scope: 'own', reads: TYPES } as const
const assigned = { scope: 'assigned', reads: TYPES } as const
const all = { scope: 'all', reads: TYPES } as const
export const ROLES: Readonly<Record<string, HandRole>> = {
  near: own,
  nearer: { ...own, hidden: { job: ['note'] } },
  far: { ...assigned, hidden: { job: ['fee'] } },
  // the note on the cost is shown by the cost, and so goes with it
  all: { ...all, hidden: { job: ['cost', 'cost_note'], card: ['scan'] } },
  near_gives: { ...own, gives: true },
  far_gives: { ...assigned, gives: true },
  all_gives: { ...all, gives: true },
  near_writes: { ...own, deletes: true },
  far_writes: { ...assigned, deletes: true },
  all_writes: { ...all, deletes: true },
  near_blind: {
    ...own,
    hidden: {
      job: ['created_at', 'crew', 'readings.value', 'checks.reason'],
      sheet: ['jobs.outcome', 'created_at'],
      doc: ['title'],
    },
  },
  // the key and the party of a record are always there
  far_few: {
    ...assigned,
    shown: {
      job: [
        'job_no',
        'owner',
        'note',
        'crew',
        'crew.remark',
        'checks.result',
        'readings',
        'readings.value',
      ],
      sheet: ['sheet_no', 'author', 'jobs', 'jobs.outcome', 'scan'],
      person: ['name', 'employer', 'photo', 'created_at'],
      card: ['card_no', 'person'],
    },
  },
  near_site: { ...own, reads: ['spot'] },
  near_jobs: { ...own, reads: JOBS, links: false },
  all_jobs: { ...all, reads: JOBS, links: false },
}

/** Every field a change can be about; anything else is told to nobody. */
const FIELDS: Readonly<Record<TypeName, readonly string[]>> = {
  job: [
    ...['job_no', 'owner', 'note', 'cost', 'done', 'doc', 'origin', 'draft', 'cost_note', 'fee'],
    ...['frozen', 'site_code', 'crew', 'crew.hours', 'crew.remark', 'readings', 'readings.point'],
    ...['readings.value', 'checks.result', 'checks.reason', 'checks.by'],
  ],
  call: ['call_no', 'sender', 'receiver', 'jobs'],
  sheet: ['sheet_no', 'author', 'sheet_date', 'kind', 'jobs', 'jobs.outcome', 'scan'],
  person: ['name', 'employer', 'photo'],
  card: ['card_no', 'person', 'valid', 'site_note', 'scan'],
  doc: ['doc_no', 'title', 'holder', 'proofs'],
  proof: ['proof_no'],
  spot: ['spot_no', 'owner', 'place', 'person'],
}
/** Files that a way opens only where all of what is in them is ours. */
const FILES: Partial<Record<TypeName, string>> = { sheet: 'scan', card: 'scan', person: 'photo' }

const shows = ({ hidden, shown }: HandRole, type: TypeName, field: string): boolean => {
  if (field !== 'created_at' && !FIELDS[type].includes(field)) return false
  const container = field.split('.')[0] ?? field
  const gone = hidden?.[type] ?? []
  if (gone.includes(field) || gone.includes(container)) return false
  return shown?.[type]?.includes(field) ?? true
}

export interface HandPerson {
  readonly roles: readonly string[]
  readonly accountOwner: boolean
  /** The company of the person. */
  readonly me: string
  readonly userId: string
  readonly seesPeople: boolean
}

export interface ToldOperation {
  readonly id: string
  readonly records: number
  /** The id of the person, or that it was somebody else. */
  readonly actor: string
  readonly state: 'open' | 'reverted' | 'not_revertible'
  /** What it undid, when that is in the list as well. */
  readonly revertsId: string | null
}

/**
 * What a change is said to be about, written down from the definition by hand (decision 0029 §7): the names are the
 * paths themselves (definition.ts). Null: a mark of the whole record, which has no name.
 */
export function nameByHand({ record: { type }, path, item, link }: TestChange): string | null {
  if (path.startsWith('@')) return null
  const [field = '', part] = path.split('.')
  const whole = `${type}.${field} tr`
  const inner = `${type}.${path} tr`
  if (field === 'checks') return `${item ?? ''} tr, ${inner}`
  // the rows of the only table are added freely, and all of these stand in the first place
  if (field === 'readings') return `${whole}, satır 1${part === undefined ? '' : `, ${inner}`}`
  return link !== null && part !== undefined ? `${whole}, ${inner}` : whole
}

type Told = (change: TestChange) => boolean

/** `past`: for the history of a record, where a link to a deleted record counts for whoever could see that one. */
export function toldOf(world: SmallWorld, person: HandPerson, past = false): Told {
  const roles = person.roles.map((name) => ROLES[name] as HandRole)
  const rules = rulesOf(world, person.me)
  const byId = new Map(world.records.map((r) => [r.id, r]))
  const EVERY: readonly Opened[] = [{ way: 0, whole: true }]
  const openings = ({ scope }: HandRole, r: TestRecord): readonly Opened[] =>
    scope === 'all'
      ? EVERY
      : rules[r.type as TypeName][scope](r).filter((way): way is Opened => way !== false)
  /** Being given the work, or having it by one of the parties of the record: not through another record. */
  const isWork = ({ scope }: HandRole, r: TestRecord, canBeGiven: boolean): boolean => {
    if (scope === 'all') return true
    if (r.party === person.me && r.type !== 'card' && r.type !== 'proof') return true
    if (scope === 'own') return r.type === 'call' && r.second === person.me
    const given = world.assignments.some(
      (a) => !a.deleted && a.party === person.me && a.record === r.id,
    )
    return r.created === person.me || (canBeGiven && isAssignable(r) && given)
  }
  const isAssignable = (r: TestRecord): boolean =>
    (ASSIGNABLE as readonly string[]).includes(r.type)
  const seesTarget = (id: string): boolean => {
    const target = byId.get(id) as TestRecord
    if (target.deleted && !past) return false
    return (
      person.accountOwner ||
      roles.some(
        (role) =>
          (role.links !== false || role.reads.includes(target.type as TypeName)) &&
          openings(role, target).length > 0,
      )
    )
  }

  return ({ record: r, path, link, party }) => {
    const type = r.type as TypeName
    const readers = roles.filter((role) => role.reads.includes(type))
    if (r.deleted)
      return (
        path === '@deleted' &&
        readers.some((role) => role.deletes === true && isWork(role, r, true))
      )
    const covering = readers.filter((role) => openings(role, r).length > 0)
    const isSeen = person.accountOwner || covering.length > 0
    if (path === '@assigned_party')
      return (
        isSeen &&
        isAssignable(r) &&
        (person.accountOwner ||
          covering.some(({ scope }) => scope === 'all') ||
          readers.some((role) => role.gives === true && isWork(role, r, false)) ||
          party === person.me)
      )
    if (path === '@deleted') return isSeen
    if (link !== null && !seesTarget(link.to)) return false
    const field = path === '@created' ? 'created_at' : path
    if (person.accountOwner) return field === 'created_at' || FIELDS[type].includes(field)
    return covering.some(
      (role) =>
        shows(role, type, field) &&
        (FILES[type] !== field || openings(role, r).some(({ whole }) => whole)),
    )
  }
}

function seesEverybody({ roles, accountOwner, seesPeople }: HandPerson): boolean {
  if (accountOwner || seesPeople) return true
  const all = roles.map((name) => ROLES[name] as HandRole)
  const read = TYPES.filter((type) => all.some((role) => role.reads.includes(type)))
  return read.every((type) =>
    all.some(({ scope, reads }) => scope === 'all' && reads.includes(type)),
  )
}

/** The whole list, newest first. `definition`: whether the person sees what happens to the definition. */
export function toldByHand(
  world: SmallWorld,
  history: readonly HistoryOperation[],
  person: HandPerson,
  definition: boolean,
): readonly ToldOperation[] {
  const told = toldOf(world, person)
  const kindOf = new Map(history.map(({ id, kind }) => [id, kind]))
  const undone = new Set(history.map(({ reverts }) => reverts))
  const everybody = seesEverybody(person)
  const list = history
    .map((o): ToldOperation | null => {
      const isDefinition =
        o.kind === 'definition_change' ||
        (o.reverts !== undefined && kindOf.get(o.reverts) === 'definition_change')
      const records = new Set(o.changes.filter(told).map(({ record }) => record.id)).size
      const isShown =
        o.kind === 'membership' ? person.seesPeople : isDefinition ? definition : records > 0
      if (!isShown) return null
      const isNamed = everybody || o.actor === person.userId || o.party === person.me
      // an import goes back part by part, and its upload says when it is gone (decision 0034, contract §2)
      const isImport =
        o.kind === 'import' || (o.reverts !== undefined && kindOf.get(o.reverts) === 'import')
      const isFixed = isDefinition || isImport || o.kind === 'membership'
      return {
        ...{ id: o.id, records, actor: isNamed ? o.actor : 'other' },
        state: isFixed ? 'not_revertible' : undone.has(o.id) ? 'reverted' : 'open',
        revertsId: o.reverts ?? null,
      }
    })
    .filter((o) => o !== null)
    .sort((a, b) => (a.id < b.id ? 1 : -1))
  const shown = new Set(list.map(({ id }) => id))
  return list.map((o) =>
    o.revertsId === null || shown.has(o.revertsId) ? o : { ...o, revertsId: null },
  )
}
