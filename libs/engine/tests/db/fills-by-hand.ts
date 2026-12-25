/**
 * What the rows of a rule table give a record, and what becomes of a record and its history, worked out by hand from
 * docs/03 ("Hangi satır sayılır") and decision 0030 §2, §4 and §6. It shares no code with the engine and is as plain as
 * it can be: one loop after the other. When a rule of the decision changes, this changes by hand as well.
 */
export interface Norm {
  /** 'N-12' */
  readonly no: string
  readonly kinds?: readonly string[] | undefined
  readonly min?: number | undefined
  readonly max?: number | undefined
  readonly grade?: string | undefined
  readonly from?: string | undefined
  /** By 'flat' or the id of an item. */
  readonly rates: Readonly<Record<string, number | undefined>>
}

export interface Seam {
  readonly kind: string | null
  readonly size: number | null
  readonly grade: string | null
  readonly made: string | null
}

/** [value, number of the rule] */
export type Rate = readonly [number | null, string | null]

const numberIn = (no: string): number => Number(no.slice(no.indexOf('-') + 1))

export function fitsByHand(norm: Norm, seam: Seam): boolean {
  if (norm.kinds !== undefined && norm.kinds.length > 0) {
    if (seam.kind === null) return false
    if (!norm.kinds.includes(seam.kind)) return false
  }
  if (norm.min !== undefined) {
    if (seam.size === null) return false
    if (seam.size < norm.min) return false
  }
  if (norm.max !== undefined) {
    if (seam.size === null) return false
    if (seam.size > norm.max) return false
  }
  if (norm.grade !== undefined) {
    if (seam.grade !== norm.grade) return false
  }
  if (norm.from !== undefined) {
    if (seam.made === null) return false
    if (Date.parse(seam.made) < Date.parse(norm.from)) return false
  }
  return true
}

/** The highest rate of those that fit; of the same ones the lowest number. Null: no rule says anything. */
export function givenByHand(norms: readonly Norm[], seam: Seam, of: string): Rate | null {
  let best: { rate: number; no: string } | null = null
  for (const norm of norms) {
    const rate = norm.rates[of]
    if (rate === undefined) continue
    if (!fitsByHand(norm, seam)) continue
    if (best === null || rate > best.rate) best = { rate, no: norm.no }
    else if (rate === best.rate && numberIn(norm.no) < numberIn(best.no))
      best = { rate, no: norm.no }
  }
  return best === null ? null : [best.rate, best.no]
}

export type OwnerByHand = 'rule' | 'nobody' | 'default' | 'person'

/** §2: what a rule leaves of a rate. `preset`: the default of the field. */
export function filledByHand(
  rate: Rate,
  owner: OwnerByHand,
  given: Rate | null,
  { active, preset }: { active: boolean; preset: number | null },
): Rate {
  if (!active) return rate
  if (owner === 'person') return rate
  if (given !== null) return given
  if (owner === 'rule') return [preset, null]
  return rate
}

/** One change of one place of the history, as it is stored. */
export interface Row {
  readonly seq: number
  readonly operation: string
  readonly place: string
  readonly old: unknown
  readonly now: unknown
  readonly byEngine: boolean
}
export type Reverts = ReadonlyMap<string, string>

/** The changes of a value, back from the last one, that leave it as it is; and whether undoing worked it out. */
function back(
  rows: readonly Row[],
  reverts: Reverts,
  value: number,
): { path: Row[]; workedOut: boolean } {
  const path: Row[] = []
  let left = [...rows]
  while (left.length > 0) {
    const last = left[left.length - 1] as Row
    if (last.now !== value) return { path, workedOut: false }
    path.push(last)
    const undone = reverts.get(last.operation)
    if (undone === undefined) return { path, workedOut: false }
    const first = rows.find((row) => row.operation === undone)
    if (first === undefined || first.old !== value) return { path, workedOut: true }
    left = left.filter((row) => row.seq < first.seq)
  }
  return { path: [], workedOut: false }
}

/** §4, of the rows of the place of the value. `before`: as it was when this change was made. */
export function ownerByHand(
  [value, no]: Rate,
  preset: number | null,
  rows: readonly Row[],
  reverts: Reverts,
  before = Infinity,
): OwnerByHand {
  if (no !== null) return 'rule'
  if (value === null) return 'nobody'
  if (value !== preset) return 'person'
  const { path, workedOut } = back(
    rows.filter(({ seq }) => seq < before),
    reverts,
    value,
  )
  if (workedOut) return 'default'
  const last = path[path.length - 1]
  return last !== undefined && last.byEngine ? 'default' : 'person'
}

