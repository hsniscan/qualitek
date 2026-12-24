/**
 * What looking numbers up is tested on (decision 0019 §1: `resolve` and the search of every type): plans, the pieces
 * and tags that stand on them, sheets and tags with their owner in the number, and joints that link to all of them. What a person is
 * answered is worked out here by rules written for this file, from the parts of the numbers and not from the stored
 * keys. Everything is made up (rule 9).
 */
import { compileAccess, compileRecords, effectiveAccess } from '../../src/index.ts'
import type { RecordReader, Resolved, TextAsked } from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { change, person, role } from '../support.ts'
import { ENTRY } from '../entry-fixture.ts'
import { record } from './world.ts'
import type { TestRecord, World } from './world.ts'

const label = { tr: 'x', en: 'x' }
const TYPES = ['plan', 'piece', 'sheet', 'tag', 'scrap', 'joint'] as const
const written = {
  ...Object.fromEntries(TYPES.map((type) => [type, ['read']])),
  joint: ['read', 'create', 'update'],
}
const type = (key: readonly string[], fields: object, more: object = {}): object => ({
  ...{ label, module: 'jobs', key, party_field: 'firm' },
  fields: { firm: f('party'), ...fields },
  ...more,
})

export const NUMBERS = change(
  ENTRY,
  { at: ['record_types', 'plan'], set: type(['plan_no'], { plan_no: f('text') }) },
  {
    at: ['record_types', 'piece'],
    set: type(
      ['plan', 'piece_no'],
      { plan: f('link', { to: 'plan' }), piece_no: f('text') },
      { key_history: true },
    ),
  },
  {
    at: ['record_types', 'sheet'],
    set: type(['sheet_no', 'firm'], { sheet_no: f('text') }, { key_history: true }),
  },
  // on a plan, and with its owner in the number
  {
    at: ['record_types', 'tag'],
    set: type(['plan', 'tag_no', 'firm'], { plan: f('link', { to: 'plan' }), tag_no: f('text') }),
  },
  { at: ['record_types', 'scrap'], set: { ...type([], {}), key: undefined } },
  {
    at: ['record_types', 'joint'],
    set: type(['plan', 'piece', 'joint_no'], {
      ...{ plan: f('link', { to: 'plan' }), piece: f('link', { to: 'piece' }) },
      ...{ sheet: f('link', { to: 'sheet' }), scrap: f('link', { to: 'scrap' }) },
      ...{ tag: f('link', { to: 'tag' }) },
      ...{ joint_no: f('text'), boss: f('user'), tester: f('party'), size: f('number') },
    }),
  },
  { at: ['views', 'joints'], remove: true },
  { at: ['modules', 'jobs', 'menu'], set: [] },
  { at: ['roles', 'all'], set: role({ records: written }) },
  { at: ['roles', 'own'], set: role({ party_scope: 'own', records: written }) },
  {
    at: ['roles', 'reader'],
    set: role({ records: { ...written, joint: ['read'] } }),
  },
)
export const COMPILED = compileAccess(NUMBERS)
export const MODELS = compileRecords(NUMBERS)

/** A part of a number: a text, or a company. */
export type Part = string | { readonly party: string }
export interface Numbered extends TestRecord {
  readonly parts: readonly Part[]
  /** The plan it stands on. */
  readonly on: Numbered | null
  /** The numbers it had before. */
  readonly before: readonly (readonly Part[])[]
}
export interface Company {
  readonly id: string
  readonly key: string
  readonly name: string
}

const escaped = (text: string): string =>
  text.replaceAll('\\', '\\\\').replaceAll('|', '\\|').replace(/^@/u, '\\@')
export const keyOf = (parts: readonly Part[], companies: readonly Company[]): string =>
  parts
    .map((part) =>
      typeof part === 'string'
        ? escaped(part)
        : `@${companies.find(({ id }) => id === part.party)?.key ?? ''}`,
    )
    .join('|')

export function numbered(
  typeName: string,
  parts: readonly Part[],
  companies: readonly Company[],
  more: Partial<Pick<Numbered, 'on' | 'before' | 'party' | 'deleted'>> = {},
): Numbered {
  const { on = null, before = [], ...rest } = more
  const whole = [...(on?.parts ?? []), ...parts]
  return {
    ...record(typeName, { key: keyOf(whole, companies), ...rest }),
    ...{ parts: whole, on, before },
  }
}

/** Which record it is, without what it is called: for the tables that are written by hand. */
export const idAlone = (one: Resolved): { readonly id: string } | Resolved =>
  'id' in one ? { id: one.id } : one

export interface Who {
  readonly role: 'all' | 'own' | 'reader'
  readonly id: string
  readonly us: string
}
export function readerOf(at: World, { role: name, id, us }: Who): RecordReader {
  return {
    access: effectiveAccess(COMPILED, person([name], { partyId: us })),
    ...{ models: MODELS, userId: id, at },
  }
}

