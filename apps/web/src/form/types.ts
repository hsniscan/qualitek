import type { JsonObject, LookupMatch, Sentence } from '@qualitek/engine/records'
import type { GridColumn } from '../grid/types.ts'

// What the window of a record is drawn from (decision 0023, section 3): the `form` view of a kind of
// record as one person is given it. A field that is closed to the person is not in it. The window
// knows no kind of record by name; every word that is about one comes from here.

/** A text for each language of the project. */
export type Label = Readonly<Record<string, string>>

export interface FormOption {
  readonly id: string
  readonly label: Label
  /** Where there is little room, and in the sentence. */
  readonly short?: Label
  /** False: it can no longer be chosen. */
  readonly active: boolean
}

/** What a field takes. The names are those of the rule of a cell (grid/write/cell-rule.ts). */
export interface ValueRule {
  /** As the definition calls it. */
  readonly type: string
  readonly required: boolean
  readonly unit?: string
  readonly many?: boolean
  readonly decimals?: number
  /** Of a number. */
  readonly min?: number
  /** Of a number; of a text its length. */
  readonly max?: number
  readonly pattern?: string
  readonly inKey?: boolean
  readonly options?: readonly FormOption[]
}

export interface FormField {
  /** As an answer of the server names it: field, or group.field with the item it is of. */
  readonly path: string
  readonly item?: string
  /** The place of a link that has places, from 0. */
  readonly slot?: number
  /** Only in a window made of the card (card-form.ts): the value as the card has it, by which it is written. */
  readonly column?: GridColumn
  /** What it is called where nothing stands over it; left out: `label` says enough. */
  readonly name?: Label
  /** With `column`: what records, companies and people are called, by id. */
  readonly names?: Map<string, string>
  /** Of a field of a group: the name of the item. */
  readonly label: Label
  readonly help?: Label
  /** What leaving it empty says ("All"). */
  readonly emptyLabel?: Label
  /** Under its box: a value to be taken with one press. Only the page that opens the window gives one. */
  readonly offer?: { readonly text: string; readonly entry: Entry }
  /** In place of its box: what it says in a record in which this person may not write it (over-record.ts). */
  readonly fixed?: string
  /** A short text: two of them share a line. */
  readonly isShort?: true
  readonly rule: ValueRule
}

export interface FormSection {
  readonly label?: Label
  /** Few records need it: a button with its name stands for it until it is pressed. */
  readonly folded?: true
  readonly fields: readonly FormField[]
}

/** Two numbers that are the ends of one range: `from` and `to` of a rule that looks records of this kind up. */
export interface FormRange {
  /** What is measured. */
  readonly label: Label
  /** Paths. */
  readonly from: string
  readonly to: string
}

/**
 * As one person is given it. A path that is closed to the person is nowhere in it: not in a section, not in `ranges`
 * or `oneOf`, and `sentence` is null when it could say one. The answer of the server is read by whoever looks at it,
 * so leaving something out only on the screen would tell its name.
 */
export interface FormDefinition {
  readonly recordType: string
  /** What one such record is called. */
  readonly recordLabel: Label
  readonly label: Label
  readonly description?: Label
  readonly sections: readonly FormSection[]
  readonly ranges: readonly FormRange[]
  /** Paths of the values the rules take from such a record: one without any of them says nothing. Empty: no such rule. */
  readonly oneOf: readonly string[]
  /** 'reads_as' of the view; null: it has none, or could say a field that is closed to the person. */
  readonly sentence: Sentence | null
  /** How rules look such records up: which others can fit the same record as this one (overlap-text.ts). */
  readonly lookups: readonly LookupMatch[]
  /**
   * Fields of the form this person sees and the window has no place for, as those of an item that is out of use: of a
   * record that is there it is said that there is more. Left out where there is none.
   */
  readonly elsewhere?: readonly Pick<FormField, 'path' | 'item'>[]
  /** The day it is in the project: a window with days in it reads them by that. */
  readonly today?: string
}

/** A record of this kind that is there already, as far as the rules look at it. */
export interface OtherRow {
  readonly id: string
  readonly key: string | null
  readonly values: JsonObject
}

/** What stands in a field: a text as it was typed, or the options that are chosen. */
export type Entry = string | readonly string[]
/** By the key of the field (draft.ts); one that is not there is empty. */
export type Draft = Readonly<Record<string, Entry>>
