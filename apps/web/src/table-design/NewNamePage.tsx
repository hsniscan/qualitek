import { useId, type ReactElement } from 'react'
import type { Locale } from '../messages.ts'
import { idList } from '../people/parts.tsx'
import type { ReturningSeen } from './design-state.ts'
import { sayDesign } from './messages-design.ts'
import { archivedText } from './removal-text.ts'

export interface NewNamePageProps {
  readonly locale: Locale
  /** Of the form, for the button that sends it from outside. */
  readonly id: string
  readonly returning: ReturningSeen
  /** What is wrong with the name. */
  readonly wrong: string | null
  readonly isBusy: boolean
  readonly onName: (name: string) => void
  readonly onNext: () => void
}

/** "Sütunun yeni adı": a column comes back, and another one is called that by now. */
export function NewNamePage(props: NewNamePageProps): ReactElement {
  const { locale, id, returning, wrong, isBusy, onName, onNext } = props
  const { of, given, name } = returning
  const say = sayDesign(locale)
  const own = useId()
  const part = (one: string): string => `${own}-${one}`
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
      <div className="design-fact">
        <p>
          <b>{given}</b> <span className="muted">({archivedText(of, locale)})</span>
        </p>
        <p id={part('why')}>{say('new_name_text')}</p>
      </div>
      <div className="field">
        <label htmlFor={part('name')}>{say('new_name_title')}</label>
        <div className="input-row">
          <input
            id={part('name')}
            type="text"
            autoComplete="off"
            spellCheck={false}
            readOnly={isBusy}
            aria-required
            aria-invalid={wrong !== null}
            aria-describedby={idList(wrong === null ? null : part('wrong'), part('why'))}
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
      </div>
    </form>
  )
}
