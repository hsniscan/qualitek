import type { ReactElement } from 'react'
import { cellText, type CellView } from '../grid/cell-value.ts'
import { CellContent } from '../grid/CellContent.tsx'
import { ChevronRightIcon } from '../ui/icons.tsx'
import { LinkName } from './CardValue.tsx'
import type { CardKit } from './kit.ts'

export interface RecordLineProps {
  readonly kit: CardKit
  readonly id: string
  readonly name: string | null
  readonly opens: string | undefined
  /** What it is: the name of the link or of the type. Empty: that is clear. */
  readonly what: string
  /** What tells it apart from the others; one with a colour stands at the end of the line. */
  readonly views: readonly CellView[]
}

const isTag = (view: CellView): boolean => view.kind === 'value' && view.tone !== undefined

/** A linked record in a line of its own: its number, and under it what it is. */
export function RecordLine(props: RecordLineProps): ReactElement {
  const { kit, id, name, opens, what, views } = props
  const { context } = kit
  const said = views.filter((view) => !isTag(view)).flatMap((view) => cellText(view, context) ?? [])
  const under = [...(what === '' ? [] : [what]), ...said].join(context.t('list_separator'))
  return (
    <li className="record-line">
      <span className="record-line-name">
        <LinkName {...{ kit, opens }} link={{ id, name }} />
        {under === '' ? null : <span className="muted">{under}</span>}
      </span>
      {views.filter(isTag).map((view, at) => (
        <CellContent key={at} t={context.t} view={view} />
      ))}
      {opens === undefined ? null : <ChevronRightIcon />}
    </li>
  )
}

/** Links this person may not see, or a field that is closed on this record. */
export function ClosedLine({ kit, what }: Pick<RecordLineProps, 'kit' | 'what'>): ReactElement {
  return (
    <li className="record-line">
      <span className="record-line-name">
        <CellContent t={kit.context.t} view={{ kind: 'closed' }} />
        <span className="muted">{what}</span>
      </span>
    </li>
  )
}
