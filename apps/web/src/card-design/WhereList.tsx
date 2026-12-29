import { useEffect, useId, useRef, type KeyboardEvent, type ReactElement } from 'react'
import type { CardDesign } from '../api/card-design-client.ts'
import type { Locale } from '../messages.ts'
import { GENERAL, targetsOf, type CardDraft } from './card-draft.ts'
import { boxText, tabText } from './card-text.ts'
import { sayCardDesign, sayCount } from './messages-card-design.ts'

export interface WhereListProps {
  readonly locale: Locale
  readonly design: CardDesign
  readonly draft: CardDraft
  readonly chosen: readonly string[]
  /** For a moment nothing is taken: the list has come to lie where something else was pressed. */
  readonly isQuiet: boolean
  readonly onMove: (box: string) => void
  /** Into a new box of this tab; null: of a new one. */
  readonly onNew: (tab: string | null) => void
  readonly onClose: () => void
}

/** Where a key leads in the list; null: it is no key of it. */
function placeAfter(key: string, at: number, length: number): number | null {
  if (key === 'ArrowDown') return (at + 1) % length
  if (key === 'ArrowUp') return (at - 1 + length) % length
  if (key === 'Home') return 0
  return key === 'End' ? length - 1 : null
}

/** "4 alan hangi başlığın altına taşınsın?": every box that takes them, tab by tab, a new one in each, and a new tab. */
export function WhereList(props: WhereListProps): ReactElement {
  const { locale, design, draft, chosen, isQuiet, onMove, onNew, onClose } = props
  const say = sayCardDesign(locale)
  const id = useId()
  const part = (name: string | number): string => `${id}-${String(name)}`
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('button:not(.is-here)')?.focus()
  }, [])
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Tab') {
      event.preventDefault()
      onClose()
      return
    }
    const all = [...(listRef.current?.querySelectorAll('button') ?? [])]
    const at = all.findIndex((one) => one === document.activeElement)
    const to = placeAfter(event.key, at, all.length)
    if (to === null) return
    event.preventDefault()
    all[to]?.focus()
  }
  return (
    <>
      {/* A press anywhere else closes the list, and does nothing else. */}
      <div
        className="card-where-behind"
        onClick={() => {
          if (!isQuiet) onClose()
        }}
      />
      <div
        ref={listRef}
        role="menu"
        tabIndex={-1}
        className="popover card-where"
        aria-labelledby={part('title')}
        onKeyDown={onKeyDown}
      >
        <p id={part('title')} role="presentation">
          {sayCount(locale, 'where', chosen.length)}
        </p>
        {targetsOf(design, draft, chosen).map((tab, n) => (
          <div key={tab.key} role="group" aria-labelledby={part(n)}>
            <p id={part(n)} role="presentation" className="card-where-tab">
              {say('tab', { name: tabText(tab, locale) })}
            </p>
            {tab.boxes.map((box) => (
              <button
                key={box.key}
                type="button"
                role="menuitem"
                tabIndex={-1}
                className={box.takes ? undefined : 'is-here'}
                aria-disabled={isQuiet || !box.takes}
                onClick={() => {
                  if (box.takes) onMove(box.key)
                }}
              >
                <span>{boxText(box.key, box, locale)}</span>
                {box.isHere || box.isOff ? (
                  <small>
                    {[
                      ...(box.isOff ? [say('off')] : []),
                      ...(box.isHere ? [say('here')] : []),
                    ].join(', ')}
                  </small>
                ) : null}
              </button>
            ))}
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              className="is-new"
              aria-disabled={isQuiet}
              onClick={() => {
                onNew(tab.key)
              }}
            >
              {tab.key === GENERAL
                ? say('new_box_general')
                : say('new_box', { name: tabText(tab, locale) })}
            </button>
          </div>
        ))}
        <button
          type="button"
          role="menuitem"
          tabIndex={-1}
          className="is-new is-tab"
          aria-disabled={isQuiet}
          onClick={() => {
            onNew(null)
          }}
        >
          {say('new_tab')}
        </button>
      </div>
    </>
  )
}