// ----------------------------------------------------------------------------- the answers by hand
/** Enough for the letters these numbers are made of. */
const same = (text: string): string => text.trim().replace(/ +/gu, ' ').toLowerCase()
/** "P-1/A" and "P-1 / A" are one: a stroke with the blanks around it is a stroke. */
const closed = (text: string): string =>
  same(text)
    .split('/')
    .map((part) => part.trim())
    .join('/')

interface Known {
  readonly records: readonly Numbered[]
  readonly companies: readonly Company[]
}
const sees = ({ role: name, us }: Who, r: Numbered): boolean =>
  !r.deleted && (name !== 'own' || r.party === us)

/** As it is read; null: with a company in it the person is not told of. */
function nameOf(
  parts: readonly Part[],
  companies: readonly Company[],
  told: string | null,
): string | null {
  const texts = parts.map((part) => {
    if (typeof part === 'string') return part
    const found = companies.find(({ id }) => id === part.party)
    return found === undefined || (told !== null && told !== found.id) ? null : found.name
  })
  return texts.includes(null) ? null : texts.filter((text) => text !== '').join(' / ')
}
const numbersOf = (parts: readonly Part[]): string =>
  parts.flatMap((part) => (typeof part === 'string' && part !== '' ? [part] : [])).join(' / ')

export function resolvedByHand(
  { records, companies }: Known,
  who: Who,
  target: string,
  { text, with: row = {} }: TextAsked,
): Resolved {
  const asked = same(text)
  const planId = target === 'piece' || target === 'tag' ? row['plan'] : undefined
  const plan = records.find((r) => r.id === planId && r.type === 'plan' && sees(who, r))
  if (asked === '' || (planId !== undefined && plan === undefined)) return { missing: true }
  const fits = records.filter(
    (r) => r.type === target && sees(who, r) && (plan === undefined || r.on === plan),
  )
  const label = (r: Numbered): string => nameOf(r.parts, companies, null) ?? ''
  const tail = (r: Numbered): readonly Part[] => r.parts.slice(plan?.parts.length ?? 0)
  const told = who.role === 'own' ? who.us : null
  type Test = (name: string | null) => boolean
  // as it is written, and only then without the blanks around its strokes
  const exactly: Test = (name) => name !== null && same(name) === asked
  const loosely: Test = (name) => name !== null && closed(name) === closed(text)
  const isWhole = (r: Numbered, is: Test): boolean =>
    is(nameOf(r.parts, companies, null)) || is(numbersOf(r.parts))
  for (const is of [exactly, loosely]) {
    const whole = (name: (parts: readonly Part[]) => string | null): readonly Numbered[] =>
      fits.filter((r) => is(name(r.parts)))
    const short = (name: (parts: readonly Part[]) => string | null): readonly Numbered[] =>
      plan === undefined ? [] : fits.filter((r) => is(name(tail(r))))
    const shown = (parts: readonly Part[]): string | null => nameOf(parts, companies, null)
    const steps = [whole(shown), short(shown), whole(numbersOf), short(numbersOf)]
    const step = steps.findIndex((all) => all.length > 0)
    // whose whole number it is today, and who stands somewhere else than the row says
    const others = records.filter(
      (r) => r.type === target && sees(who, r) && !fits.includes(r) && isWhole(r, is),
    )
    const isGuess = is === loosely && step % 2 === 1
    if (step >= 0 && (others.length === 0 || !isGuess)) {
      const [one, ...more] = steps[step] as readonly Numbered[]
      return more.length > 0
        ? { many: true }
        : { id: (one as Numbered).id, label: label(one as Numbered) }
    }
    // what is on no plan at all is on no other plan either
    if (others.length > 0)
      return others.some(({ on }) => on !== null) ? { elsewhere: true } : { missing: true }
  }
  // the number of nobody the person sees: one that had it before
  const once = [exactly, loosely]
    .flatMap((is) => [
      fits.filter((r) => r.before.some((parts) => is(nameOf(parts, companies, told)))),
      fits.filter((r) => r.before.some((parts) => is(numbersOf(parts)))),
    ])
    .find((all) => all.length > 0)
  const [found] = once ?? []
  return found !== undefined && once?.length === 1
    ? { id: found.id, label: label(found), old: true }
    : { missing: true }
}

const WITH_HISTORY = ['piece', 'sheet']
/** The ids: those with the whole number, which come first, and those it is a part of. */
export function foundByHand(
  { records }: Known,
  who: Who,
  text: string,
): { readonly whole: readonly string[]; readonly part: readonly string[] } {
  const asked = same(text)
  const numbers = (r: Numbered): readonly string[] =>
    [r.parts, ...(WITH_HISTORY.includes(r.type) ? r.before : [])].map((parts) =>
      same(numbersOf(parts)),
    )
  const seen = records.filter((r) => asked !== '' && r.type !== 'scrap' && sees(who, r))
  const whole = seen.filter((r) => numbers(r).includes(asked))
  const part = seen.filter(
    (r) =>
      asked.length >= 3 && !whole.includes(r) && numbers(r).some((name) => name.includes(asked)),
  )
  return { whole: whole.map(({ id }) => id), part: part.map(({ id }) => id) }
}
