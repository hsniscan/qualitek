import { useLayoutEffect, useRef, type KeyboardEvent, type ReactElement } from 'react'
import type { Locale } from '../messages.ts'
import type { TabCount } from './card-lines.ts'

export interface ShownTab {
  readonly id: string
  readonly name: string
  readonly count: TabCount | 'coming' | null
}

export interface CardTabsProps {
  readonly locale: Locale
  /** What they are, for a screen reader. */
  readonly label: string
  readonly tabs: readonly ShownTab[]
  readonly active: string
  /** The ids of a tab and of what stands under it. */
  readonly idOf: (tab: string) => { readonly tab: string; readonly panel: string }
  readonly onTab: (id: string) => void
}

/** Where a key leads from a place in the row; null: it is no key of the row. */
function placeAfter(key: string, at: number, length: number): number | null {
  if (key === 'ArrowRight') return (at + 1) % length
  if (key === 'ArrowLeft') return (at - 1 + length) % length
  if (key === 'Home') return 0
  return key === 'End' ? length - 1 : null
}

const countText = ({ n, isMore }: TabCount, locale: Locale): string =>
  `${n.toLocaleString(locale)}${isMore ? '+' : ''}`

/** So much of what is beside the open tab is seen: that there is more. */
const BESIDE = 32

export function CardTabs(props: CardTabsProps): ReactElement {
  const { locale, label, tabs, active, idOf, onTab } = props
  const rowRef = useRef<HTMLDivElement>(null)
  // The one that is open is in sight, whoever has opened it: a tab that was just made is the last of the row.
  const names = tabs.map(({ name }) => name).join('\n')
  useLayoutEffect(() => {
    const row = rowRef.current
    const tab = row?.querySelector('[aria-selected="true"]')
    if (row == null || tab == null) return
    const [all, own] = [row.getBoundingClientRect(), tab.getBoundingClientRect()]
    if (own.left < all.left) row.scrollLeft -= all.left - own.left + BESIDE
    else if (own.right > all.right) row.scrollLeft += own.right - all.right + BESIDE
  }, [active, names])
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
    const at = tabs.findIndex(({ id }) => id === active)
    const to = placeAfter(event.key, at, tabs.length)
    const tab = to === null ? undefined : tabs[to]
    if (tab === undefined) return
    event.preventDefault()
    onTab(tab.id)
    rowRef.current?.querySelector<HTMLElement>(`#${CSS.escape(idOf(tab.id).tab)}`)?.focus()
  }
  return (
    <div ref={rowRef} role="tablist" aria-label={label} className="record-tabs">
      {tabs.map(({ id, name, count }) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={idOf(id).tab}
          aria-selected={id === active}
          aria-controls={id === active ? idOf(id).panel : undefined}
          tabIndex={id === active ? 0 : -1}
          onKeyDown={onKeyDown}
          onClick={() => {
            onTab(id)
          }}
        >
          {name}
          {count === null ? null : count === 'coming' ? (
            // Its place is kept: the names do not move when it comes.
            <span className="record-count is-coming" aria-hidden="true" />
          ) : (
            <span className="record-count">{countText(count, locale)}</span>
          )}
        </button>
      ))}
    </div>
  )
}
