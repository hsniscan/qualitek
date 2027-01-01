/**
 * The record types of a definition version as the record functions read them (decision 0019 §0). Types only. No name of
 * a type, field or option is written anywhere here (rule 1).
 */
import type { JsonValue } from '@qualitek/definition'
import type { Condition } from './condition.ts'
import type { FieldCode } from './errors.ts'
import type { Fill } from './fills.ts'
import type { PlaceText } from './place-text.ts'

interface FieldBase {
  /** As in a role's field list. */
  readonly path: string
  readonly required: boolean
  /** When the field is asked for; it is written all the same. */
  readonly visibleWhen: Condition | null
}

/** Of a field that holds one value, written as it stands in `data`. */
interface ValueBase extends FieldBase {
  /** Written into a new record when the request does not name the field; null: nothing is. */
  readonly preset: JsonValue | null
  /** A rule writes it beside a value, to say which row the value came from: no request does, whoever may edit it. */
  readonly byRule?: true
}

export interface TextField extends ValueBase {
  readonly type: 'text' | 'long_text'
  readonly max: number
  /** Part of the key of its record type: written so that two that look alike are alike. */
  readonly inKey: boolean
  readonly pattern: RegExp | null
}

export interface NumberField extends ValueBase {
  readonly type: 'number'
  readonly min: number | null
  readonly max: number | null
  readonly decimals: number | null
}

export interface TimeField extends ValueBase {
  readonly type: 'date' | 'datetime'
  /** The day on which something was done: one that is still to come is warned of by the page, and is kept. */
  readonly happened?: true
}

export interface YesNoField extends ValueBase {
  readonly type: 'boolean'
}

export interface ChoiceField extends ValueBase {
  readonly type: 'choice'
  readonly many: boolean
  /** Option -> whether it can still be chosen, in the order of the list. */
  readonly options: ReadonlyMap<string, boolean>
}

export interface PartyField extends ValueBase {
  readonly type: 'party'
}

export interface UserField extends ValueBase {
  readonly type: 'user'
  /** The person must have one of them; null: anybody of the project. */
  readonly roles: readonly string[] | null
}

export interface FileField extends ValueBase {
  readonly type: 'file'
  readonly many: boolean
}

export interface RangeField extends ValueBase {
  readonly type: 'range'
  readonly decimals: number | null
}

export type ValueField =
  | TextField
  | NumberField
  | TimeField
  | YesNoField
  | ChoiceField
  | PartyField
  | UserField
  | FileField
  | RangeField

/** What a condition or a filter compares a value as; null: it only asks whether there is one. */
export type ReadAs =
  | 'link'
  | 'text'
  | 'number'
  | 'date'
  | 'datetime'
  | 'boolean'
  | 'choice'
  | 'party'
  | 'user'
  | 'any'
  | null

/** A field no request writes. */
export interface ClosedField extends FieldBase {
  readonly type: 'closed'
  /** `field_read_only`: the engine writes it; `not_supported`: nobody does yet. */
  readonly code: Extract<FieldCode, 'field_read_only' | 'not_supported'>
  readonly readAs: ReadAs
  /** Of an automatic number; null for every other field and for a pattern that is not one. */
  readonly numbered: NumberPattern | null
  /**
   * Of a value gathered from other records that an upload may write (`importable`, decision 0034 §5): the field as that
   * value is read and checked. Null: nothing stands in the record itself. Only the upload and undoing write it.
   */
  readonly loaded: ValueField | null
}

/** `prefix`, then the number with at least `digits` digits, then `suffix`. */
export interface NumberPattern {
  readonly prefix: string
  readonly digits: number
  readonly suffix: string
}

/** A field that stands inside another one: in a group, beside a link, in a column. */
export type PartField = ValueField | ClosedField
export type PartFields = ReadonlyMap<string, PartField>

export interface LinkField extends FieldBase {
  readonly type: 'link'
  readonly to: string
  readonly many: boolean
  readonly max: number | null
  /** Numbered places, 0 to max - 1; an empty one stays where it is. */
  readonly slots: boolean
  /** What each place is called, in every language (`placeNames`); empty without places. */
  readonly places: readonly PlaceText[]
  readonly through: PartFields
}

export interface TableField extends FieldBase {
  readonly type: 'table'
  /** The options that are its rows -> whether one can still begin, in the order of the list; null: added freely. */
  readonly rows: ReadonlyMap<string, boolean> | null
  readonly columns: PartFields
}

export interface GroupField extends FieldBase {
  readonly type: 'group'
  readonly items: ReadonlyMap<string, GroupItem>
}

