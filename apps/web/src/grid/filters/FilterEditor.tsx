import { LIMITS } from '@qualitek/engine/records'
import { useId, useState, type ReactElement } from 'react'
import { readNumber } from '../write/read-number.ts'
import { withoutUnseenEnds } from '../write/unseen.ts'
import { FoundOptionTicks, OwnOptionTicks, ownOptions } from './OptionTicks.tsx'
import { EMPTY_VALUE, kindOf, type FilterValue } from './query.ts'
import type { EditorProps } from './types.ts'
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

function TextFilter({ context, value, onValue }: EditorProps): ReactElement {
  const { t } = context
  const now = value?.kind === 'text' ? value : NO_TEXT
  const { text, onType, finish } = useTyped(now.text, (next) => {
    onValue({ ...now, text: next })
  })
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

function DayEnd({ label, value, onEnd }: EndProps): ReactElement {
  const id = useId()
  const { text, onType, finish } = useTyped(typeof value === 'string' ? value : '', (next) => {
    onEnd(isDay(next) ? next : null)
  })
  return (
    <div className="filter-end">
      <label htmlFor={id} className="filter-label">
        {label}
      </label>
      <div className="input-row">
        <input
          id={id}
          type="date"
          min={FIRST_DAY}
          max={LAST_DAY}
          value={text}
          onChange={(event) => {
            onType(event.target.value)
          }}
          onBlur={finish}
        />
      </div>
    </div>
  )
}

function NumberEnd(props: EndProps & { readonly unit: string | undefined }): ReactElement {
  const { context, label, value, onEnd, unit } = props
  const { t, locale } = context
  const id = useId()
  const [isWrong, setIsWrong] = useState(false)
  // What is typed is not always a number, and is not taken away for that.
  const [typed, setTyped] = useState('')
  const [known, setKnown] = useState<EndProps['value']>(null)
  if (value !== known) {
    setKnown(value)
    setTyped(value === null ? '' : String(value).replace('.', locale === 'tr' ? ',' : '.'))
    setIsWrong(false)
  }
  const { text, onType, finish } = useTyped(typed, (next) => {
    const asked = withoutUnseenEnds(next)
    const read = asked === '' ? null : readNumber(asked, unit === undefined ? {} : { unit }, locale)
    const isRead = read !== null && 'value' in read
    setIsWrong(read !== null && !isRead)
    const end = isRead ? read.value : null
    setKnown(end)
    setTyped(next)
    if (end !== value) onEnd(end)
  })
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
          aria-invalid={isWrong}
          aria-describedby={isWrong ? wrongId : undefined}
          value={text}
          onChange={(event) => {
            onType(event.target.value)
          }}
          onBlur={finish}
          onKeyDown={(event) => {
            if (event.key === 'Enter') finish()
          }}
        />
      </div>
      {isWrong ? (
        <p id={wrongId} role="alert" className="filter-wrong">
          {t('filter_no_number')}
        </p>
      ) : null}
    </div>
  )
}

function BetweenFilter({ context, field, value, onValue }: EditorProps): ReactElement {
  const { t } = context
  const now = value?.kind === 'between' ? value : NO_ENDS
  const isNumber = field.type === 'number'
  const end = (which: 'from' | 'to'): ReactElement => {
    const own = {
      context,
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
