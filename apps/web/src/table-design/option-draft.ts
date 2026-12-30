import { foldKey } from '@qualitek/engine/records'

// The options somebody writes for one column (decision 0031, "6b-3'ün tarifi"), before they are asked for. The server
// checks all of it again.

/** `id`: of the box alone, so that it stays the same one while it is moved; it is never sent. */
export interface OwnOption {
  readonly id: string
  readonly name: string
}

export const MIN_OPTIONS = 2
export const MAX_OPTIONS = 30

/** As many boxes as it takes, to be written in. */
export const BLANK_OPTIONS: readonly OwnOption[] = Array.from({ length: MIN_OPTIONS }, (_, i) => ({
  ...{ id: `blank-${String(i + 1)}`, name: '' },
}))

/** As the server compares two names: without case, width and spare spaces. */
export const looks = (name: string): string =>
  foldKey(name.normalize('NFKC').trim().replaceAll(/\s+/gu, ' ')).toLowerCase()

export const isBlank = ({ name }: OwnOption): boolean => name.trim() === ''
/** What is sent: a box nobody wrote in is not an option. */
export const writtenIn = (options: readonly OwnOption[]): readonly string[] =>
  options.filter((one) => !isBlank(one)).map(({ name }) => name.trim())

/** Another box under one of them, or at the end; the same boxes where there are as many as can be. */
export function withBox(
  options: readonly OwnOption[],
  after: string | null,
): { readonly options: readonly OwnOption[]; readonly id: string | null } {
  if (options.length >= MAX_OPTIONS) return { options, id: null }
  const id = crypto.randomUUID()
  const at = options.findIndex((one) => one.id === after)
  const place = at === -1 ? options.length : at + 1
  return { options: options.toSpliced(place, 0, { id, name: '' }), id }
}

/** What was copied from several cells or lines, one name each. */
export const linesOf = (text: string): readonly string[] =>
  text.split(/[\r\n\t]+/u).flatMap((line) => (line.trim() === '' ? [] : [line.trim()]))

/** One name to a box: from this one on into those that are empty, and into new ones under the last that was written. */
export function withLines(
  options: readonly OwnOption[],
  id: string,
  lines: readonly string[],
  max = MAX_OPTIONS,
): readonly OwnOption[] {
  const start = options.findIndex((one) => one.id === id)
  if (start === -1) return options
  return lines.reduce<{ readonly all: readonly OwnOption[]; readonly at: number }>(
    ({ all, at }, name) => {
      const box = all[at]
      if (box !== undefined && isBlank(box))
        return { all: all.with(at, { ...box, name }), at: at + 1 }
      if (all.length >= max) return { all, at }
      // Under a box that is written in already.
      const place = at === start ? at + 1 : at
      return {
        all: all.toSpliced(place, 0, { id: crypto.randomUUID(), name }),
        at: place + 1,
      }
    },
    { all: options, at: start },
  ).all
}

/** `at`: how many of the others stand before it. */
export function movedTo(
  options: readonly OwnOption[],
  id: string,
  at: number,
): readonly OwnOption[] {
  const one = options.find((option) => option.id === id)
  return one === undefined
    ? options
    : options.filter((option) => option !== one).toSpliced(at, 0, one)
}
