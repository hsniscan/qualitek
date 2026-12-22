// The bodies of the people and invitation requests (decision 0013 §12). The page knows only the
// field and rule pairs of that section's table, so no other pair is ever produced here. Problems
// name the field and the rule, never the value.
import { trimLabel } from '@qualitek/db/auth-rules'
import { emailRule, trimAsciiWhitespace } from '../auth/validation.ts'
import { parseId } from '../projects/ids.ts'
import { labelRule, type Field, type Rule, type Validated } from '../projects/validation.ts'
import { PARTY_KINDS, type PartyKind } from './views.ts'

/** Longest party name, in code points (decision 0013 §4). */
export const PARTY_NAME_MAX = 120
/** Most roles one person holds in a project (decision 0013 §3). */
export const ROLES_MAX = 10
/** An id of the definition (`$defs/id` of schema/definition.schema.json). */
const ROLE_KEY = /^[a-z][a-z0-9_]{0,63}$/

type Read<T> = { readonly value: T } | { readonly rule: Rule }

interface FieldReader<T> {
  /** The field a problem is reported under. */
  readonly field: Field
  readonly read: (value: unknown) => Read<T>
}

const absent = (value: unknown): boolean => value === undefined || value === null

const idAs = (field: Field, whenAbsent: Rule): FieldReader<string> => ({
  field,
  read: (value) => {
    if (absent(value)) return { rule: whenAbsent }
    const id = parseId(value)
    return id === null ? { rule: 'invalid' } : { value: id }
  },
})

/** The record's own id, and every id the page sends by itself (not a field of any form). */
const id = idAs('id', 'invalid')
const partyId = idAs('partyId', 'required')

/** null is an answer of its own here: no party, which the database accepts from an owner only. */
const partyIdOrNone: FieldReader<string | null> = {
  field: 'partyId',
  read: (value) => (value === null ? { value: null } : partyId.read(value)),
}

/**
 * How the page saw the member. Not a field of the form, so a page that leaves it out hears of it as
 * of the ids it sends by itself.
 */
const seenActive: FieldReader<boolean> = {
  field: 'id',
  read: (value) => (typeof value === 'boolean' ? { value } : { rule: 'invalid' }),
}

const partyName: FieldReader<string> = {
  field: 'name',
  read: (value) => {
    if (absent(value)) return { rule: 'required' }
    if (typeof value !== 'string') return { rule: 'invalid_characters' }
    const name = trimLabel(value).normalize('NFC')
    const rule = labelRule(PARTY_NAME_MAX)(name)
    return rule === null ? { value: name } : { rule }
  },
}

const partyKind: FieldReader<PartyKind> = {
  field: 'kind',
  read: (value) => {
    if (absent(value) || value === '') return { rule: 'required' }
    const kind = PARTY_KINDS.find((known) => known === value)
    return kind === undefined ? { rule: 'invalid' } : { value: kind }
  },
}

/** The registration's own rule, so an invitation can always be accepted; it has one name more. */
const email: FieldReader<string> = {
  field: 'email',
  read: (value) => {
    if (absent(value)) return { rule: 'required' }
    if (typeof value !== 'string') return { rule: 'invalid' }
    const address = trimAsciiWhitespace(value)
    const rule = emailRule(address)
    if (rule === null) return { value: address }
    return { rule: rule === 'required' || rule === 'too_long' ? rule : 'invalid' }
  },
}

const isRoleKey = (value: unknown): value is string =>
  typeof value === 'string' && ROLE_KEY.test(value)

const roleKeys: FieldReader<readonly string[]> = {
  field: 'roleKeys',
  read: (value) => {
    if (absent(value)) return { rule: 'required' }
    if (!Array.isArray(value)) return { rule: 'invalid' }
    const items: readonly unknown[] = value
    if (items.length === 0) return { rule: 'required' }
    if (items.length > ROLES_MAX || !items.every(isRoleKey)) return { rule: 'invalid' }
    return new Set(items).size === items.length ? { value: items } : { rule: 'invalid' }
  },
}

type Readers<I> = { readonly [K in keyof I]: FieldReader<I[K]> }

/** Reads each key of the body with its reader; every problem is reported, in the readers' order. */
const bodyOf =
  <I extends object>(readers: Readers<I>) =>
  (body: Record<string, unknown>): Validated<I> => {
    const read = Object.entries<FieldReader<unknown>>(readers).map(([key, reader]) => ({
      key,
      field: reader.field,
      result: reader.read(body[key]),
    }))
    const fields = read.flatMap(({ field, result }) =>
      'rule' in result ? [{ field, rule: result.rule }] : [],
    )
    if (fields.length > 0) return { ok: false, fields }
    const entries = read.map(({ key, result }) => [key, 'value' in result ? result.value : null])
    return { ok: true, value: Object.fromEntries(entries) as I }
  }

export interface PartyInput {
  readonly id: string
  readonly name: string
  readonly kind: PartyKind
}

export interface PartyChange {
  readonly partyId: string
  readonly name: string
  readonly kind: PartyKind
}

export interface InvitationInput {
  readonly id: string
  readonly email: string
  readonly roleKeys: readonly string[]
  readonly partyId: string
}

export interface RoleChoice {
  readonly roleKeys: readonly string[]
  readonly partyId: string | null
}

export interface MemberChange extends RoleChoice {
  readonly memberId: string
  /**
   * Whether the page showed the member as active. When that is no longer so nothing is written: a
   * form left open would otherwise let somebody in again who was removed in the meantime (§7).
   */
  readonly expectActive: boolean
}

export const validateParty = bodyOf<PartyInput>({ id, name: partyName, kind: partyKind })
export const validatePartyChange = bodyOf<PartyChange>({
  partyId: id,
  name: partyName,
  kind: partyKind,
})
export const validateInvitation = bodyOf<InvitationInput>({ id, email, roleKeys, partyId })
export const validateInvitationId = bodyOf<{ readonly invitationId: string }>({ invitationId: id })
export const validateMemberChange = bodyOf<MemberChange>({
  memberId: id,
  roleKeys,
  partyId: partyIdOrNone,
  expectActive: seenActive,
})
export const validateMemberId = bodyOf<{ readonly memberId: string }>({ memberId: id })
export const validateRoleChoice = bodyOf<RoleChoice>({ roleKeys, partyId: partyIdOrNone })
export const validateUserId = bodyOf<{ readonly userId: string }>({ userId: id })
