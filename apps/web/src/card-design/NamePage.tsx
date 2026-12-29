import { useId, type ReactElement } from 'react'
import type { CardDesign } from '../api/card-design-client.ts'
import { fieldsIn, shownCard, type CardDraft, type Naming, type WrongNaming } from './card-draft.ts'
import { namesText, tabText, type Words } from './card-text.ts'
import { sayCardDesign } from './messages-card-design.ts'

export interface NamePageProps extends Words {
  /** Of the form, for the button that sends it from outside. */
  readonly id: string
  readonly design: CardDesign
  readonly draft: CardDraft
  readonly chosen: readonly string[]
  readonly naming: Naming
  readonly wrong: { readonly at: WrongNaming['at']; readonly text: string } | null
  readonly onWrite: (part: Partial<Pick<Naming, 'tabName' | 'boxName'>>) => void
  readonly onMake: () => void
}

/** What a new box is called, and the tab it is in where that is new too. */
export function NamePage(props: NamePageProps): ReactElement {
  const { t, locale, id, design, draft, chosen, naming, wrong, onWrite, onMake } = props
  const say = sayCardDesign(locale)
  const own = useId()
  const part = (name: string): string => `${own}-${name}`
  const isTab = naming.tab === null
  const tab = shownCard(design, draft).tabs.find(({ key }) => key === naming.tab)
  const told = fieldsIn(design)
  const name = (at: WrongNaming['at'], label: string, value: string): ReactElement => (
    <div className="field">
      <label htmlFor={part(at)}>{label}</label>
      <div className="input-row">
        <input
          id={part(at)}
          data-name={at}
          type="text"
          autoComplete="off"
          spellCheck={false}
          aria-required
          aria-invalid={wrong?.at === at}
          aria-describedby={wrong?.at === at ? part('wrong') : undefined}
          value={value}
          onChange={(event) => {
            onWrite({ [at === 'tab' ? 'tabName' : 'boxName']: event.target.value })
          }}
        />
      </div>
      {wrong?.at === at ? (
        <p id={part('wrong')} role="alert" className="field-error">
          {wrong.text}
        </p>
      ) : null}
    </div>
  )
  return (
    <form
      id={id}
      className="card-naming"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        onMake()
      }}
    >
      <h3>
        {isTab
          ? say('name_tab')
          : say('name_box', { name: tabText(tab ?? { label: null }, locale) })}
      </h3>
      {isTab ? name('tab', say('tab_name'), naming.tabName) : null}
      {name('box', say(isTab ? 'first_box_name' : 'box_name'), naming.boxName)}
      <p className="card-naming-fields">
        <b>{say('goes_in')}</b>
        {namesText(
          chosen.flatMap((one) => told.get(one) ?? []),
          { t, locale },
        )}
      </p>
    </form>
  )
}
