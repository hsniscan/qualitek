import { LIMITS } from '@qualitek/engine/records'
import { useId, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import { readDay } from '../write/read-day.ts'
import { readNumber, type NumberCode } from '../write/read-number.ts'
import type { MessageKey } from '../../messages.ts'
import { withoutUnseenEnds } from '../write/unseen.ts'
import { FoundOptionTicks, OwnOptionTicks, ownOptions } from './OptionTicks.tsx'
import { EMPTY_VALUE, kindOf, type FilterValue } from './query.ts'
import type { EditorProps } from './types.ts'
import { useAfterPress } from './use-after-press.ts'
import { useTyped } from './use-typed.ts'

// The box of one filter, by the kind of its field (decision 0021, section 3). None of them knows more
// than its own value; what a value means for the server is in query.ts.

type Between = Extract<FilterValue, { readonly kind: 'between' }>
type TextValue = Extract<FilterValue, { readonly kind: 'text' }>
const NO_ENDS = EMPTY_VALUE.between as Between
const NO_TEXT = EMPTY_VALUE.text as TextValue

function EmptyTick({
  context: { t },
  isOn,
  onChange,
}: Pick<EditorProps, 'context'> & {
  readonly isOn: boolean
  readonly onChange: (isOn: boolean) => void
}): ReactElement {
  return (
    <label className="choice-option filter-option">
      <input
        type="checkbox"
        checked={isOn}
        onChange={() => {
          onChange(!isOn)
        }}
      />
      <span>{t('filter_empty')}</span>
    </label>
  )
}

function TextFilter({ context, value, onValue, clearings }: EditorProps): ReactElement {
  const { t } = context
  const now = value?.kind === 'text' ? value : NO_TEXT
  const onText = (next: string): void => {
    onValue({ ...now, text: next })
  }
  const { text, onType, finish } = useTyped(now.text, onText, clearings)
  const id = useId()
  return (
    <>
      <label htmlFor={id} className="filter-label">
        {t('filter_contains')}
      </label>
      <div className="input-row">
        <input
          id={id}
          type="text"
          autoComplete="off"
          maxLength={LIMITS.text}
          value={text}
          onChange={(event) => {
            onType(event.target.value)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') finish()
          }}
        />
      </div>
      <EmptyTick
        context={context}
        isOn={now.empty}
        onChange={(empty) => {
          onValue({ ...now, empty })
        }}
      />
    </>
  )
}

interface EndProps {
  readonly context: EditorProps['context']
  readonly label: string
  readonly value: number | string | null
  readonly onEnd: (value: number | string | null) => void
  readonly clearings: number
}

const DAY = /^(\d{4})-\d{2}-\d{2}$/
const { first: FIRST_YEAR, last: LAST_YEAR } = LIMITS.years
const FIRST_DAY = `${String(FIRST_YEAR)}-01-01`
const LAST_DAY = `${String(LAST_YEAR)}-12-31`
/** A year that is still being typed ("0002") is none; the server keeps no day in it either. */
const isDay = (text: string): boolean => {
  const year = Number(DAY.exec(text)?.[1] ?? 0)
  return year >= FIRST_YEAR && year <= LAST_YEAR
}

/** What the box has while only a part of the date is typed; the browser says no more of it. */
const HALF = '?'
const typedIn = ({ value, validity }: HTMLInputElement): string =>
  value === '' && validity.badInput ? HALF : value

/** A day as it stands in a cell, a mail or a worksheet; of two digits or none for the year, that near today. */
function pastedDay(text: string): string | null {
  const now = new Date()
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
  const day = readDay(withoutUnseenEnds(text), today)
  return day !== null && isDay(day) ? day : null
}

function DayEnd({ context: { t }, label, value, onEnd, clearings }: EndProps): ReactElement {
  const id = useId()
  // Said when the box is left: whoever is still typing knows.
  const [isHalf, setIsHalf] = useState(false)
  const [typed, setTyped] = useState('')
  const [known, setKnown] = useState<EndProps['value']>(null)
  const [clearedAt, setClearedAt] = useState(clearings)
  if (value !== known || clearings !== clearedAt) {
    setKnown(value)
    setClearedAt(clearings)
    setTyped(typeof value === 'string' ? value : '')
    setIsHalf(false)
  }
  const onText = (next: string): void => {
    setTyped(next)
    // Half a date is none yet: the filter stays as it was until there is another one, or none at all.
    if (next !== '' && !isDay(next)) return
    const end = next === '' ? null : next
    setKnown(end)
    if (end !== value) onEnd(end)
  }
  const { text, onType, finish } = useTyped(typed, onText, clearings)
  const afterPress = useAfterPress()
  const inputRef = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    // Half a date has the value of none: React sees nothing to take away when the box is cleared.
    if (text === '' && inputRef.current?.validity.badInput === true) inputRef.current.value = ''
  }, [text])
  const read = (input: HTMLInputElement): void => {
    const now = typedIn(input)
    if (now === text) return
    setIsHalf(false)
    onType(now)
  }
  const wrongId = `${id}-wrong`
  return (
    <div className="filter-end">
      <label htmlFor={id} className="filter-label">
        {label}
      </label>
      <div className="input-row">
        <input
          ref={inputRef}
          id={id}
          type="date"
          min={FIRST_DAY}
          max={LAST_DAY}
          aria-invalid={isHalf}
          aria-describedby={isHalf ? wrongId : undefined}
          value={text === HALF ? '' : text}
          onChange={(event) => {
            read(event.target)
          }}
          // From half a date to none the value stays the same, and the browser tells of no change.
          onKeyUp={(event) => {
            read(event.currentTarget)
          }}
          // Chrome puts no text into a box of a day by itself.
          onPaste={(event) => {
            const day = pastedDay(event.clipboardData.getData('text/plain'))
            if (day === null) return
            event.preventDefault()
            setIsHalf(false)
            onType(day)
          }}
          onBlur={(event) => {
            const input = event.currentTarget
            read(input)
            afterPress(() => {
              finish()
              const now = typedIn(input)
              setIsHalf(now !== '' && !isDay(now))
            })
          }}
        />
      </div>
      {isHalf ? (
        <p id={wrongId} role="alert" className="filter-wrong">
          {t('filter_half_day')}
        </p>
      ) : null}
    </div>
  )
}

