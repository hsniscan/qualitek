import type { MouseEvent, ReactElement, ReactNode } from 'react'
import type { CardField } from '../api/card-schemas.ts'
import { CellContent } from '../grid/CellContent.tsx'
import { cellText, type CellView } from '../grid/cell-value.ts'
import { Mark } from '../grid/marks/Mark.tsx'
import { doubtText, misfitWhy } from '../grid/marks/marks.ts'
import { labelText } from '../ui/show.ts'
import { apartColumn } from './card-columns.ts'
import { linksOf, type LinkedHere } from './card-links.ts'
import type { CardAt } from './card-reader.ts'
import { throughView, viewOf, type ValuesOnCard } from './card-value.ts'
import { CardWaits } from './CardWaits.tsx'
import { DoubtActs } from './DoubtActs.tsx'
import type { CardKit } from './kit.ts'
import { WrittenValue } from './WrittenValue.tsx'

/** What the browser does with a link of its own: another tab, another window. */
const isForBrowser = (event: MouseEvent): boolean =>
  event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey

/** A link with the address of the card of the record; pressed as usual it opens in this one. */
export function RecordLink({
  kit,
  at,
  children,
}: {
  readonly kit: CardKit
  readonly at: CardAt
  readonly children: ReactNode
}): ReactElement {
  return (
    <a
      className="record-link"
      href={kit.hrefOf(at)}
      onClick={(event) => {
        if (isForBrowser(event)) return
        event.preventDefault()
        kit.onOpen(at)
      }}
    >
      {children}
    </a>
  )
}

/** The number of a linked record; `opens` undefined: this person has no card of it, and it is only a text. */
export function LinkName({
  kit,
  link: { id, name },
  opens,
}: {
  readonly kit: CardKit
  readonly link: Pick<LinkedHere, 'id' | 'name'>
  readonly opens: string | undefined
}): ReactElement {
  const text = name ?? kit.context.t('grid_unshown')
  // One that is still being looked up or saved has no card to open.
  if (opens === undefined || id === '') return <>{text}</>
  return (
    <RecordLink kit={kit} at={{ type: opens, id }}>
      {text}
    </RecordLink>
  )
}

/** Empty: that nothing was written is told, and in words to whoever does not see it. */
export function EmptyMark({ kit }: { readonly kit: CardKit }): ReactElement {
  return (
    <span className="muted">
      <span aria-hidden="true">–</span>
      <span className="visually-hidden">{kit.say('empty')}</span>
    </span>
  )
}

export function ViewText({
  kit,
  view,
}: {
  readonly kit: CardKit
  readonly view: CellView
}): ReactElement {
  if (view.kind === 'empty' && view.says === undefined) return <EmptyMark kit={kit} />
  return <CellContent t={kit.context.t} view={view} />
}

/** What the link itself says: "Result Accepted". Nothing where it says nothing. */
export function ThroughValues({
  kit,
  link,
  fields = [],
}: {
  readonly kit: CardKit
  readonly link: LinkedHere
  readonly fields?: readonly CardField[] | undefined
}): ReactElement | null {
  const said = fields.flatMap((field) => {
    const view = throughView(link.through, field, kit.context)
    return view.kind === 'empty' ? [] : [{ field, view }]
  })
  if (said.length === 0) return null
  return (
    <span className="record-through">
      {said.map(({ field, view }) => (
        <span key={field.path}>
          {labelText(field.label, kit.context.locale, '')} <ViewText {...{ kit, view }} />
        </span>
      ))}
    </span>
  )
}

export interface CardValueProps {
  readonly kit: CardKit
  /** Null: the record is still being read, and its place is kept. */
  readonly record: ValuesOnCard | null
  readonly field: CardField
  /** Of a cell of a group; the path is then `<item>.<path>`. */
  readonly group?: string
}

/** A value of the record. Records it links to can be opened, where this person has a card of them. */
export function CardValue(props: CardValueProps): ReactElement {
  const { kit, record, field, group } = props
  if (record === null) return <span className="record-coming" />
  const waiting = <CardWaits {...{ kit, field }} />
  if (kit.hand === null || field.write === undefined)
    return (
      <>
        <PlainValue {...props} />
        {waiting}
      </>
    )
  const view = viewOf(record, field, kit.context, group)
  const text = cellText(view, kit.context) ?? kit.say('empty')
  const doubt = view.kind === 'value' ? doubtText(record, field.path, kit.context) : null
  const { hand } = kit
  const isOpen = hand.open?.path === field.path
  return (
    <>
      <WrittenValue
        {...{ kit, path: field.path }}
        text={doubt === null ? text : `${text} (${doubt})`}
        hasLinks={field.opens !== undefined && view.kind === 'value' && view.misfit === undefined}
        apart={apartColumn(field)}
      >
        <PlainValue {...props} />
      </WrittenValue>
      {view.kind !== 'value' || isOpen ? null : <DoubtActs {...{ kit, hand, record, field }} />}
      {waiting}
    </>
  )
}

function PlainValue({ kit, record, field, group }: CardValueProps): ReactElement | null {
  if (record === null) return null
  const view = viewOf(record, field, kit.context, group)
  const { t } = kit.context
  if (view.kind === 'value' && view.misfit !== undefined)
    return (
      <>
        <ViewText {...{ kit, view }} />
        <span className="mark-why" aria-hidden="true">
          {misfitWhy(t, view.misfit)}
        </span>
      </>
    )
  const doubt = view.kind === 'value' ? doubtText(record, field.path, kit.context) : null
  const value = <ReadValue {...{ kit, record, field, view }} />
  if (doubt === null) return value
  return (
    <>
      <Mark kind="doubt" title={doubt} said={` (${doubt})`}>
        {value}
      </Mark>
      <span className="mark-why" aria-hidden="true">
        {doubt}
      </span>
    </>
  )
}

function ReadValue({
  kit,
  record,
  field,
  view,
}: Pick<CardValueProps, 'kit' | 'field'> & {
  readonly record: ValuesOnCard
  readonly view: CellView
}): ReactElement {
  const { opens, through } = field
  if (view.kind !== 'value' || (opens === undefined && through === undefined))
    return <ViewText {...{ kit, view }} />
  const { found } = linksOf(record, field.path)
  return (
    <>
      {found.map((link, at) => (
        <span key={link.id}>
          {at === 0 ? null : kit.context.t('list_separator')}
          <LinkName {...{ kit, link, opens }} />
          <ThroughValues {...{ kit, link }} fields={through} />
        </span>
      ))}
      {view.more === true ? (
        <span className="muted"> {kit.context.t('grid_more_closed')}</span>
      ) : null}
    </>
  )
}
