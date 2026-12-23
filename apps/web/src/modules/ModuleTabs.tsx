import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { Translate } from '../messages.ts'
import { followLink } from '../routing/routing.ts'
import { Disclosure } from '../ui/Disclosure.tsx'
import { ChevronDownIcon } from '../ui/icons.tsx'
import { fittingTabs } from './fitting-tabs.ts'
import { useTabSpace } from './use-tab-space.ts'

export interface ModuleTab {
  readonly id: string
  readonly name: string
  readonly href: string
}

export interface ModuleTabsProps {
  readonly t: Translate
  /** What the tabs belong to. */
  readonly module: string
  readonly tabs: readonly ModuleTab[]
  /** The id of the open one. */
  readonly active: string
}

/**
 * The views of a module, each with an address of its own: a list of links. Those that do not fit
 * are behind "Diğer"; the open one is always in the row, so a view chosen there moves into it and
 * takes the focus with it.
 */
export function ModuleTabs({ t, module, tabs, active }: ModuleTabsProps): ReactElement {
  const rowRef = useRef<HTMLElement>(null)
  const activeRef = useRef<HTMLAnchorElement>(null)
  const space = useTabSpace(rowRef, tabs.map(({ name }) => name).join('\n'))
  const place = tabs.findIndex(({ id }) => id === active)
  const inRow = new Set(fittingTabs(tabs.length, place, space))
  const others = tabs.filter((_, index) => !inRow.has(index))

  // The link that was pressed is gone with the list: the focus goes on in the row.
  const [followed, setFollowed] = useState(0)
  useEffect(() => {
    if (followed > 0) activeRef.current?.focus()
  }, [followed])

  return (
    <nav ref={rowRef} className="tabs" aria-label={t('module_tabs_label', { module })}>
      <ul>
        {tabs.map(({ id, name, href }, index) => (
          <li key={id} className={inRow.has(index) ? 'tab' : 'tab tab-out'}>
            <a
              ref={id === active ? activeRef : undefined}
              href={href}
              title={name}
              aria-current={id === active ? 'page' : undefined}
              onClick={followLink}
            >
              {name}
            </a>
          </li>
        ))}
      </ul>
      {others.length === 0 ? null : (
        <Disclosure
          className="tabs-more"
          buttonClass="tabs-more-button"
          button={
            <>
              {t('module_tabs_more')}
              <ChevronDownIcon />
            </>
          }
          onFollow={() => {
            setFollowed((count) => count + 1)
          }}
        >
          <ul className="popover-list">
            {others.map(({ id, name, href }) => (
              <li key={id}>
                <a className="popover-item" href={href} onClick={followLink}>
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </nav>
  )
}
