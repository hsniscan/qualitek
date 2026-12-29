import { useState, type ReactElement } from 'react'
import type { CardBox, CardField, LinkedGroup } from '../api/card-schemas.ts'
import { cellText } from '../grid/cell-value.ts'
import { labelText } from '../ui/show.ts'
import { linksOf } from './card-links.ts'
import { groupOfBox, isUnmet, type RecordOnCard } from './card-lines.ts'
import { throughView, viewOf, withShortNames } from './card-value.ts'
import { BoxNote, NamedBox } from './Box.tsx'
import { apartColumn } from './card-columns.ts'
import { CardValue, EmptyMark, RecordLink } from './CardValue.tsx'
import { Coming } from './FieldBoxes.tsx'
import { foldOf } from './folded-boxes.ts'
import type { CardKit } from './kit.ts'
import { WrittenValue } from './WrittenValue.tsx'
import { ClosedLine, RecordLine } from './RecordLine.tsx'
import type { More } from './use-card.ts'

// The boxes with other records: those this one links to, and those that link to it.

type BoxOf<K extends CardBox['kind']> = Extract<CardBox, { readonly kind: K }>

/** So many of a long list are shown at first. */
const FIRST = 5

const labelIn = (kit: CardKit, label: CardField['label']): string =>
  labelText(label, kit.context.locale, '')

/** The records of a link that takes several, or of each of the links; `isNamed`: every line says of which. */
export function Links({
  kit,
  record,
  fields,
  isNamed,
}: {
  readonly kit: CardKit
  readonly record: RecordOnCard | null
  readonly fields: readonly CardField[]
  readonly isNamed: boolean
}): ReactElement {
  const [isWhole, setIsWhole] = useState(false)
  if (record === null) return <Coming />
  const lines = fields.flatMap((field): readonly ReactElement[] => {
    const { path, opens, through = [] } = field
    if (isUnmet(record.unmet, path)) return []
    const what = isNamed ? labelIn(kit, field.label) : ''
    const { found, hasHidden } = linksOf(record, path)
    const isClosed = hasHidden || viewOf(record, field, kit.context).kind === 'closed'
    return [
      ...found.map((link) => (
        <RecordLine
          key={`${path} ${link.id}`}
          {...{ kit, id: link.id, name: link.name, opens, what }}
          views={through.map((one) => throughView(link.through, one, kit.context))}
        />
      )),
      ...(isClosed ? [<ClosedLine key={path} {...{ kit, what }} />] : []),
    ]
  })
  const [first] = fields
  // In the box of its own field alone what it takes is said.
  const changing =
    first?.write === undefined || isNamed ? null : (
      <WrittenValue
        {...{ kit, path: first.path, hasLinks: lines.length > 0, apart: apartColumn(first) }}
        text={cellText(viewOf(record, first, kit.context), kit.context) ?? kit.say('empty')}
      >
        {lines.length > 0 ? null : <EmptyMark kit={kit} />}
      </WrittenValue>
    )
  if (lines.length === 0)
    return changing === null ? (
      <BoxNote>{isNamed ? kit.say('no_records') : <EmptyMark kit={kit} />}</BoxNote>
    ) : (
      <div className="record-note">{changing}</div>
    )
  // Every link of the record is told in the tab that is there for it; a long one alone is cut short.
  const isCut = !isNamed && !isWhole && lines.length > FIRST
  return (
    <>
      <ul className="record-lines">{isCut ? lines.slice(0, FIRST) : lines}</ul>
      {changing === null ? null : <div className="record-note">{changing}</div>}
      {isCut ? (
        <button
          type="button"
          className="button-quiet record-rest"
          onClick={() => {
            setIsWhole(true)
          }}
        >
          {kit.say('rest')}
        </button>
      ) : null}
    </>
  )
}

export interface LinkedProps {
  readonly kit: CardKit
  /** Null: it is still being read. */
  readonly linked: readonly LinkedGroup[] | 'failed' | null
  readonly more: More
  readonly onRetry: () => void
}

/** Null: the groups are there. */
function LinkedState({ kit, linked, onRetry }: LinkedProps): ReactElement | null {
  if (linked === null)
    return (
      <div role="status">
        <span className="visually-hidden">{kit.say('linked_reading')}</span>
        <Coming />
      </div>
    )
  if (linked !== 'failed') return null
  return (
    <div role="alert" className="record-problem">
      <p>{kit.say('linked_unread')}</p>
      <button type="button" className="button-secondary" onClick={onRetry}>
        {kit.say('retry')}
      </button>
    </div>
  )
}

