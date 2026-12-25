// Rules, records and undoing at random (decision 0030, "Testler"): after every step the record, its history and what is
// told are what fills-by-hand.ts says, which shares no code with the engine. More of them: FILL_WORLDS=40 FILL_FROM=100.
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { JsonValue } from '@qualitek/definition'
import { pick, randomFrom } from '../records/random.ts'
import {
  appliedByHand,
  CRITERIA_BY_HAND,
  givenByHand,
  seamOf,
  undoneByHand,
  usedByHand,
  writtenByHand,
} from './fills-by-hand.ts'
import type { Did, Held, Norm, RateOf, Row } from './fills-by-hand.ts'
import { brokenIn, filledProject, openFilledDatabase, stayedOf } from './filled-world.ts'
import type { FilledProject } from './filled-world.ts'
import { recordOf } from './write-checks.ts'
import { erased, row } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'

let db: WriteDatabase
beforeAll(async () => {
  db = await openFilledDatabase()
})
afterAll(() => db.close())

const RATES: readonly RateOf[] = [
  { value: 'flat', number: 'flat_rule', of: 'flat', preset: 100 },
  ...['w1', 'w2'].map((item) => ({
    ...{ value: `looks.share[${item}]`, number: `looks.share_rule[${item}]`, of: item },
    preset: null,
  })),
]
const PLACES = [
  ...['seam_no', 'kind', 'size', 'grade', 'made', 'turn', 'words'],
  ...RATES.flatMap(({ value, number }) => [value, number]),
]
const EMPTY: Held = Object.fromEntries(PLACES.map((place) => [place, null]))
const STEPS = 45

interface Dice {
  readonly next: () => number
  readonly pick: <T>(list: readonly T[]) => T
  readonly chance: (of: number) => boolean
}
function diceFrom(seed: number): Dice {
  const next = randomFrom(seed)
  return { next, pick: (list) => pick(next, list), chance: (of) => next() < of }
}

interface HandSeam {
  readonly id: string
  held: Held
  rows: Row[]
  /** Of the rates whose value a person has said and nobody has undone: the truth, beside what the history tells. */
  typed: Record<string, boolean>
}

/** The request that says these places: a place of a group goes into its item. */
function requestOf(says: Held): object {
  const looks: Record<string, object> = {}
  const plain: Record<string, unknown> = {}
  for (const [place, value] of Object.entries(says)) {
    const item = /\[(.+)\]$/u.exec(place)?.[1]
    if (item === undefined) plain[place] = value
    else looks[item] = { share: value }
  }
  return Object.keys(looks).length === 0 ? plain : { ...plain, looks }
}

const normRequest = ({ kinds, min, max, grade, from, rates: { flat, w1, w2 } }: Norm): object => ({
  ...{ kinds: kinds ?? null, size_min: min ?? null, size_max: max ?? null, grade: grade ?? null },
  ...{ made_from: from ?? null, flat: flat ?? null },
  rates: { w1: { percent: w1 ?? null }, w2: { percent: w2 ?? null } },
})

function randomNorm({ pick: one, chance }: Dice, no: string): Norm {
  const rate = (): number | undefined => (chance(0.5) ? one([0, 10, 10, 20, 100]) : undefined)
  return {
    no,
    kinds: chance(0.3) ? one([['red'], ['red', 'blue']]) : undefined,
    min: chance(0.6) ? one([1, 2, 4]) : undefined,
    max: chance(0.4) ? one([2, 4, 5]) : undefined,
    grade: chance(0.25) ? one(['left', 'right']) : undefined,
    from: chance(0.15) ? '2026-02-01' : undefined,
    rates: { flat: rate(), w1: rate(), w2: rate() },
  }
}

function randomSays({ pick: one, chance }: Dice): Held {
  const criteria = [
    ['size', [null, 1, 2, 3, 4, 5]],
    ['kind', [null, 'red', 'blue']],
    ['grade', [null, 'left', 'right']],
    ['made', [null, '2026-01-31', '2026-02-01']],
    ['turn', [1, 2, 3]],
    ['words', ['a', 'b']],
  ] as const
  const says: Record<string, string | number | null> = {}
  if (chance(0.7)) {
    const [place, values] = chance(0.6) ? criteria[0] : one(criteria)
    says[place] = one<string | number | null>(values)
  }
  if (Object.keys(says).length === 0 || chance(0.3))
    says[one(RATES).value] = one([null, 10, 50, 100, 100])
  return says
}

/** What an operation did to one record: who had written each rate before it. */
interface Part {
  readonly seam: HandSeam
  readonly typed: Record<string, boolean>
}

