import { useLayoutEffect, useRef } from 'react'
import type { CardLayout } from '../api/card-schemas.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'

export interface NewTab {
  /** Of the change it was made with: it is opened once. */
  readonly id: string
  /** What it is called, by which it is found: the id it is saved under is not known. */
  readonly name: string
}

/**
 * When the card was arranged anew (decision 0032, 7c) its tabs may have other ids: they stay in the one that is called as
 * the one they were in, or go to the one they have just made. `open`: the chosen tab.
 */
export function useStandingTab(
  layout: CardLayout | null,
  open: string,
  newTab: NewTab | null,
  onTab: (id: string) => void,
  locale: Locale,
): void {
  const before = useRef<{ type: string; id: string; name: string } | null>(null)
  const ledTo = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (layout === null) return
    const { type, tabs } = layout
    const nameOf = (label: CardLayout['label'] | null): string => labelText(label ?? {}, locale, '')
    const called = (name: string): string | undefined =>
      tabs.find(({ label }) => label !== null && nameOf(label) === name)?.id
    const made = newTab !== null && ledTo.current !== newTab.id ? called(newTab.name) : undefined
    const own = tabs.find(({ id }) => id === open)
    const last = before.current
    const same =
      own === undefined && last?.type === type && last.id === open && last.name !== ''
        ? called(last.name)
        : undefined
    if (made !== undefined) ledTo.current = newTab?.id ?? null
    else if (own !== undefined) before.current = { type, id: own.id, name: nameOf(own.label) }
    const to = made ?? same
    if (to !== undefined) onTab(to)
  }, [layout, open, newTab, onTab, locale])
}
