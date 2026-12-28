import { useId, type ReactElement } from 'react'
import { idList } from '../people/parts.tsx'
import { labelText } from '../ui/show.ts'
import type { ColumnDraft, Wrong } from './column-draft.ts'
import { LISTS } from './design-state.ts'
import { optionsText, type ReadyList, type Words } from './design-text.ts'
import { sayDesign } from './messages-design.ts'
import { OptionsEditor } from './OptionsEditor.tsx'
import { RadioCard } from './RadioCard.tsx'

export interface FormWrong {
  readonly at: Wrong['at']
  /** Of one option: its box. */
  readonly option: string | null
  readonly text: string
}
export interface ChoicePartProps extends Words {
  readonly draft: ColumnDraft
  readonly lists: readonly ReadyList[]
  readonly wrong: FormWrong | null
  readonly isBusy: boolean
  /** For a moment the way to the lists takes no press. */
  readonly isQuiet: boolean
  readonly onWrite: (part: Partial<ColumnDraft>) => void
  readonly onLists: () => void
}

const SOURCES = [
  ['list', 'source_list', 'source_list_hint'],
  ['own', 'source_own', 'source_own_hint'],
] as const

/** Of a column something is chosen in: a list the project has, or options written for this column alone. */
export function ChoicePart(props: ChoicePartProps): ReactElement {
  const { t, locale, draft, lists, wrong, isBusy, isQuiet, onWrite, onLists } = props
  const say = sayDesign(locale)
  const own = useId()
  const list = lists.find(({ id }) => id === draft.list)
  const wrongText = wrong?.at === 'list' ? wrong.text : null
  const [wrongId, listId] = [`${own}-wrong`, `${own}-list`]
  return (
    <>
      <fieldset className="choice field">
        <legend>{say('source')}</legend>
        <div className="design-types">
          {SOURCES.map(([source, text, hint]) => (
            <RadioCard
              key={source}
              {...{ name: `${own}-source`, value: source, isBusy, isWrong: false }}
              text={say(text)}
              hint={say(hint)}
              isOn={draft.source === source}
              onChoose={() => {
                onWrite({ source })
              }}
            />
          ))}
        </div>
      </fieldset>
      {draft.source === 'own' ? (
        <OptionsEditor
          {...{ t, locale, isBusy, options: draft.options }}
          wrong={wrong?.at === 'options' ? wrong : null}
          onWrite={(options) => {
            onWrite({ options })
          }}
        />
      ) : (
        <div className="field">
          <div className={list === undefined ? undefined : 'design-picked'}>
            {list === undefined ? null : (
              <div id={listId}>
                <p className="design-name">{labelText(list.label, locale, list.id)}</p>
                <p className="design-small">{optionsText(list.options, { t, locale })}</p>
              </div>
            )}
            <button
              type="button"
              className="button-secondary"
              data-place={LISTS}
              aria-disabled={isBusy || isQuiet}
              aria-describedby={idList(
                list === undefined ? null : listId,
                wrongText === null ? null : wrongId,
              )}
              onClick={() => {
                if (!isBusy) onLists()
              }}
            >
              {say(list === undefined ? 'list_choose' : 'list_change')}
            </button>
          </div>
          {wrongText === null ? null : (
            <p id={wrongId} role="alert" className="field-error">
              {wrongText}
            </p>
          )}
        </div>
      )}
    </>
  )
}