interface Told {
  readonly state: Held
  readonly changes: readonly Omit<Row, 'seq' | 'operation'>[]
}

/** What the database has of a record, and what an operation wrote there. */
async function lookUp(id: string, operation: string | null): Promise<Told> {
  const { rows } = await db.owner.query<{ data: Record<string, JsonValue> }>(
    'select data from record where id = $1',
    [id],
  )
  const data = rows[0]?.data ?? {}
  const state = Object.fromEntries(
    PLACES.map((place) => {
      const [, part = '', item = ''] = /^looks\.(.+)\[(.+)\]$/u.exec(place) ?? []
      const looks = data['looks'] as Record<string, Record<string, JsonValue>> | undefined
      return [place, ((part === '' ? data[place] : looks?.[item]?.[part]) ?? null) as string | null]
    }),
  )
  const { rows: changes } = await db.owner.query<Omit<Row, 'seq' | 'operation'>>(
    `select path || coalesce('[' || item || ']', '') as place, old_value as old, new_value as now, by_engine as "byEngine"
       from record_change where record_id = $1 and operation_id::text = $2 and path not like '@%'`,
    [id, operation],
  )
  return { state, changes }
}

const byPlace = (changes: Did['changes']): readonly string[] =>
  changes
    .map(({ place, old, now, byEngine }) => JSON.stringify([place, old, now, byEngine]))
    .toSorted()

class World {
  readonly p: FilledProject
  readonly random: Dice
  /** Of its own: what else happens does not hang on it. */
  readonly returns: Dice
  readonly norms = new Map<string, Norm>()
  readonly seams: HandSeam[] = []
  readonly reverts = new Map<string, string>()
  /** Operations that can be undone, and what of. */
  open: { readonly operation: string; readonly parts: readonly Part[] }[] = []
  /** Deleted rules, each with what deleted it. */
  readonly gone: { readonly id: string; readonly norm: Norm; readonly operation: string }[] = []
  readonly log: string[] = []
  readonly met = new Set<string>()
  seq = 0
  numbers = 0

  constructor(p: FilledProject, seed: number) {
    this.p = p
    this.random = diceFrom(seed)
    this.returns = diceFrom(seed + 500_000)
  }

  get norm(): readonly Norm[] {
    return [...this.norms.values()]
  }

  private take(seam: HandSeam, operation: string, { held, changes }: Did): void {
    seam.held = held
    seam.rows = [
      ...seam.rows,
      ...changes.map((change) => ({ ...change, operation, seq: (this.seq += 1) })),
    ]
  }

  private async check(seam: HandSeam, operation: string, did: Did): Promise<void> {
    const { state, changes } = await lookUp(seam.id, operation)
    const why = this.log.join('\n')
    expect(state, why).toEqual(did.held)
    expect(byPlace(changes), why).toEqual(byPlace(did.changes))
    for (const { value, number } of RATES)
      if (state[number] !== null) expect(state[value], why).not.toBeNull()
  }

  async changeNorm(): Promise<void> {
    const { random, norms, p, log } = this
    const id = norms.size > 0 && random.chance(0.45) ? random.pick([...norms.keys()]) : null
    // of the last one that went
    const back = this.returns.chance(0.3) ? this.gone.pop() : undefined
    if (back !== undefined) {
      log.push(`rule back ${back.norm.no}`)
      this.met.add('rule back')
      norms.set(back.id, back.norm)
      await p.undo(back.operation)
      const { data } = await recordOf(db.owner, back.id)
      expect(data['norm_no'], log.join('\n')).toBe(back.norm.no)
    } else if (id === null) {
      this.numbers += 1
      const norm = randomNorm(random, `N-${String(this.numbers)}`)
      log.push(`rule ${JSON.stringify(norm)}`)
      norms.set(await p.norm(normRequest(norm)), norm)
    } else if (random.chance(0.4)) {
      const norm = norms.get(id)
      if (norm === undefined) throw new Error('no such rule')
      log.push(`rule gone ${norm.no}`)
      const before = this.seams.some(({ held }) =>
        RATES.some(({ number }) => held[number] === norm.no),
      )
      if (before) this.met.add('rule gone that was used')
      norms.delete(id)
      const { rows } = await db.owner.query<{ version: number }>(
        'select version from record where id = $1',
        [id],
      )
      const operation = await p.did([erased('norm', id, rows[0]?.version ?? 0)])
      this.gone.push({ id, norm, operation })
    } else {
      const norm = randomNorm(random, norms.get(id)?.no ?? '')
      log.push(`rule now ${JSON.stringify(norm)}`)
      norms.set(id, norm)
      await p.set(id, normRequest(norm))
    }
  }

