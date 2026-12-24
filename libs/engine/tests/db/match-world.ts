/**
 * What finding the records of pasted rows is tested on (decision 0027 §2, §3, Y1): joints on a plan, on a piece of it
 * or on none, and sheets with their owner in the number. What a row is answered with is worked out here by rules
 * written for this file: a joint is found by the records it stands on, and never by a stored key. Made up (rule 9).
 */
import { compileAccess, compileRecords, effectiveAccess } from '../../src/index.ts'
import type { RecordReader } from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { change, person, role } from '../support.ts'
import { NUMBERS, numbered, resolvedByHand } from './numbers-world.ts'
import type { Company, Numbered, Part, Who } from './numbers-world.ts'
import { link } from './world.ts'
import type { TestLink, World } from './world.ts'

const need = { required: true }
export const MATCHED = change(
  NUMBERS,
  { at: ['record_types', 'plan', 'fields', 'plan_no', 'required'], set: true },
  { at: ['record_types', 'piece', 'fields', 'plan', 'required'], set: true },
  { at: ['record_types', 'piece', 'fields', 'piece_no', 'required'], set: true },
  { at: ['record_types', 'sheet', 'fields', 'sheet_no', 'required'], set: true },
  { at: ['record_types', 'sheet', 'fields', 'firm', 'required'], set: true },
  { at: ['record_types', 'joint', 'fields', 'plan', 'required'], set: true },
  { at: ['record_types', 'joint', 'fields', 'joint_no', 'required'], set: true },
  { at: ['record_types', 'joint', 'key_history'], set: true },
  // what one role does not see, and what nobody has; days and amounts in a number
  { at: ['record_types', 'joint', 'fields', 'remark'], set: f('text') },
  {
    at: ['record_types', 'visit'],
    set: {
      ...{
        label: { tr: 'x', en: 'x' },
        module: 'jobs',
        key: ['day', 'round'],
        party_field: 'firm',
      },
      fields: { firm: f('party'), day: f('date', need), round: f('number', need) },
    },
  },
  ...['all', 'own', 'reader'].map((name) => ({
    ...{ at: ['roles', name, 'records', 'visit'], set: ['read'] },
  })),
  {
    at: ['roles', 'blind'],
    set: role({
      records: { plan: ['read'], piece: ['read'], joint: ['read', 'update'] },
      hidden_fields: { joint: ['remark', 'joint_no'] },
    }),
  },
)
export const COMPILED = compileAccess(MATCHED)
export const MODELS = compileRecords(MATCHED)

export interface Asker extends Omit<Who, 'role'> {
  readonly role: Who['role'] | 'blind'
}
export const matchReader = (at: World, { role: name, id, us }: Asker): RecordReader => ({
  access: effectiveAccess(COMPILED, person([name], { partyId: us })),
  ...{ models: MODELS, userId: id, at },
})

/** A joint knows what it stands on. */
export interface Joint extends Numbered {
  readonly on: Numbered
  readonly piece: Numbered | null
  readonly no: string
}
export function joint(
  [on, piece, no]: readonly [Numbered, Numbered | null, string],
  companies: readonly Company[],
  more: Partial<Pick<Numbered, 'before' | 'party' | 'deleted'>> = {},
): Joint {
  const own = piece === null ? '' : (piece.parts.at(-1) as string)
  const made = numbered('joint', [own, no], companies, { on, ...more })
  return { ...made, data: { joint_no: no, remark: `of ${no}` }, on, piece, no }
}
export const linksOf = (records: readonly Numbered[]): readonly TestLink[] =>
  records.flatMap((r) => [
    ...(r.on === null ? [] : [link(r, 'plan', r.on)]),
    ...('piece' in r && r.piece !== null ? [link(r, 'piece', r.piece as Numbered)] : []),
  ])

