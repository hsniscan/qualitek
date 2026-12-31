import type { CellValue } from './contract.ts'
import { formatKind, numberCell, type NumberKind } from './cells.ts'

// A number that Excel shows as a name: 1 in the format `000` is 001, 14 in `"K-"000` is K-014. The
// rules follow what Excel itself showed (fixtures/excel-number-formats.xlsx).

/** The kind alone if the format shows plain numbers or dates; most formats do. */
export type CellFormat = NumberKind | NamingFormat

interface NamingFormat {
  readonly code: string
  readonly sections: readonly Section[]
}
interface Place {
  readonly pad: string
}
interface Section {
  readonly kind: NumberKind
  readonly condition: ((value: number) => boolean) | undefined
  readonly parts: readonly (string | Place)[]
  /** `@`: this section is for texts. */
  readonly forText: boolean
  /** `0` before the decimal point. */
  readonly zeros: number
  /** The fixed text before the last digit, without a currency. */
  readonly lead: string
  /** Percent, fraction or exponent: never a name. */
  readonly quantity: boolean
  /** False if the format has something that `fill` cannot show exactly. */
  readonly clear: boolean
}

const TOKEN = /"([^"]*)"?|\\([^])|_([^])|\*([^])|\[([^\]]*)\]|(General)|(E[+-])|([0#?])|([^])/giu
const COLOUR = /^(?:black|blue|cyan|green|magenta|red|white|yellow|color ?\d+)$/i
const CONDITION = /^(<=|>=|<>|<|>|=)\s*(-?\d+(?:\.\d+)?)$/
const CURRENCY = /^(?:TL|TRY|USD|EUR|GBP)$/i
const LETTER_OR_DIGIT = /[\p{L}\d]/u
/** Excel keeps 15 digits. */
const MAX_NAME = 1e15
/** From here on `General` shows an exponent. */
const MAX_GENERAL = 1e11

export function cellFormat(code: string): CellFormat {
  const sections = splitSections(code).map(readSection)
  const [first] = sections
  if (first && first.kind !== 'number' && sections.every((each) => !each.condition)) {
    return first.kind
  }
  if (sections.length === 1 && first?.forText) return 'number'
  return sections.every(isPlain) ? 'number' : { code, sections }
}

/** What Excel shows, if that is a name; the number with its format if the name is not certain. */
export function formattedCell(value: number, format: CellFormat, from1904: boolean): CellValue {
  if (typeof format === 'string') return numberCell(value, format, from1904)
  const unclear = { number: value, format: format.code }
  const section = sectionFor(value, format.sections)
  if (!section) return unclear
  if (section.kind !== 'number') return numberCell(value, section.kind, from1904)
  if (!hasPlaces(section)) {
    // It shows a fixed text, or nothing, in place of the number.
    const matters =
      showsText(section) || format.sections.some((each, at) => isName(each, sample(each, at)))
    return matters ? unclear : value
  }
  if (!isName(section, value)) return value
  if (!section.clear || !Number.isInteger(value) || value < 0 || value >= MAX_NAME) return unclear
  if (/General/i.test(format.code) && value >= MAX_GENERAL) return unclear
  const text = fill(section.parts, value).trim()
  // `-14` would be taken for a negative number, which the cell does not hold.
  return /^-[\d\s]*$/.test(text) ? unclear : { text, number: value }
}

const hasPlaces = ({ parts }: Section): boolean => parts.some((part) => typeof part !== 'string')

function isName({ quantity, zeros, lead }: Section, value: number): boolean {
  if (quantity) return false
  if (zeros >= 2) return true
  if (LETTER_OR_DIGIT.test(lead)) return !CURRENCY.test(lead.trim())
  return value > 0 && lead.includes('-')
}

const showsText = ({ parts }: Section): boolean =>
  parts.some((part) => typeof part === 'string' && LETTER_OR_DIGIT.test(part))

/** A number that the section may be for: the second is for the negative ones, where `-` is a sign. */
const sample = ({ condition }: Section, at: number): number => (at === 0 || condition ? 1 : -1)

const isPlain = (section: Section, at: number): boolean =>
  section.kind === 'number' &&
  (hasPlaces(section) ? !isName(section, sample(section, at)) : !showsText(section))

