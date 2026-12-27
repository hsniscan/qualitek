import { useId, type ReactElement } from 'react'
import type { Locale, Translate } from '../messages.ts'
import { idList } from '../people/parts.tsx'
import { labelText } from '../ui/show.ts'
import type { ColumnSeen } from './design-state.ts'
import { filledText, typeText } from './design-text.ts'
import { sayDesign } from './messages-design.ts'

export interface ColumnPageProps {
  readonly t: Translate
  readonly locale: Locale
  /** Of the form, for the button that sends it from outside. */
  readonly id: string
  readonly column: ColumnSeen
  /** What is wrong with the name. */
  readonly wrong: string | null
  /** The answer to what was typed is on its way. */
  readonly isBusy: boolean
  readonly onName: (name: string) => void
  readonly onNext: () => void
  readonly onRead: () => void
}

/** The page of one column: its name, to be changed, and what is good to know before that. */
export function ColumnPage(props: ColumnPageProps): ReactElement {
  const { t, locale, id, column, wrong, isBusy, onName, onNext, onRead } = props
  const { of, name, page } = column
  const say = sayDesign(locale)
  const own = useId()
  const part = (one: string): string => `${own}-${one}`
  if (of.field === null)
    return (
      <div className="design-pad">
        <p>
          <b>{say('fixed')}</b>
        </p>
        {of.of === undefined ? null : (
          <p>{say('fixed_of', { name: labelText(of.of, locale, '') })}</p>
        )}
      </div>
    )
  const type = page === null ? '' : typeText(page, locale)
  return (
    <form
      id={id}
      className="design-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        onNext()
      }}
    >
      <div className="field">
        <label htmlFor={part('name')}>{say('name')}</label>
        <div className="input-row">
          <input
            id={part('name')}
            type="text"
            autoComplete="off"
            spellCheck={false}
            readOnly={isBusy}
            aria-required
            aria-invalid={wrong !== null}
            aria-describedby={idList(
              wrong === null ? null : part('wrong'),
              of.isCustom === true ? null : part('hint'),
              part('filled'),
            )}
            value={name}
            onChange={(event) => {
              onName(event.target.value)
            }}
          />
        </div>
        {wrong === null ? null : (
          <p id={part('wrong')} role="alert" className="field-error">
            {wrong}
          </p>
        )}
        {of.isCustom === true ? null : (
          <p id={part('hint')} className="field-hint">
            {say('from_package')}
          </p>
        )}
      </div>
      <div className="design-fact">
        <p id={part('filled')}>
          {say('only_heading')} <Filled {...{ locale, column }} />
        </p>
        {column.unread === null ? null : (
          <button type="button" className="button-secondary" onClick={onRead}>
            {say('read_again')}
          </button>
        )}
      </div>
      {page === null ? null : (
        <>
          {type === '' ? null : (
            <section className="design-about">
              <h3>{say('column_type')}</h3>
              <p>{type}</p>
              <p className="field-hint">{say('column_type_hint')}</p>
            </section>
          )}
          <section className="design-about">
            <h3>{say('column_sees')}</h3>
            <p>
              {page.sees.length === 0
                ? say('column_sees_none')
                : page.sees
                    .map(({ role, label }) => labelText(label, locale, role))
                    .join(t('list_separator'))}
            </p>
            <p className="field-hint">{say('column_sees_hint')}</p>
          </section>
        </>
      )}
    </form>
  )
}

/** "Bu sütunda yazılı **312 kayıt** olduğu gibi kalır." */
function Filled({ locale, column }: Pick<ColumnPageProps, 'locale' | 'column'>): ReactElement {
  const { page, unread } = column
  const say = sayDesign(locale)
  if (page === null) return <>{say(unread === null ? 'counting' : 'uncounted')}</>
  const { text, n } = filledText(page.filled, locale)
  const [before = '', after = ''] = text.split('{n}')
  return (
    <>
      {before}
      {n === '' ? null : <b>{n}</b>}
      {after}
    </>
  )
}