// ----------------------------------------------------------------------------- the answers by hand
export interface Known {
  readonly records: readonly Numbered[]
  readonly companies: readonly Company[]
}
/** An answer without its near ones; `id` stands for the record. */
export interface ByHand {
  readonly is: object
  readonly near: readonly { readonly id: string; readonly key: string; readonly why: string }[]
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

/** The digits and letters of a number, read once with the zeros gone first and once with the blanks gone first. */
function readings(text: string): readonly string[] {
  const noBlanks = (one: string): string =>
    Array.from(one)
      .filter((c) => c !== ' ' && c !== '-')
      .join('')
  const noZeros = (one: string): string => {
    let out = ''
    for (const [n, c] of Array.from(one).entries()) {
      const isDigit = (x: string | undefined): boolean => x !== undefined && x >= '0' && x <= '9'
      if (c === '0' && isDigit(one[n + 1]) && !isDigit(out.at(-1))) continue
      out += c
    }
    return out
  }
  const low = text.toLowerCase()
  return [noBlanks(noZeros(low)), noZeros(noBlanks(low))]
}
const onlyDigits = (text: string): boolean =>
  text !== '' && Array.from(text).every((c) => c >= '0' && c <= '9')
/** What stands behind the letters a number begins with. */
const behindLetters = (text: string): string => {
  const at = Array.from(text).findIndex((c) => c >= '0' && c <= '9')
  return at < 0 ? '' : text.slice(at)
}
const alike = (a: string, b: string): boolean =>
  same(a, b) ||
  readings(a).some((x) =>
    readings(b).some(
      (y) =>
        x === y ||
        (onlyDigits(x) && behindLetters(y) === x) ||
        (onlyDigits(y) && behindLetters(x) === y),
    ),
  )

/** No plan, piece or joint has a company in its number. */
const textsOf = (r: Numbered): readonly string[] =>
  r.parts.map((one) => (typeof one === 'string' ? one : ''))
const nameOf = (r: Numbered): string =>
  textsOf(r)
    .filter((one) => one !== '')
    .join(' / ')
const isJoint = (r: Numbered): r is Joint => r.type === 'joint'

export function matchedByHand(
  known: Known,
  who: Who,
  [plan, piece, no]: readonly [string, string, string],
): ByHand {
  const { records } = known
  const missing = (part: string): object => ({ missing: true, part, links: {} })
  if (plan === '' || no === '') return { is: missing(plan === '' ? 'plan' : 'joint_no'), near: [] }
  const seen = records.filter(
    (r): r is Joint => isJoint(r) && !r.deleted && (who.role !== 'own' || r.party === who.us),
  )
  const onPlan = resolvedByHand(known, who, 'plan', { text: plan })
  const beside = 'id' in onPlan ? { with: { plan: onPlan.id } } : {}
  const onPiece =
    piece === '' ? null : resolvedByHand(known, who, 'piece', { text: piece, ...beside })
  const found = {
    ...('id' in onPlan ? { plan: onPlan } : {}),
    ...(onPiece !== null && 'id' in onPiece ? { piece: onPiece } : {}),
  }
  const recordOf = (one: object): Numbered | undefined =>
    'id' in one ? records.find(({ id }) => id === one.id) : undefined
  const isOld = Object.values(found).some((one) => one.old === true)
  const stop =
    'id' in onPlan
      ? onPiece === null || 'id' in onPiece
        ? null
        : { ...onPiece, part: 'piece' }
      : { ...onPlan, part: 'plan' }
  // what the row says it stands on: the number of today, or else the text itself
  const planNo = (recordOf(onPlan)?.parts[0] ?? plan) as string
  const itsPieceIs = onPiece === null ? undefined : recordOf(onPiece)
  const pieceIs = itsPieceIs === undefined ? piece : nameOf(itsPieceIs)
  // a piece that names a plan of its own: that of the row, however the two are spelled, or another one
  const [itsHead = '', ...itsRest] = pieceIs.split(' / ')
  const isOnIt = itsRest.length > 0 && alike(itsHead, planNo)
  const pieceNo = isOnIt ? itsRest.join(' / ') : pieceIs
  // no number is an earlier one by its spelling alone
  const isSameHead = !isOnIt || same(itsHead, planNo)
  const texts = [planNo, isSameHead ? pieceNo : pieceIs, no] as readonly string[]

  let is: object | null = null
  if (stop === null) {
    const one = seen.find(
      (r) =>
        r.on.id === (onPlan as { id: string }).id &&
        (r.piece?.id ?? null) === ((onPiece as { id: string } | null)?.id ?? null) &&
        same(r.no, no),
    )
    if (one !== undefined) is = { id: one.id, ...(isOld ? { old: true } : {}) }
  }
  if (is === null && (stop === null || ('missing' in stop && !('elsewhere' in stop)))) {
    const had = (parts: readonly Part[]): boolean =>
      parts.length === 3 && parts.every((one, n) => same(one as string, texts[n] as string))
    const once = seen.filter((r) => r.before.some(had))
    const [first] = once
    if (first !== undefined)
      is = once.length === 1 ? { id: first.id, old: true } : { many: true, old: true, links: found }
  }
  is ??=
    stop === null
      ? { missing: true, links: found }
      : { ...('elsewhere' in stop ? { missing: true } : {}), ...stop, links: found }
  const own = 'id' in is ? is.id : null

  const near = seen
    .filter((r) => r.id !== own)
    .flatMap((r) => {
      const [itsPlan, itsPiece, itsNo] = r.parts as readonly [string, string, string]
      if (!alike(itsPlan, planNo) || !alike(itsNo, no)) return []
      const isOneEmpty = (itsPiece === '') !== (pieceNo === '')
      if (!isOneEmpty && !alike(itsPiece, pieceNo)) return []
      return [{ id: r.id, key: nameOf(r), stored: r.key, why: isOneEmpty ? 'empty' : 'spelling' }]
    })
    .toSorted((a, b) =>
      a.why === b.why ? (a.stored < b.stored ? -1 : 1) : a.why === 'spelling' ? -1 : 1,
    )
  return { is, near: near.map(({ id, key, why }) => ({ id, key, why })) }
}