/** §6: does the value of today still come from the operation, or from before it when it did not write the value? */
export function standsByHand(
  rows: readonly Row[],
  reverts: Reverts,
  value: number,
  { operation, first }: { operation: string; first: number },
): boolean {
  if (rows.some((row) => row.operation === operation))
    return back(rows, reverts, value).path.some((row) => row.operation === operation)
  // nobody has written it since, or what they wrote was undone again
  const { path } = back(rows, reverts, value)
  const start = path[path.length - 1]
  const undone = start === undefined ? undefined : reverts.get(start.operation)
  const from = rows.find((row) => row.operation === undone)
  return (
    path.some((row) => row.seq < first) ||
    rows.every((row) => row.seq < first) ||
    (from !== undefined && from.old === value && rows.every((row) => row.seq >= from.seq))
  )
}

// ------------------------------------------------------------------ a whole record, written and undone
/** What a record holds, by the names its history has for the places: 'size', 'looks.share[w1]'. */
export type Held = Readonly<Record<string, string | number | null>>

/** The rates of a record: the place of the value, that of the number, the rate of a rule, and the default. */
export interface RateOf {
  readonly value: string
  readonly number: string
  readonly of: string
  readonly preset: number | null
}

export const CRITERIA_BY_HAND = ['kind', 'size', 'grade', 'made']
const OTHERS = [...CRITERIA_BY_HAND, 'turn', 'words']

export const seamOf = (held: Held): Seam => ({
  kind: held['kind'] as string | null,
  size: held['size'] as number | null,
  grade: held['grade'] as string | null,
  made: held['made'] as string | null,
})
const rateIn = (held: Held, rate: RateOf): Rate => [
  held[rate.value] as number | null,
  held[rate.number] as string | null,
]

/** What a write or an undoing does to a record: the places that change, each with whether the engine wrote it. */
export interface Did {
  readonly held: Held
  readonly changes: readonly Omit<Row, 'seq' | 'operation'>[]
  /** 'changed size': places that stay as they are although the operation had changed them. */
  readonly told: readonly string[]
}

const differences = (
  before: Held,
  after: Held,
  byEngine: (place: string) => boolean,
): Did['changes'] =>
  Object.keys(before).flatMap((place) => {
    const [old, now] = [before[place] ?? null, after[place] ?? null]
    return old === now ? [] : [{ place, old, now, byEngine: byEngine(place) }]
  })

/** §2, §3: a person writes `says`. `isNew`: with the defaults of the fields that are not named. */
export function writtenByHand(
  before: Held,
  says: Held,
  {
    norms,
    rates,
    rows,
    reverts,
    isNew,
  }: {
    readonly norms: readonly Norm[]
    readonly rates: readonly RateOf[]
    readonly rows: readonly Row[]
    readonly reverts: Reverts
    readonly isNew: boolean
  },
): Did {
  const after: Record<string, string | number | null> = { ...before, ...says }
  const byPerson = new Set<string>()
  for (const place of Object.keys(says)) if (after[place] !== before[place]) byPerson.add(place)
  const runs = isNew || [...CRITERIA_BY_HAND, 'turn'].some((place) => byPerson.has(place))
  for (const rate of rates) {
    const isSaid = isNew ? rate.value in says : byPerson.has(rate.value)
    if (isSaid) {
      after[rate.number] = null
      continue
    }
    if (isNew) after[rate.value] = rate.preset
    if (!runs) continue
    const now = rateIn(after, rate)
    const own = rows.filter(({ place }) => place === rate.value)
    const owner = isNew
      ? rate.preset === null
        ? 'nobody'
        : 'default'
      : ownerByHand(now, rate.preset, own, reverts)
    const given = givenByHand(norms, seamOf(after), rate.of)
    const next = filledByHand(now, owner, given, { active: true, preset: rate.preset })
    ;[after[rate.value], after[rate.number]] = next
  }
  return { held: after, told: [], changes: differences(before, after, (at) => !byPerson.has(at)) }
}

