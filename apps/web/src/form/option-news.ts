import { useState } from 'react'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { formText } from './messages-form.ts'
import type { Entry, FormField, Label } from './types.ts'

const NONE: ReadonlyMap<string, Label> = new Map()

/**
 * What has become of an option since it was chosen in an open window (decision 0031, 6b-4): it is called something else
 * now, or it is gone with the change that had added it. Unsaid, two names that were exchanged would have another value
 * saved than the one that was read. Null: nothing.
 */
export function useOptionNews(
  { rule: { options } }: FormField,
  entry: Entry | undefined,
  locale: Locale,
): string | null {
  /** What each was called when it was chosen. */
  const [held, setHeld] = useState(NONE)
  if (options === undefined) return null
  const now = typeof entry === 'object' ? entry : []
  const labelNow = (id: string): Label | undefined => options.find((one) => one.id === id)?.label
  const next = new Map(
    now.flatMap((id): [string, Label][] => {
      const label = held.get(id) ?? labelNow(id)
      return label === undefined ? [] : [[id, label]]
    }),
  )
  if (next.size !== held.size || [...next.keys()].some((id) => !held.has(id))) setHeld(next)
  const news = [...next].flatMap(([id, before]) => {
    const label = labelNow(id)
    if (label === undefined) return [formText(locale, 'option_undone')]
    const [was, name] = [labelText(before, locale, id), labelText(label, locale, id)]
    return was === name ? [] : [formText(locale, 'option_renamed', { was, name })]
  })
  return news.length === 0 ? null : [...new Set(news)].join(' ')
}