  async openSeam(): Promise<void> {
    const { random, norm: norms, reverts, p } = this
    const says: Held = random.chance(0.5)
      ? { ...randomSays(random), ...randomSays(random) }
      : { size: 2 }
    const seam_no = `S${String(this.seams.length)}`
    const made = row('seam', { seam_no, ...requestOf(says) })
    this.log.push(`${seam_no} opened ${JSON.stringify(says)}`)
    const operation = await p.did([made])
    const seam: HandSeam = { id: made.id, held: EMPTY, rows: [], typed: {} }
    const more = { norms, rates: RATES, rows: [], reverts, isNew: true }
    const did = writtenByHand(EMPTY, { seam_no, ...says }, more)
    for (const { value } of RATES) seam.typed[value] = value in says && says[value] !== null
    this.take(seam, operation, did)
    this.seams.push(seam)
    await this.check(seam, operation, did)
  }

  async write(): Promise<void> {
    const { random, norm: norms, reverts, p } = this
    const seam = random.pick(this.seams)
    const says = randomSays(random)
    this.log.push(`${String(seam.held['seam_no'])} says ${JSON.stringify(says)}`)
    const operation = await p.set(seam.id, requestOf(says))
    const { held, rows, typed } = seam
    const did = writtenByHand(held, says, { norms, rates: RATES, rows, reverts, isNew: false })
    if (did.changes.length === 0) {
      expect(operation, this.log.join('\n')).toBe('nothing')
      return
    }
    this.open.push({ operation, parts: [{ seam, typed }] })
    seam.typed = { ...typed }
    for (const { value } of RATES) {
      const isSaid = value in says && says[value] !== held[value]
      // the value of a person changes only when a person says another one
      if (!isSaid && typed[value] === true) expect(did.held[value]).toBe(held[value])
      if (isSaid) seam.typed[value] = says[value] !== null
    }
    this.take(seam, operation, did)
    await this.check(seam, operation, did)
  }

  /** By the numbers of the rules: how many seams have a value of them. */
  async used(): Promise<void> {
    const told = Object.entries(await this.p.used()).map(([id, n]) => [this.norms.get(id)?.no, n])
    const seams = this.seams.map(({ held }) => held)
    const by = usedByHand(this.norm, seams, RATES)
    if (Object.keys(by).length > 0) this.met.add('used')
    expect(Object.fromEntries(told), this.log.join('\n')).toEqual(by)
  }

  /** The number says what is written, and when it is written there is nothing left. */
  async apply(): Promise<void> {
    const { norm: norms, reverts, p } = this
    const by = { norms, rates: RATES, reverts }
    const dids = this.seams.map((seam) => {
      return { seam, did: appliedByHand(seam.held, { ...by, rows: seam.rows }) }
    })
    const changing = dids.filter(({ did }) => did.changes.length > 0)
    const kept = String(dids.filter(({ did }) => did.kept).length)
    this.log.push('the rules are put to all')
    const why = this.log.join('\n')
    expect(await p.count(), why).toBe(`seam ${String(changing.length)} kept ${kept}`)
    await this.used()
    const operation = await p.apply()
    expect(operation === 'nothing', why).toBe(changing.length === 0)
    expect(await p.count(), why).toBe(`seam 0 kept ${kept}`)
    if (changing.length === 0) return
    this.met.add('applied')
    this.open.push({ operation, parts: changing.map(({ seam }) => ({ seam, typed: seam.typed })) })
    for (const { seam, did } of changing) {
      for (const { value } of RATES)
        if (seam.typed[value] === true) expect(did.held[value], why).toBe(seam.held[value])
      this.take(seam, operation, did)
      await this.check(seam, operation, did)
    }
  }

  async undo(): Promise<void> {
    const { random, norm: norms, reverts, p } = this
    if (this.open.length === 0) return
    const one = random.chance(0.5) ? this.open.at(-1) : random.pick(this.open)
    if (one === undefined) return
    const { operation, parts } = one
    this.log.push(
      ...parts.map(({ seam: { held, rows } }) => {
        const first = rows.find((row) => row.operation === operation)
        return `${String(held['seam_no'])} undoes ${String(first?.seq)}`
      }),
    )
    const by = { norms, rates: RATES, reverts: new Map(reverts) }
    const dids = parts.map((part) => {
      const { held, rows } = part.seam
      return { ...part, did: undoneByHand(held, operation, { ...by, rows }) }
    })
    const undo = await p.undo(operation)
    const why = this.log.join('\n')
    for (const { seam, did } of dids) {
      const told = (stayedOf.get(undo)?.get(seam.id) ?? '').replace(/^changed /u, '').split(',')
      expect(told.filter((text) => text !== '').toSorted(), why).toEqual(
        did.told.map((text) => text.replace('changed ', '')).toSorted(),
      )
    }
    const changing = dids.filter(({ did }) => did.changes.length > 0)
    expect(undo === 'nothing', why).toBe(changing.length === 0)
    if (changing.length === 0) return
    if (parts.length > 1) this.met.add('undone for many')
    this.open = this.open.filter((other) => other !== one)
    this.open.push({
      operation: undo,
      parts: changing.map(({ seam }) => ({ seam, typed: seam.typed })),
    })
    reverts.set(undo, operation)
    for (const { seam, typed, did } of changing)
      await this.undone({ seam, typed }, did, { operation, undo })
  }