export interface GroupItem {
  /** False: the option is out of use, and only a record that has values in it keeps the item. */
  readonly active: boolean
  /** Not every item has all the fields of the group. */
  readonly fields: PartFields
}

export type RecordField = ValueField | ClosedField | LinkField | TableField | GroupField

// ----------------------------------------------------------------------------- the key
export interface KeyPart {
  readonly field: string
  readonly as: 'value' | 'party' | 'link'
  /** Of a link: the part before it that its target's key may begin with again; null: none can. */
  readonly repeats: number | null
  /** How many empty parts stand for no link: as many as a target gives, so that the parts after it keep their place. */
  readonly empties: number
}

/** Why records of a type cannot be written with this definition; reading goes on. */
export type NotReady =
  | 'pattern'
  | 'default'
  /** The default is an option that can no longer be chosen: none is written, and writing goes on. */
  | 'default_inactive'
  | 'number_pattern'
  | 'option_list'
  | 'link_target'
  | 'key_field'
  | 'key_cycle'
  /** The key goes through a link to a type that has none, or whose own is not ready. */
  | 'key_target'
  /** Two different records could get one key: its links give now more parts, now fewer. */
  | 'key_ambiguous'

/** For the log of the server: names of the definition, never a value of a record. */
export interface RecordProblem {
  readonly type: string
  readonly path: string
  readonly reason: NotReady
}

export interface RecordModel {
  readonly id: string
  /** Groups stand among the fields; an item is found through its group. */
  readonly fields: ReadonlyMap<string, RecordField>
  /** The fields of the type itself that are no link, table or group. */
  readonly plain: PartFields
  /** The parts of the key in order; empty: records of the type have no name of their own. */
  readonly key: readonly KeyPart[]
  readonly keyHistory: boolean
  readonly partyField: string | null
  /** False: writing is answered with type_not_ready. */
  readonly ready: boolean
}

/** The key of `type` goes through its link `field`. */
export interface KeyUse {
  readonly type: string
  readonly field: string
}

/** Why a rule that looks rows up does not run (decision 0030 §1); its type is written all the same. */
export type IdleReason =
  | 'operation'
  | 'trigger'
  | 'when'
  | 'table'
  | 'criterion'
  | 'target'
  /** Nothing it writes beside the value says for sure that a rule wrote it. */
  | 'number'
  /** Another rule writes, or looks up by, what this one writes. */
  | 'chain'
  /** It runs, and one item of a group it writes into has the value and no place to say which rule wrote it. */
  | 'item'

/** For the log of the server, as RecordProblem. */
export interface IdleRule {
  readonly type: string
  readonly rule: string
  readonly reason: IdleReason
  /** With 'item': the one that is not filled in. */
  readonly item?: string
}

/** An ordinary field of a record, or of an item of a group in it. */
export interface DoubtAsked {
  /** As in a view. */
  readonly path: string
  readonly field: PartField
  readonly item: string | null
}

/** What is doubtful of a record (doubts.ts). */
export interface Doubt {
  /** The id of the rule, or AHEAD. */
  readonly rule: string
  /** What an approval of it is kept under (approvals.ts): the rule, or AHEAD with the path. */
  readonly key: string
  /** Of `when`: an approval holds for the condition it was given under. */
  readonly digest: string
  /** What the rule says of it (`message`); empty of AHEAD, which the page has the words for. */
  readonly message: Readonly<Record<string, string>>
  /** Where the mark stands. */
  readonly paths: readonly string[]
  /** Every field `when` asks: only whoever sees all of them on the record is told. */
  readonly asks: readonly DoubtAsked[]
  /** Holds where it is doubtful. */
  readonly when: Condition
}

/** A definition version. Shared by every request; nothing in it can be changed. */
export interface CompiledRecords {
  readonly types: ReadonlyMap<string, RecordModel>
  /** Types that have a key, each after those its key goes through: the order in which keys are worked out again. */
  readonly keyOrder: readonly string[]
  /** Type -> the types whose key goes through a link to it. */
  readonly keyUses: ReadonlyMap<string, readonly KeyUse[]>
  /** View -> the condition its rows always meet; only of the views that have one. */
  readonly views: ReadonlyMap<string, Condition>
  /** Record type -> what may be doubtful of its records; only of types that have something. */
  readonly doubts: ReadonlyMap<string, readonly Doubt[]>
  readonly problems: readonly RecordProblem[]
  /** Record type -> the rules that fill its fields in when it is written (fills.ts); only of types that have one. */
  readonly fills: ReadonlyMap<string, readonly Fill[]>
  readonly idleRules: readonly IdleRule[]
  /** The rule tables every rule of which runs. */
  readonly appliedTables: ReadonlySet<string>
}