/** What comes after the records that are there; `isNamed`: there are other lists beside this one. */
function Rest({
  kit,
  group,
  more,
  isNamed,
}: {
  readonly kit: CardKit
  readonly group: LinkedGroup
  readonly more: More
  readonly isNamed: boolean
}): ReactElement | null {
  if (!group.hasMore) return null
  const id = `${group.type}.${group.field}`
  const name = labelIn(kit, group.label)
  const isReading = more.reading === id
  return (
    <div className="record-rest">
      <button
        type="button"
        className="button-quiet"
        aria-disabled={isReading}
        onClick={() => {
          more.onMore(group)
        }}
      >
        {isReading
          ? kit.say('rest_reading')
          : isNamed
            ? kit.say('rest_of', { name })
            : kit.say('rest')}
      </button>
      {more.failed === id ? <span role="alert">{kit.say('rest_unread')}</span> : null}
    </div>
  )
}

const nameOf = (kit: CardKit, group: LinkedGroup, key: string | null): string =>
  key === null || key === '' ? labelIn(kit, group.label) : key

/** All that points to the record from fields that are no tab of their own, list after list. */
export function LinkedLines(
  props: LinkedProps & {
    readonly boxes: readonly BoxOf<'linked'>[]
    /** Beside the name of the type: which of its links it is, where that is known here. */
    readonly fieldOf: (group: LinkedGroup) => string | null
  },
): ReactElement {
  const { kit, linked, boxes, more, fieldOf } = props
  // One box for all of them, whose ids are of the lists in it.
  const named = { title: kit.say('box_linked'), fold: foldOf(kit.folded, 'linked') }
  if (linked === null || linked === 'failed')
    return (
      <NamedBox {...named}>
        <LinkedState {...props} />
      </NamedBox>
    )
  const groups = boxes.flatMap((box) => groupOfBox(box, linked) ?? [])
  if (groups.length === 0)
    return (
      <NamedBox {...named}>
        <BoxNote>{kit.say('no_records')}</BoxNote>
      </NamedBox>
    )
  return (
    <NamedBox {...named}>
      {groups.map((group) => {
        const context = { ...kit.context, lists: group.lists }
        const field = fieldOf(group)
        const what = [labelIn(kit, group.label), ...(field === null ? [] : [field])]
        return (
          <div key={`${group.type}.${group.field}`} className="record-lines-part">
            <ul className="record-lines">
              {group.records.map((one) => (
                <RecordLine
                  key={one.id}
                  {...{ kit, id: one.id, opens: group.type }}
                  name={nameOf(kit, group, one.key)}
                  what={what.join(kit.context.t('list_separator'))}
                  views={group.columns.map((column) => viewOf(one, column, context))}
                />
              ))}
            </ul>
            <Rest {...{ kit, group, more }} isNamed={groups.length > 1} />
          </div>
        )
      })}
    </NamedBox>
  )
}

/** A list that is a tab of its own: the welds of a drawing. */
export function LinkedTable(
  props: LinkedProps & { readonly box: BoxOf<'linked'> },
): ReactElement | null {
  const { kit, linked, box, more } = props
  if (linked === null || linked === 'failed') return <LinkedState {...props} />
  const group = groupOfBox(box, linked)
  if (group === undefined) return <BoxNote>{kit.say('no_records')}</BoxNote>
  const inRow: CardKit = {
    ...kit,
    context: { ...kit.context, lists: withShortNames(group.lists) },
  }
  return (
    <>
      <div className="record-table">
        <table>
          <thead>
            <tr>
              <th scope="col">{kit.say('number')}</th>
              {group.columns.map(({ path, label }) => (
                <th key={path} scope="col">
                  {labelIn(kit, label)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {group.records.map((one) => (
              <tr key={one.id}>
                <th scope="row">
                  <RecordLink kit={kit} at={{ type: group.type, id: one.id }}>
                    {nameOf(kit, group, one.key)}
                  </RecordLink>
                </th>
                {group.columns.map((field) => (
                  <td key={field.path}>
                    <CardValue {...{ kit: inRow, record: one, field }} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Rest {...{ kit, group, more }} isNamed={false} />
    </>
  )
}