/** The section that Excel uses for the number; undefined where its choice is not certain. */
function sectionFor(value: number, all: readonly Section[]): Section | undefined {
  const sections = all.slice(0, 3)
  if (sections.at(-1)?.forText) sections.pop()
  const [first, second, third] = sections
  if (!first) return undefined
  if (!first.condition) {
    if (second?.condition) {
      if (third) return undefined
      if (second.condition(value)) return second
      return value > 0 ? first : undefined
    }
    if (third?.condition) return undefined
    if (value < 0) return second ?? first
    return value === 0 ? (third ?? first) : first
  }
  if (first.condition(value)) return first
  if (second?.condition) return second.condition(value) ? second : third
  return third ? undefined : second
}

/** Puts the digits in their places from the right; the first place takes all that are left. */
function fill(parts: readonly (string | Place)[], value: number): string {
  let digits = value === 0 ? '' : String(value)
  let places = parts.filter((part) => typeof part !== 'string').length
  let shown = ''
  for (const part of parts.toReversed()) {
    if (typeof part === 'string') {
      shown = part + shown
      continue
    }
    const from = --places === 0 ? 0 : Math.max(0, digits.length - 1)
    shown = (digits.slice(from) || part.pad) + shown
    digits = digits.slice(0, from)
  }
  return shown
}

function splitSections(code: string): string[] {
  const sections = ['']
  for (const [token] of code.matchAll(TOKEN)) {
    if (token === ';') sections.push('')
    else sections.push((sections.pop() ?? '') + token)
  }
  return sections
}

function readSection(source: string): Section {
  const parts: (string | Place)[] = []
  let condition: Section['condition']
  let forText = false
  let zeros = 0
  let lead = ''
  let waiting = ''
  let quantity = false
  let clear = true
  let afterPoint = false

  const literal = (text: string): void => {
    parts.push(text)
    waiting += text
  }
  const place = (pad: string): void => {
    parts.push({ pad })
    lead += waiting
    waiting = ''
  }
  const bracket = (inside: string): void => {
    const [, sign = '', limit] = CONDITION.exec(inside) ?? []
    if (limit !== undefined) condition = comparison(sign, Number(limit))
    else if (inside.startsWith('$')) {
      const [, currency = '', locale = ''] = /^\$([^-]*)-?(.*)$/u.exec(inside) ?? []
      parts.push(currency)
      // A longer number, or one after a comma, asks for the digits of another script.
      if (/^[\da-f]{5,}$/i.test(locale) || locale.includes(',')) clear = false
    } else if (!COLOUR.test(inside)) clear = false
  }

  for (const [
    token,
    quoted,
    escaped,
    gap,
    repeated,
    inside,
    general,
    exponent,
    digit,
  ] of source.matchAll(TOKEN)) {
    if (quoted !== undefined) literal(quoted)
    else if (escaped !== undefined) literal(escaped)
    else if (gap !== undefined) literal(' ')
    else if (repeated !== undefined) clear = false
    else if (inside !== undefined) bracket(inside)
    else if (general !== undefined) place('0')
    else if (exponent !== undefined || token === '%' || token === '/') quantity = true
    else if (digit !== undefined) {
      if (digit === '0' && !afterPoint) zeros++
      place({ '0': '0', '?': ' ' }[digit] ?? '')
    } else if (token === '@') forText = true
    else if (token === '.' || token === ',') {
      clear = false
      afterPoint ||= token === '.'
    } else {
      // Excel writes a letter only in quotes or escaped.
      if (LETTER_OR_DIGIT.test(token)) clear = false
      literal(token)
    }
  }
  return {
    kind: formatKind(source),
    condition,
    parts,
    forText,
    zeros,
    lead,
    quantity,
    clear,
  }
}

function comparison(sign: string, limit: number): (value: number) => boolean {
  switch (sign) {
    case '<':
      return (value) => value < limit
    case '<=':
      return (value) => value <= limit
    case '>':
      return (value) => value > limit
    case '>=':
      return (value) => value >= limit
    case '<>':
      return (value) => value !== limit
    default:
      return (value) => value === limit
  }
}