/** §5: the rules are put to a record that stands. `kept`: a rule says another value than the one a person has written. */
export function appliedByHand(
  held: Held,
  {
    norms,
    rates,
    rows,
    reverts,
  }: {
    readonly norms: readonly Norm[]
    readonly rates: readonly RateOf[]
    readonly rows: readonly Row[]
    readonly reverts: Reverts
  },
): Did & { readonly kept: boolean } {
  const after: Record<string, string | number | null> = { ...held }
  let kept = false
  for (const rate of rates) {
    const now = rateIn(held, rate)
    const own = rows.filter(({ place }) => place === rate.value)
    const owner = ownerByHand(now, rate.preset, own, reverts)
    const given = givenByHand(norms, seamOf(held), rate.of)
    if (owner === 'person' && given !== null && given[0] !== now[0]) kept = true
    const next = filledByHand(now, owner, given, { active: true, preset: rate.preset })
    ;[after[rate.value], after[rate.number]] = next
  }
  return { held: after, told: [], kept, changes: differences(held, after, () => true) }
}

/** Decision 0023, NK-3 §7: how many records have a value of each rule; one with several of them counts once. */
export function usedByHand(
  norms: readonly Norm[],
  records: readonly Held[],
  rates: readonly RateOf[],
): Readonly<Record<string, number>> {
  const used: Record<string, number> = {}
  for (const { no } of norms) {
    let n = 0
    for (const held of records) {
      let has = false
      for (const rate of rates) if (held[rate.number] === no) has = true
      if (has) n += 1
    }
    if (n > 0) used[no] = n
  }
  return used
}

/** §6. `rows`: the whole history of the record, those of the operation as well. */
export function undoneByHand(
  held: Held,
  operation: string,
  {
    norms,
    rates,
    rows,
    reverts,
  }: {
    readonly norms: readonly Norm[]
    readonly rates: readonly RateOf[]
    readonly rows: readonly Row[]
    readonly reverts: Reverts
  },
): Did {
  const own = rows.filter((row) => row.operation === operation)
  const first = Math.min(...own.map(({ seq }) => seq))
  const last = Math.max(...own.map(({ seq }) => seq))
  const changeOf = (place: string): Row | undefined => own.find((row) => row.place === place)
  /** What the operation left there: the old value of the first change after it, or what stands there. */
  const leftIn = (place: string): unknown => {
    const change = changeOf(place)
    if (change !== undefined) return change.now
    const later = rows.find((row) => row.place === place && row.seq > last)
    return later === undefined ? held[place] : later.old
  }
  const beforeIn = (place: string): unknown => {
    const change = changeOf(place)
    return change === undefined ? leftIn(place) : change.old
  }
  const after: Record<string, string | number | null> = { ...held }
  const told: string[] = []
  for (const place of OTHERS) {
    const change = changeOf(place)
    if (change === undefined) continue
    if (held[place] === change.now) after[place] = change.old as string | number | null
    else told.push(`changed ${place}`)
  }
  const comesBack = CRITERIA_BY_HAND.some((place) => after[place] !== held[place])
  const inPlace = CRITERIA_BY_HAND.every((place) => after[place] === beforeIn(place))
  for (const rate of rates) {
    const history = rows.filter(({ place }) => place === rate.value)
    const now = rateIn(held, rate)
    const owner = ownerByHand(now, rate.preset, history, reverts)
    const [value, number] = [changeOf(rate.value), changeOf(rate.number)]
    const old: Rate = [
      beforeIn(rate.value) as number | null,
      beforeIn(rate.number) as string | null,
    ]
    let isWhole = now[0] === leftIn(rate.value) && now[1] === leftIn(rate.number)
    if (owner === 'person' && now[0] !== null)
      isWhole = isWhole && standsByHand(history, reverts, now[0], { operation, first })
    const wrote = value !== undefined || number !== undefined
    const again = (from: Rate, whose: OwnerByHand): Rate =>
      filledByHand(from, whose, givenByHand(norms, seamOf(after), rate.of), {
        ...{ active: true, preset: rate.preset },
      })
    const back = (): Rate => {
      const from = wrote ? old : now
      const whose = wrote ? ownerByHand(old, rate.preset, history, reverts, first) : owner
      if (inPlace || whose === 'person') return from
      return again(from, whose)
    }
    let next: Rate = now
    if (comesBack) {
      if (isWhole) next = back()
      else if (owner !== 'person') next = again(now, owner)
    } else if (value !== undefined && !value.byEngine) {
      if (isWhole) next = back()
    } else if (wrote && CRITERIA_BY_HAND.every((place) => changeOf(place) === undefined)) {
      if (isWhole && inPlace) next = old
    }
    ;[after[rate.value], after[rate.number]] = next
    if (wrote && (next[0] !== old[0] || next[1] !== old[1]))
      told.push(`changed ${value === undefined ? rate.number : rate.value}`)
  }
  return {
    ...{ held: after, told },
    changes: differences(held, after, (place) => changeOf(place)?.byEngine ?? true),
  }
}
