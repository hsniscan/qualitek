/**
 * Links that have to say the same (decision 0019 §2, "Bağlar birbiriyle uyuşur"): a record that stands on another one and
 * points to a third that stands on one of the same type stands on the same. The part of drawing 2 is not put on a weld
 * of drawing 1. Where one of the two is empty nothing is asked, and neither when the write changes none of them: what
 * did not fit before does not keep the rest of the record from being written.
 */
import { errorAt } from '../model/errors.ts'
import type { FieldError } from '../model/errors.ts'
import type { RecordModel } from '../model/types.ts'
import { baseOf } from './facts.ts'

export interface SingleLink {
  readonly field: string
  readonly to: string
  readonly target: string
}

export interface LinksAsked {
  /** Of fields with one link: a list says nothing about where the record stands. */
  readonly links: readonly SingleLink[]
  /** Whether the write changes the link of the field. */
  readonly isChanged: (field: string) => boolean
  readonly modelOf: (type: string) => RecordModel | undefined
  /** The record another one stands on when the write is done; null: on none. */
  readonly standsOn: (id: string) => string | null
}

export const singleFields = (model: RecordModel): readonly { field: string; to: string }[] =>
  [...model.fields].flatMap(([field, def]) =>
    def.type === 'link' && !def.many ? [{ field, to: def.to }] : [],
  )

export function mismatches(asked: LinksAsked): readonly FieldError[] {
  const { links, isChanged, modelOf, standsOn } = asked
  return links.flatMap((link) => {
    const base = baseOf(modelOf(link.to))
    const beside = base === null ? [] : links.filter((o) => o !== link && o.to === base.to)
    const both = [link, ...beside]
    if (beside.length === 0 || !both.some(({ field }) => isChanged(field))) return []
    const ground = standsOn(link.target)
    if (ground === null || beside.some(({ target }) => target === ground)) return []
    return both.map(({ field }) => errorAt({ path: field }, 'link_mismatch'))
  })
}