/** Why a text is no number; those that are nearly one say how it is written. */
const wrongKey = (code: NumberCode): MessageKey =>
  code === 'ambiguous_number' || code === 'improper_fraction'
    ? `filter_${code}`
    : 'filter_no_number'

function NumberEnd(props: EndProps & { readonly unit: string | undefined }): ReactElement {
  const { context, label, value, onEnd, unit, clearings } = props
  const { t, locale } = context
  const id = useId()
  const [wrong, setWrong] = useState<MessageKey | null>(null)
  // What is typed is not always a number, and is not taken away for that.
  const [typed, setTyped] = useState('')
  const [known, setKnown] = useState<EndProps['value']>(null)
  const [clearedAt, setClearedAt] = useState(clearings)
  if (value !== known || clearings !== clearedAt) {
    setKnown(value)
    setClearedAt(clearings)
    setTyped(value === null ? '' : String(value).replace('.', locale === 'tr' ? ',' : '.'))
    setWrong(null)
  }
  const onText = (next: string): void => {
    const asked = withoutUnseenEnds(next)
    const read = asked === '' ? null : readNumber(asked, unit === undefined ? {} : { unit }, locale)
    const isRead = read !== null && 'value' in read
    setWrong(read !== null && 'code' in read ? wrongKey(read.code) : null)
    const end = isRead ? read.value : null
    setKnown(end)
    setTyped(next)
    if (end !== value) onEnd(end)
  }
  const { text, onType, finish } = useTyped(typed, onText, clearings)
  const afterPress = useAfterPress()
  const wrongId = `${id}-wrong`
  return (
    <div className="filter-end">
      <label htmlFor={id} className="filter-label">
        {label}
        {unit === undefined ? null : ` (${unit})`}
      </label>
      <div className="input-row">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-invalid={wrong !== null}
          aria-describedby={wrong === null ? undefined : wrongId}
          value={text}
          onChange={(event) => {
            onType(event.target.value)
          }}
          onBlur={() => {
            afterPress(finish)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') finish()
          }}
        />
      </div>
      {wrong === null ? null : (
        <p id={wrongId} role="alert" className="filter-wrong">
          {t(wrong)}
        </p>
      )}
    </div>
  )
}

function BetweenFilter({ context, field, value, onValue, clearings }: EditorProps): ReactElement {
  const { t } = context
  const now = value?.kind === 'between' ? value : NO_ENDS
  const isNumber = field.type === 'number'
  const end = (which: 'from' | 'to'): ReactElement => {
    const own = {
      ...{ context, clearings },
      value: now[which],
      onEnd: (next: number | string | null) => {
        onValue({ ...now, [which]: next })
      },
    }
    return isNumber ? (
      <NumberEnd {...own} label={t(`filter_${which}`)} unit={field.unit} />
    ) : (
      <DayEnd {...own} label={t(`filter_${which}_day`)} />
    )
  }
  return (
    <>
      <div className="filter-ends">
        {end('from')}
        {end('to')}
      </div>
      <EmptyTick
        context={context}
        isOn={now.empty}
        onChange={(empty) => {
          onValue({ ...now, empty })
        }}
      />
    </>
  )
}

function PresenceFilter({ context: { t }, value, onValue }: EditorProps): ReactElement {
  const name = useId()
  const now = value?.kind === 'presence' ? value.filled : null
  const choice = (filled: boolean | null, label: string): ReactElement => (
    <label className="choice-option filter-option">
      <input
        type="radio"
        name={name}
        checked={now === filled}
        onChange={() => {
          onValue(filled === null ? null : { kind: 'presence', filled })
        }}
      />
      <span>{label}</span>
    </label>
  )
  return (
    <>
      {choice(null, t('filter_any'))}
      {choice(true, t('filter_filled'))}
      {choice(false, t('filter_empty'))}
    </>
  )
}

export function FilterEditor(props: EditorProps): ReactElement {
  const { context, field } = props
  switch (kindOf(field.type)) {
    case 'list': {
      const own = ownOptions(field, context)
      return own === null ? (
        <FoundOptionTicks {...props} />
      ) : (
        <OwnOptionTicks {...props} own={own} />
      )
    }
    case 'between':
      return <BetweenFilter {...props} />
    case 'text':
      return <TextFilter {...props} />
    case 'presence':
      return <PresenceFilter {...props} />
  }
}
