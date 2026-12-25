/**
 * What a number that is not there may have been meant to be, worked out here by rules written for this file (decision
 * 0024 §10.4): from the parts the test gave the records and who may see them, never from the stored keys or alike.ts.
 */
import { compileAccess, compileRecords, effectiveAccess } from '../../src/index.ts'
import type { RecordReader } from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { change, person, role } from '../support.ts'
import { NUMBERS } from './numbers-world.ts'
import type { Numbered } from './numbers-world.ts'
import type { World } from './world.ts'

const records = {
  ...{ plan: ['read', 'create'], piece: ['read', 'create'], tag: ['read', 'create'] },
  ...{ sheet: ['read', 'create'], joint: ['read', 'create', 'update'] },
}
const DEFINITION = change(
  NUMBERS,
  { at: ['roles', 'all'], set: role({ records }) },
  { at: ['roles', 'own'], set: role({ party_scope: 'own', records }) },
  {
    at: ['roles', 'blind'],
    set: role({ records, hidden_fields: { joint: ['plan', 'plan_too'] } }),
  },
  // fills in joints and opens nothing they stand on
  {
    at: ['roles', 'filler'],
    set: role({ records: { ...records, plan: ['read'], piece: ['read'] } }),
  },
  { at: ['record_types', 'plan', 'describe'], set: ['firm'] },
  // a second one that may say on which plan the piece stands
  { at: ['record_types', 'joint', 'fields', 'plan_too'], set: f('link', { to: 'plan' }) },
)
const [COMPILED, MODELS] = [compileAccess(DEFINITION), compileRecords(DEFINITION)]

export interface Near {
  readonly role: 'all' | 'own' | 'blind' | 'filler'
  readonly us: string
  readonly me: string
}
export const nearReader = (at: World, { role: name, us, me }: Near): RecordReader => ({
  access: effectiveAccess(COMPILED, person([name], { partyId: us })),
  ...{ models: MODELS, userId: me, at },
})
export const seesNear = ({ role: name, us }: Near, r: Numbered): boolean =>
  !r.deleted && (name !== 'own' || r.party === us)

/** No number of these tests has a company in it. */
export const textsOf = ({ parts }: Numbered): readonly string[] =>
  parts.map((part) => (typeof part === 'string' ? part : ''))
export const numberOf = (r: Numbered): string => textsOf(r).at(-1) ?? ''

const LETTER = /^\p{L}$/u
/** The runs of digits as numbers, and every other sign that is no separator, one after the other. */
function readSigns(text: string): readonly (bigint | string)[] {
  const signs = Array.from(text.trim()).map((sign) => {
    if ('İIıi'.includes(sign)) return 'i'
    return sign === '–' ? '-' : sign.toLowerCase()
  })
  const read: (bigint | string)[] = []
  let run = ''
  const close = (): void => {
    if (run !== '') read.push(BigInt(run))
    run = ''
  }
  signs.forEach((sign, n) => {
    const [before = '', after = ''] = [signs[n - 1], signs[n + 1]]
    const isDigit = '0123456789'.includes(after) && after !== '' && !LETTER.test(before)
    const meant = isDigit && sign === 'o' ? '0' : isDigit && sign === 'i' ? '1' : sign
    if ('0123456789'.includes(meant)) {
      run += meant
      return
    }
    close()
    if (!' .-_'.includes(meant)) read.push(meant)
  })
  close()
  return read
}
const isEqual = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((one, n) => one === b[n])
const digitsOf = (text: string): readonly unknown[] =>
  readSigns(text).filter((sign) => typeof sign === 'bigint')
const looksLike = (a: string, b: string): boolean =>
  a.length === b.length &&
  Array.from(a).every(
    (sign, n) => sign === b[n] || (/[0-9]/u.test(sign) && /[0-9]/u.test(b[n] ?? '')),
  )

export interface NearAnswer {
  readonly same: readonly string[]
  readonly meant: readonly string[]
  readonly like: string | null
}
const NONE: NearAnswer = { same: [], meant: [], like: null }

/** `ranks`: where each name stands among all of the project, as the database puts them; the typed one too. */
export function nearByHand(
  all: readonly Numbered[],
  who: Near,
  target: 'plan' | 'piece',
  asked: { readonly text: string; readonly plan?: string | undefined },
  ranks: ReadonlyMap<string, number>,
): NearAnswer {
  const text = asked.text.trim().replace(/ +/gu, ' ')
  const plan = all.find((r) => r.type === 'plan' && r.id === asked.plan && seesNear(who, r))
  if (text === '' || (target === 'piece' && plan === undefined)) return NONE
  const nameOf = (parts: readonly string[]): string => parts.join('|')
  const rankOf = (r: Numbered): number => ranks.get(nameOf(textsOf(r))) ?? NaN
  const seen = all
    .filter((r) => r.type === target && seesNear(who, r))
    .toSorted((a, b) => rankOf(a) - rankOf(b))
  const own = target === 'plan' ? seen : seen.filter((r) => r.on?.id === plan?.id)
  const signs = readSigns(text)
  if (signs.length === 0) return NONE
  const same = own.filter((r) => isEqual(readSigns(numberOf(r)), signs))
  if (same.length > 0) return { ...NONE, same: same.slice(0, 3).map(({ id }) => id) }
  const place =
    ranks.get(
      nameOf([...(target === 'piece' ? (plan === undefined ? [] : textsOf(plan)) : []), text]),
    ) ?? NaN
  const [below, above] = [
    seen.filter((r) => rankOf(r) <= place).slice(-100),
    seen.filter((r) => rankOf(r) > place).slice(0, 100),
  ]
  const near = [...below, ...above]
  if (near.length === 0 || near.some((r) => looksLike(numberOf(r), text))) return NONE
  const digits = digitsOf(text)
  const meant = own.filter((r) => digits.length > 0 && isEqual(digitsOf(numberOf(r)), digits))
  if (meant.length > 0) return { ...NONE, meant: meant.slice(0, 3).map(({ id }) => id) }
  const closest = below.at(-1) ?? above[0]
  return { ...NONE, like: closest === undefined ? null : numberOf(closest) }
}
