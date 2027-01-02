import { useEffect, useState, type ReactElement, type RefObject } from 'react'
import type { CardLayout } from '../api/card-schemas.ts'
import { copyToClipboard, type Copy } from '../ui/copy.ts'
import {
  ChainIcon,
  ChevronLeftIcon,
  CloseIcon,
  PencilIcon,
  SlidersIcon,
  SortDownIcon,
  SortUpIcon,
} from '../ui/icons.tsx'
import { labelText } from '../ui/show.ts'
import { isUnmet, type RecordOnCard } from './card-lines.ts'
import { viewOf, withShortNames } from './card-value.ts'
import { ViewText } from './CardValue.tsx'
import type { CardKit } from './kit.ts'
import { useKeptFocus } from './use-kept-focus.ts'

/** From row to row of the table, in the order it has now. */
export interface CardSteps {
  /** From 1. */
  readonly place: number
  /** Null: it is still being counted. */
  readonly total: number | null
  /** Null: there is none. */
  readonly onUp: (() => void) | null
  readonly onDown: (() => void) | null
}

export interface CardHeadProps {
  readonly kit: CardKit
  readonly titleId: string
  readonly titleRef: RefObject<HTMLHeadingElement | null>
  readonly layout: CardLayout | null
  /** Null: it is being read. */
  readonly record: RecordOnCard | null
  readonly title: string
  /** The whole address of the card. */
  readonly address: string
  /** `label`: the number of the record it leads to; empty: not known here any more. */
  readonly back: { readonly label: string; readonly onBack: () => void } | null
  readonly steps: CardSteps | null
  /** Arranges the card for everybody; null: this person does not. */
  readonly onDesign: (() => void) | null
  /** The record in a window, all that this person writes of it at once; null: nothing. */
  readonly onChange?: (() => void) | null
  readonly onClose: () => void
}

const COPY_SAID_MS = 4_000

export function CardHead(props: CardHeadProps): ReactElement {
  const { kit, titleId, titleRef, layout, record, title, address, back, steps, onClose } = props
  const { onDesign, onChange = null } = props
  const { say, context } = kit
  // The arrows go when the record is not in the list, or not yet again: whoever is on one of them stays in the card.
  const keptFocus = useKeptFocus(titleRef)
  return (
    <div className="record-head" {...keptFocus}>
      <div className="record-head-row">
        {back === null ? (
          <span className="record-kind">{labelText(layout?.label ?? {}, context.locale, '')}</span>
        ) : (
          <button
            type="button"
            className="button-quiet record-back"
            aria-label={back.label === '' ? undefined : say('back', { name: back.label })}
            onClick={back.onBack}
          >
            <ChevronLeftIcon />
            <span>{back.label === '' ? say('back_plain') : back.label}</span>
          </button>
        )}
        <div className="record-acts">
          {onChange === null ? null : (
            <button
              type="button"
              className="button-secondary record-window"
              title={context.t('grid_change')}
              onClick={onChange}
            >
              <PencilIcon />
              <span>{context.t('grid_change')}</span>
            </button>
          )}
          {onDesign === null ? null : (
            <button
              type="button"
              className="button-secondary record-design"
              title={say('design')}
              onClick={onDesign}
            >
              <SlidersIcon />
              <span>{say('design')}</span>
            </button>
          )}
          {steps === null ? null : <Steps {...{ kit, steps }} />}
          <CopyAddress key={address} {...{ kit, address }} />
          <button
            type="button"
            className="record-act"
            aria-label={say('close')}
            title={say('close')}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
      </div>
      <h2 ref={titleRef} id={titleId} tabIndex={-1}>
        {title === '' ? (
          <span className="record-coming">
            <span className="visually-hidden">{say('reading')}</span>
          </span>
        ) : (
          title
        )}
      </h2>
      {layout === null ? null : <Summary {...{ kit, layout, record }} />}
    </div>
  )
}

function Steps({ kit, steps }: { readonly kit: CardKit; readonly steps: CardSteps }): ReactElement {
  const { place, total, onUp, onDown } = steps
  const { locale } = kit.context
  const [at, of] = [place, total].map((n) => n?.toLocaleString(locale))
  // Not `disabled`: at the end of the list the focus would be lost, and with it the next press.
  const step = (key: 'up' | 'down', go: (() => void) | null, icon: ReactElement): ReactElement => (
    <button
      type="button"
      className="record-act"
      aria-label={kit.say(key)}
      title={kit.say(key)}
      aria-disabled={go === null}
      onClick={() => {
        go?.()
      }}
    >
      {icon}
    </button>
  )
  return (
    <>
      <span className="record-place">{of === undefined ? at : `${at ?? ''} / ${of}`}</span>
      {step('up', onUp, <SortUpIcon />)}
      {step('down', onDown, <SortDownIcon />)}
    </>
  )
}

function CopyAddress({
  kit,
  address,
}: {
  readonly kit: CardKit
  readonly address: string
}): ReactElement {
  const [copy, setCopy] = useState<Copy>('none')
  useEffect(() => {
    if (copy === 'none') return undefined
    const timer = setTimeout(() => {
      setCopy('none')
    }, COPY_SAID_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [copy])
  return (
    <span className="record-copy">
      <button
        type="button"
        className="record-act"
        aria-label={kit.say('copy')}
        title={kit.say('copy')}
        onClick={() => {
          void copyToClipboard(address).then((isDone) => {
            setCopy(isDone ? 'copied' : 'failed')
          })
        }}
      >
        <ChainIcon />
      </button>
      <span role="status" className="record-copied">
        {copy === 'none' ? null : kit.say(copy === 'copied' ? 'copied' : 'not_copied')}
      </span>
    </span>
  )
}

/** The few fields that tell the record at a glance; an empty one is told in its box. */
function Summary({
  kit,
  layout,
  record,
}: {
  readonly kit: CardKit
  readonly layout: CardLayout
  readonly record: RecordOnCard | null
}): ReactElement | null {
  const { fields } = layout.header
  if (fields.length === 0) return null
  if (record === null)
    return (
      <p className="record-summary">
        <span className="record-coming" />
      </p>
    )
  const context = { ...kit.context, lists: withShortNames(kit.context.lists) }
  const said = fields.flatMap((field) => {
    if (isUnmet(record.unmet, field.path)) return []
    const view = viewOf(record, field, context)
    return view.kind === 'empty' ? [] : [{ field, view }]
  })
  if (said.length === 0) return null
  return (
    <p className="record-summary">
      {said.map(({ field, view }, at) => (
        <span key={field.path}>
          {at === 0 ? null : <span aria-hidden="true">• </span>}
          {labelText(field.label, context.locale, '')}{' '}
          <b>
            <ViewText {...{ kit, view }} />
          </b>{' '}
        </span>
      ))}
    </p>
  )
}
