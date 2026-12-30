import type { ReactElement } from 'react'
import type { ColumnOptions } from '../api/views-client.ts'
import { optionsText, type Words } from './design-text.ts'
import { sayDesign } from './messages-design.ts'

export interface OptionsPartProps extends Words {
  readonly options: ColumnOptions
  readonly isShut: boolean
  readonly onEdit: () => void
}

/** So many of them are named; a long list is read on its own page. */
const MOST = 10

/** On the page of a column: what can be chosen in it, and the way to change that (decision 0031, 6b-4). */
export function OptionsPart(props: OptionsPartProps): ReactElement {
  const { t, locale, options, isShut, onEdit } = props
  const say = sayDesign(locale)
  const open = options.items.filter(({ isOpen }) => isOpen).map(({ label }) => label)
  return (
    <section className="design-way options-part">
      <h3>{say('options')}</h3>
      <p>{optionsText(open, { t, locale }, MOST)}</p>
      <button type="button" className="button-secondary" aria-disabled={isShut} onClick={onEdit}>
        {say('options_edit')}
      </button>
    </section>
  )
}

/** What stands between `**` is bold. */
export const Bold = ({ text }: { readonly text: string }): ReactElement => (
  <>{text.split('**').map((part, i) => (i % 2 === 1 ? <b key={part}>{part}</b> : part))}</>
)
