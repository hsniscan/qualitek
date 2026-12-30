import type { FieldCode, ValueField } from '@qualitek/engine/records'

// What a cell takes, as far as the page knows it (decision 0024, sections 2 and 7). The answer of the
// server that describes a column is not read here: 6-3c makes a rule of it.

/** A text for each language of the project. */
export type Label = Readonly<Record<string, string>>

export interface CellOption {
  readonly id: string
  readonly label: Label
  /** False: it can no longer be chosen; a cell that has it keeps it. */
  readonly active: boolean
}

export interface CellRule {
  /** As the view names it: text, number, choice, link… */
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
  /** A part of the number people know the record by: written so that two that look alike are alike. */
  readonly inKey?: boolean
  readonly options?: readonly CellOption[]
}

/** The options of a column that can be chosen; undefined: it has none. */
export const openIn = ({ options }: CellRule): readonly string[] | undefined =>
  options?.flatMap(({ id, active }) => (active ? [id] : []))

/** What only the page refuses: the server never sees such a text. */
export const READER_CODES = [
  'dash_is_not_empty',
  'ambiguous_option',
  'ambiguous_number',
  'other_unit',
  'improper_fraction',
  'fraction_does_not_fit',
] as const
export type ReaderCode = (typeof READER_CODES)[number]
export type CellCode = FieldCode | ReaderCode

const LONGEST = { text: 500, long_text: 10_000 } as const

const patterns = new Map<string, RegExp | null>()
/** As the server makes it (compile-field.ts). One that cannot be read refuses nothing here: the server does. */
function regexpOf(pattern: string | undefined): RegExp | null {
  if (pattern === undefined) return null
  const kept = patterns.get(pattern)
  if (kept !== undefined) return kept
  const made = compiled(pattern)
  patterns.set(pattern, made)
  return made
}

function compiled(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, 'u')
  } catch {
    return null
  }
}

/** The field as the check of the server knows it; null for a type whose value is not written as one. */
export function fieldOf(rule: CellRule): ValueField | null {
  const base = { path: '', required: rule.required, visibleWhen: null, preset: null }
  const { type, many = false, decimals = null, min = null, max } = rule
  switch (type) {
    case 'text':
    case 'long_text':
      return {
        ...base,
        type,
        max: max ?? LONGEST[type],
        inKey: rule.inKey === true,
        pattern: regexpOf(rule.pattern),
      }
    case 'number':
      return { ...base, type, min, max: max ?? null, decimals }
    case 'range':
      return { ...base, type, decimals }
    case 'date':
    case 'datetime':
    case 'boolean':
      return { ...base, type }
    case 'choice': {
      const options = new Map((rule.options ?? []).map(({ id, active }) => [id, active]))
      return { ...base, type, many, options }
    }
    default:
      return null
  }
}
