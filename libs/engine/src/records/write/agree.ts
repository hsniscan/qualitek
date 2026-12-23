/**
 * Links that have to say the same (decision 0019 §2, "Bağlar birbiriyle uyuşur"): a record that stands on another one and
 * points to a third that stands on one of the same type stands on the same. The part of drawing 2 is not put on a weld
 * of drawing 1. Where one of the two is empty nothing is asked.
 */
import { errorAt } from '../model/errors.ts'
import type { FieldError } from '../model/errors.ts'
import { targetsOf } from '../model/links.ts'
import type { LinkChange } from '../model/links.ts'
import type { RecordModel } from '../model/types.ts'
import { baseOf } from './facts.ts'

interface OneLink {
  readonly field: string
  readonly to: string
  readonly target: string
}

export interface LinksAsked {
  readonly model: RecordModel
  readonly links: ReadonlyMap<string, LinkChange>
  readonly modelOf: (type: string) => RecordModel | undefined
  /** The record another one stands on (KnownRecord.standsOn). */
  readonly standsOn: (id: string) => string | null
}

/** Only fields with one link: a list says nothing about where the record stands. */
const singleLinks = ({ model, links }: LinksAsked): readonly OneLink[] =>
  [...links].flatMap(([name, change]) => {
    const field = model.fields.get(name)
    const [target] = targetsOf(change)
    return field?.type === 'link' && !field.many && target !== undefined
      ? [{ field: name, to: field.to, target }]
      : []
  })

export function mismatches(asked: LinksAsked): readonly FieldError[] {
  const own = singleLinks(asked)
  return own.flatMap((link) => {
    const base = baseOf(asked.modelOf(link.to))
    const beside = base === null ? [] : own.filter((o) => o !== link && o.to === base.to)
    const ground = asked.standsOn(link.target)
    if (beside.length === 0 || ground === null) return []
    if (beside.some(({ target }) => target === ground)) return []
    return [link, ...beside].map(({ field }) => errorAt({ path: field }, 'link_mismatch'))
  })
}
