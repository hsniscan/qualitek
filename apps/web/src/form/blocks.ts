import type { FormField, FormRange, FormSection } from './types.ts'

// How the fields of a section stand together, from nothing but their kinds: the ends of a range are one
// thing with two boxes, numbers that follow each other share a line.

/** Up to so many options stand side by side; more open under a button. */
const MOST_CHIPS = 8

export type Block =
  | {
      readonly kind: 'range'
      readonly range: FormRange
      readonly from: FormField
      readonly to: FormField
    }
  | { readonly kind: 'numbers'; readonly fields: readonly FormField[] }
  /** `fixed`: a text and no box. */
  | {
      readonly kind: 'chips' | 'list' | 'text' | 'names' | 'closed' | 'fixed'
      readonly field: FormField
    }

/** Options with a short name are few and known by it; those of a list that grows have none. */
const areChips = ({ rule: { options = [], many } }: FormField): boolean =>
  many === true &&
  options.length <= MOST_CHIPS &&
  options.some((option) => option.short !== undefined)

function kindOf(field: FormField): Exclude<Block['kind'], 'range' | 'numbers'> {
  if (field.fixed !== undefined) return 'fixed'
  switch (field.rule.type) {
    case 'choice':
      return areChips(field) ? 'chips' : 'list'
    case 'text':
    case 'long_text':
      return 'text'
    case 'boolean':
      return field.column === undefined ? 'closed' : 'list'
    case 'date':
    case 'range':
      return field.column === undefined ? 'closed' : 'text'
    case 'link':
    case 'party':
    case 'user':
      return field.column === undefined ? 'closed' : 'names'
    default:
      return 'closed'
  }
}

const isNumber = ({ rule, fixed }: FormField): boolean =>
  rule.type === 'number' && fixed === undefined

export function blocksOf({ fields }: FormSection, ranges: readonly FormRange[]): readonly Block[] {
  const at = (path: string): FormField | undefined =>
    fields.find((field) => field.path === path && isNumber(field))
  const whole = ranges.flatMap((range) => {
    const [from, to] = [at(range.from), at(range.to)]
    return from === undefined || to === undefined
      ? []
      : [{ kind: 'range', range, from, to } as const]
  })
  return fields.reduce<readonly Block[]>((blocks, field) => {
    const range = whole.find(({ from, to }) => from === field || to === field)
    // it stands where the first of its ends does
    if (range !== undefined) return blocks.includes(range) ? blocks : [...blocks, range]
    if (!isNumber(field)) return [...blocks, { kind: kindOf(field), field }]
    const last = blocks.at(-1)
    return last?.kind === 'numbers'
      ? [...blocks.slice(0, -1), { ...last, fields: [...last.fields, field] }]
      : [...blocks, { kind: 'numbers', fields: [field] }]
  }, [])
}
