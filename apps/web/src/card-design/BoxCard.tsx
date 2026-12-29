import type { ReactElement, ReactNode } from 'react'
import type { Locale } from '../messages.ts'
import { BoxSwitch } from './BoxSwitch.tsx'
import { isOpenBox, type ShownBox } from './card-draft.ts'
import { boxText } from './card-text.ts'
import { sayCardDesign, sayCount } from './messages-card-design.ts'

export interface BoxCardProps {
  readonly locale: Locale
  readonly box: ShownBox
  /** For what it is called. */
  readonly nameId: string
  /** For a moment no page is opened from here: what is pressed was meant for the one before. */
  readonly isQuiet: boolean
  /** Nor is anything else done here. */
  readonly isStill: boolean
  readonly onOff: (isOff: boolean) => void
  /** `name`: what the page calls it. */
  readonly onEdit: (name: string) => void
  /** Of one that has no page: how it is put elsewhere. */
  readonly steps?: ReactElement | undefined
  /** What stands in it, where it is open and is no table. */
  readonly children: ReactNode
}

/** What is said of a box beside its name. */
function aboutBox({ key, isOff, isTable, isEmpty, fields }: ShownBox, locale: Locale): string {
  const say = sayCardDesign(locale)
  const n = fields.length
  return [
    ...(isTable ? [say('table')] : []),
    // What is in it is not drawn.
    ...(isOff && !isTable && key !== 'rest' && n > 0 ? [sayCount(locale, 'off_about', n)] : []),
    ...(isEmpty ? [say('empty')] : []),
    ...(n === 0 && isOpenBox(key) ? [say('empty_now')] : []),
    ...(n > 0 && key === 'rest' ? [sayCount(locale, 'rest_about', n)] : []),
    ...(n > 0 && key === 'custom' ? [say('custom_about')] : []),
    ...(isOff ? [say('off')] : []),
  ].join(', ')
}

/** One box of a card, on the page of the card and on that of its tab: its name, its switch, and the way to its own page. */
export function BoxCard(props: BoxCardProps): ReactElement {
  const { locale, box, nameId, isQuiet, isStill, onOff, onEdit, steps, children } = props
  const say = sayCardDesign(locale)
  const said = aboutBox(box, locale)
  const name = boxText(box.key, box, locale)
  return (
    <section
      data-box={box.key}
      tabIndex={-1}
      className={box.isOff || box.isEmpty ? 'card-box is-faint' : 'card-box'}
      aria-labelledby={nameId}
    >
      <div className="card-box-head" inert={isStill}>
        <div className="card-box-name">
          <h4 id={nameId}>{name}</h4>
          {said === '' ? null : <span className="card-about">{said}</span>}
        </div>
        {steps}
        {box.key === 'custom' ? null : <BoxSwitch {...{ locale, name, onOff }} isOff={box.isOff} />}
        {isOpenBox(box.key) ? null : (
          <button
            type="button"
            className="button-quiet"
            aria-label={say('edit_name', { name })}
            aria-disabled={isQuiet}
            onClick={() => {
              onEdit(name)
            }}
          >
            {say('edit')}
          </button>
        )}
      </div>
      {box.isOff ? null : box.isTable ? (
        <p className="card-table-text">{say('table_text')}</p>
      ) : box.fields.length === 0 ? null : (
        children
      )}
    </section>
  )
}
