import { useContext, type ReactElement } from 'react'
import '../../styles/grid-open.css'
import type { Locale } from '../../messages.ts'
import { labelText } from '../../ui/show.ts'
import type { CellContext } from '../cell-value.ts'
import { OpenRecord } from '../open-record.ts'
import { keepFocus } from '../StatusRow.tsx'
import type { WriteStatusProps } from '../writing.ts'
import type { CellWrites } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'
import { openText } from './messages-open.ts'
import type { MissingWaited } from './openings.ts'
import { missingText } from './problem-lines.ts'
import type { LinkingSeen, Unused } from './sought.ts'

// What the line under the table says of numbers no record has (decision 0024, sections 10.2 and 10.5): which one it is
// and who waits for it, and what became of them once there is such a record. Nothing opens by itself.

export interface MissingStatusProps extends Pick<
  WriteStatusProps,
  'context' | 'isListOpen' | 'onList' | 'wayTo'
> {
  readonly writes: CellWrites
  readonly missing: readonly MissingWaited[]
}

/** The question: one number with its button, or how many there are and the list of them. */
export function MissingStatus(props: MissingStatusProps): ReactElement {
  const { writes, context, missing, isListOpen, onList, wayTo } = props
  const { locale } = context
  const open = useContext(OpenRecord)
  const [only, ...more] = missing
  const text = missingText(missing, locale)
  const [first] = only?.waiting ?? []
  const go =
    first === undefined
      ? null
      : wayTo({ record: first.record, path: first.path, key: writes.nameOf(first.record) })
  return (
    <>
      <span role="status" className="write-asks">
        {more.length === 0 ? text : null}
      </span>
      {more.length > 0 ? (
        <button
          type="button"
          className="write-problems is-question"
          aria-expanded={isListOpen}
          onClick={() => {
            onList(!isListOpen)
          }}
        >
          {text}
        </button>
      ) : null}
      {only === undefined || more.length > 0 ? null : (
        // The person stays where they stand: what is in an open box is written by the press, as by any other.
        <span className="write-asks-actions" onMouseDown={keepFocus}>
          {open === null ? null : (
            <button
              type="button"
              className="button-primary"
              onClick={() => {
                open(only)
              }}
            >
              {openText(locale, 'open', {
                type: labelText(only.opens.label, locale, only.opens.type),
              })}
            </button>
          )}
          {go === null ? null : (
            <button type="button" className="button-secondary" onClick={go}>
              {cellsText(locale, 'go')}
            </button>
          )}
        </span>
      )}
    </>
  )
}

const counted = (
  locale: Locale,
  of: 'opened' | 'linked' | 'left',
  n: number,
  number = '',
): string => openText(locale, n === 1 ? `${of}_one` : `${of}_rows`, { n, number })

function unusedText({ label, mine, theirs }: Unused, locale: Locale): string {
  const said = { label: labelText(label, locale, ''), mine }
  if (theirs === undefined) return openText(locale, 'unused', said)
  if (theirs === null) return openText(locale, 'unused_empty', said)
  return openText(locale, 'unused_other', { ...said, theirs })
}

export function linkingText(linking: LinkingSeen, { locale }: Pick<CellContext, 'locale'>): string {
  const { how, number, linked, left, unused } = linking
  const first = ((): string => {
    if (how === 'unseen') return openText(locale, 'unseen', { number })
    if (how === 'stood') return openText(locale, linked === 0 ? 'stood' : 'stood_rows', { number })
    if (how === 'opened')
      return linked === 0
        ? openText(locale, 'opened', { number })
        : counted(locale, 'opened', linked, number)
    if (linked > 0) return counted(locale, 'linked', linked, number)
    return how === 'again' ? openText(locale, 'still_not_there', { number }) : ''
  })()
  const isSaid = left === 0 || (how === 'again' && linked === 0)
  return [
    first,
    ...unused.map((one) => unusedText(one, locale)),
    isSaid ? '' : counted(locale, 'left', left),
  ]
    .filter((text) => text !== '')
    .join(' ')
}

/** After the server has said of all of them whether they are linked. */
export function LinkingStatus({
  writes,
  context,
  onList,
}: Pick<MissingStatusProps, 'writes' | 'context' | 'onList'>): ReactElement | null {
  const { linking } = writes.seen()
  if (linking === null || linking.isOpen || linking.view !== writes.view.id) return null
  const { how, linked, left } = linking
  const text = linkingText(linking, context)
  return (
    <>
      <span role="status" key={linking.id} className="write-linked">
        {text}
      </span>
      {left === 0 || (how === 'again' && linked === 0) ? null : (
        <button
          type="button"
          className="button-quiet"
          onClick={() => {
            onList(true)
          }}
        >
          {openText(context.locale, 'show')}
        </button>
      )}
    </>
  )
}
