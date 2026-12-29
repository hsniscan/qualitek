import { useId, useMemo, type ReactElement } from 'react'
import type { CardDesign } from '../api/card-design-client.ts'
import type { Locale } from '../messages.ts'
import type { Place } from './box-draft.ts'
import { BoxCard } from './BoxCard.tsx'
import { shownCard, type CardDraft, type WrongNaming } from './card-draft.ts'
import { namesText, tabText, type Words } from './card-text.ts'
import { FieldPick } from './FieldPick.tsx'
import { sayCardDesign } from './messages-card-design.ts'
import { NameField } from './NameField.tsx'
import { besideTab, isNewTab, type TabEditing, type TabEditingPart } from './tab-draft.ts'
import { useBoxPlaces } from './use-box-places.ts'

export interface TabPageProps extends Words {
  /** Of the form, for the button that sends it from outside. */
  readonly id: string
  readonly design: CardDesign
  readonly draft: CardDraft
  readonly tab: TabEditing
  readonly wrong: { readonly at: WrongNaming['at']; readonly text: string } | null
  /** For a moment nothing is chosen: the page has come to lie where something else was pressed. */
  readonly isQuiet: boolean
  readonly onChange: (part: TabEditingPart) => void
  readonly onKeep: () => void
  readonly onAdd: () => void
  /** `name`: what the page calls it. */
  readonly onRemove: (name: string) => void
  readonly onOff: (box: string, isOff: boolean) => void
  /** Elsewhere in this tab; says whether it was done. */
  readonly onPut: (box: string, place: Place) => boolean
  readonly onEdit: (box: string, name: string) => void
}

/** Everything about one tab, new or not: what it is called, where it stands, and the boxes in it. */
export function TabPage(props: TabPageProps): ReactElement {
  const { t, locale, id, design, draft, tab, wrong, isQuiet } = props
  const { onChange, onKeep, onAdd, onRemove, onOff, onPut, onEdit } = props
  const say = sayCardDesign(locale)
  const own = useId()
  const part = (name: string | number): string => `${own}-${String(name)}`
  const { tabs } = useMemo(() => shownCard(design, draft), [design, draft])
  const shown = tabs.find(({ key }) => key === tab.key)
  const alone = useMemo(() => (shown === undefined ? [] : [shown]), [shown])
  const { rootRef, isDragging, placeOf } = useBoxPlaces({ tabs: alone, isShut: isQuiet, onPut })
  const wrongAt = (at: WrongNaming['at']): string | null => (wrong?.at === at ? wrong.text : null)
  return (
    <form
      id={id}
      className="card-page"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        onKeep()
      }}
    >
      <div
        ref={rootRef}
        className={isDragging ? 'card-box card-tab-box is-dragging' : 'card-box card-tab-box'}
      >
        {shown === undefined || isNewTab(tab) ? null : (
          <Removal {...{ locale, isQuiet, onRemove }} name={tabText(shown, locale)} />
        )}
        <div className="card-where-fields">
          <NameField
            {...{ at: 'tab', label: say('tab_name'), value: tab.name, wrong: wrongAt('tab') }}
            onWrite={(name) => {
              onChange({ name })
            }}
          />
          <div className="field">
            <label htmlFor={part('place')}>{say('tab_place')}</label>
            <div className="input-row">
              <select
                id={part('place')}
                value={tab.after}
                onChange={(event) => {
                  onChange({ after: event.target.value })
                }}
              >
                {besideTab(draft, tab.key).map(({ key }) => (
                  <option key={key} value={key}>
                    {say('tab_beside', {
                      name: tabText(tabs.find((one) => one.key === key) ?? { label: null }, locale),
                    })}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
        {tab.first === null ? null : (
          <div className="card-box card-first-box">
            <NameField
              {...{ at: 'box', label: say('first_box_name'), wrong: wrongAt('box') }}
              value={tab.first.name}
              onWrite={(name) => {
                onChange({ first: { name } })
              }}
            />
            <FieldPick
              {...{ locale, design, draft, isQuiet, box: null, chosen: tab.first.fields }}
              onChange={(fields) => {
                onChange({ first: { fields } })
              }}
            />
          </div>
        )}
        {shown?.boxes.map((box, n) => (
          <BoxCard
            key={box.key}
            {...{ locale, box, isQuiet, isStill: isQuiet }}
            nameId={part(n)}
            place={placeOf(box.key)}
            onOff={(isOff) => {
              onOff(box.key, isOff)
            }}
            onEdit={(name) => {
              onEdit(box.key, name)
            }}
          >
            <p className="card-table-text">{namesText(box.fields, { t, locale })}</p>
          </BoxCard>
        ))}
        <button
          type="button"
          className="button-secondary card-add"
          aria-disabled={isQuiet}
          onClick={onAdd}
        >
          {say('add_box_here')}
        </button>
      </div>
    </form>
  )
}

interface RemovalProps {
  readonly locale: Locale
  readonly name: string
  readonly isQuiet: boolean
  readonly onRemove: (name: string) => void
}
/** What the tab is called, and beside that how it goes: what becomes of its boxes is read before it is pressed. */
function Removal({ locale, name, isQuiet, onRemove }: RemovalProps): ReactElement {
  const say = sayCardDesign(locale)
  const id = useId()
  return (
    <div className="card-tab-remove">
      <h3>{say('tab', { name })}</h3>
      <button
        type="button"
        className="button-quiet"
        aria-describedby={id}
        aria-disabled={isQuiet}
        onClick={() => {
          onRemove(name)
        }}
      >
        {say('remove_tab')}
      </button>
      <p id={id} className="card-about">
        {say('remove_tab_text')}
      </p>
    </div>
  )
}