  /** One of the records of an operation that was undone. */
  private async undone(
    { seam, typed }: Part,
    did: Did,
    { operation, undo }: { readonly operation: string; readonly undo: string },
  ): Promise<void> {
    const why = this.log.join('\n')
    const { held, rows, typed: before } = seam
    const isLast = rows.at(-1)?.operation === operation
    seam.typed = { ...before }
    for (const { value, number } of RATES) {
      const change = rows.find((r) => r.operation === operation && r.place === value)
      // a rule may give the very value a person had written: then only its number is new
      if (did.held[value] === held[value] && did.held[number] === held[number]) continue
      // the value of a person goes only with the operation that wrote it
      if (before[value] === true) expect(change?.byEngine, why).toBe(false)
      seam.typed[value] =
        change !== undefined &&
        did.held[number] === null &&
        did.held[value] === change.old &&
        typed[value] === true
    }
    this.take(seam, undo, did)
    await this.check(seam, undo, did)
    this.atRest(seam, { operation, undo, isLast, rows })
  }

  /** What has to hold whatever the table of the decision says. */
  private atRest(
    { held, typed, rows: now }: HandSeam,
    {
      operation,
      undo,
      isLast,
      rows,
    }: {
      readonly operation: string
      readonly undo: string
      readonly isLast: boolean
      /** The history as it was before the undoing. */
      readonly rows: readonly Row[]
    },
  ): void {
    const why = this.log.join('\n')
    const own = rows.filter((row) => row.operation === operation)
    if (isLast) {
      this.met.add('last')
      for (const { place, old } of own) expect(held[place], `${why}\n${place}`).toBe(old)
      return
    }
    const first = own[0]?.seq ?? 0
    /** The record before the operation, from its history alone. */
    const before = Object.fromEntries([
      ...PLACES.map((place) => [place, null] as const),
      ...rows.filter(({ seq }) => seq < first).map(({ place, now }) => [place, now] as const),
    ])
    const written = now.filter((row) => row.operation === undo)
    for (const { value, number, of, preset } of RATES) {
      const isChanged = written.some(({ place }) => place === value || place === number)
      if (!isChanged || typed[value] === true) continue
      const isAsBefore = [...CRITERIA_BY_HAND, value, number].every((at) => held[at] === before[at])
      if (isAsBefore) continue
      // it is not as it was, so it is what the rules of today say with the criteria of now
      this.met.add('worked out')
      const given = givenByHand(this.norm, seamOf(held), of)
      const now = [held[value], held[number]]
      const isRight =
        given === null
          ? now[1] === null && (now[0] === null || now[0] === preset)
          : now[0] === given[0] && now[1] === given[1]
      expect(isRight, `${why}\n${value}: ${now.join(' ')}`).toBe(true)
    }
  }
}

const WORLDS = Number(process.env['FILL_WORLDS'] ?? 10)
const FROM = Number(process.env['FILL_FROM'] ?? 1)
const met = new Set<string>()

it.each(Array.from({ length: WORLDS }, (_v, i) => FROM + i))(
  'is what the rules say by hand, whoever wrote what (%i)',
  async (seed) => {
    const p = await filledProject(db)
    const world = new World(p, seed)
    const { random } = world
    await world.openSeam()
    for (let i = 0; i < STEPS; i++) {
      const at = random.next()
      if (at < 0.18) await world.changeNorm()
      else if (at < 0.24) await world.openSeam()
      else if (at < 0.6) await world.write()
      else if (at < 0.68) await world.apply()
      else await world.undo()
    }
    await world.used()
    expect(await brokenIn(db, p.at), world.log.join('\n')).toEqual([])
    for (const one of world.met) met.add(one)
  },
  300_000,
)

it('has met what it is for', () => {
  expect([...met].toSorted()).toEqual([
    ...['applied', 'last', 'rule back', 'rule gone that was used', 'undone for many', 'used'],
    'worked out',
  ])
})
