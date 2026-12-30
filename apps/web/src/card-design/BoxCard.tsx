import { useRef, type ReactElement, type ReactNode } from 'react'
import type { Locale } from '../messages.ts'
import { GripIcon } from '../table-design/layout-icons.tsx'
import { StepButtons } from '../table-design/StepButtons.tsx'
import { ROW, STAYS } from '../table-design/use-row-drag.ts'
import { BoxSwitch } from './BoxSwitch.tsx'
import { isOpenBox, type ShownBox } from './card-draft.ts'
import { boxText } from './card-text.ts'
import { sayCardDesign, sayCount } from './messages-card-design.ts'
import type { Moving } from './use-box-places.ts'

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
  readonly place: Moving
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
  const { locale, box, nameId, isQuiet, isStill, onOff, onEdit, place, children } = props
  const say = sayCardDesign(locale)
  const said = aboutBox(box, locale)
  const name = boxText(box.key, box, locale)
  const className = `card-box${box.isOff || box.isEmpty ? ' is-faint' : ''}${place.dragged}`
  return (
    <section
      {...{ [ROW]: box.key, ...(isOpenBox(box.key) ? { [STAYS]: '' } : {}) }}
      data-box={box.key}
      tabIndex={-1}
      className={className}
      aria-labelledby={nameId}
    >
      <div className="card-box-head" inert={isStill}>
        <Grip {...{ locale, place, isQuiet }} label={say('move_box', { name })} />
        <div className="card-box-name">
          <h4 id={nameId}>{name}</h4>
          {said === '' ? null : <span className="card-about">{said}</span>}
        </div>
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
      <Steps {...{ locale, place }} label={say('move_box', { name })} />
      {box.isOff ? null : box.isTable ? (
        <p className="card-table-text">{say('table_text')}</p>
      ) : box.fields.length === 0 ? null : (
        children
      )}
    </section>
  )
}

/** So far a finger goes that only meant to press. */
const SLACK = 6

interface StepsProps {
  readonly locale: Locale
  /** What it does, and to which one. */
  readonly label: string
  readonly place: Moving
}
interface GripProps extends StepsProps {
  readonly isQuiet: boolean
}
/** The two buttons under the name of a box or a tab, once they were asked for. */
export function Steps({ locale, label, place }: StepsProps): ReactElement | null {
  const say = sayCardDesign(locale)
  if (!place.isOpen) return null
  return (
    <div role="group" aria-label={label}>
      <StepButtons
        {...{ up: say('up'), down: say('down'), canStep: place.canStep }}
        onStep={(way) => {
          place.onStep(way, way)
        }}
      />
    </div>
  )
}
/** What a box or a tab is dragged by; the arrow keys on it move it as well, and a press asks for the two buttons. */
export function Grip({ locale, label, place, isQuiet }: GripProps): ReactElement {
  const downAt = useRef(0)
  return (
    <button
      type="button"
      className="layout-grip"
      aria-label={label}
      title={sayCardDesign(locale)('move_hint')}
      aria-expanded={place.isOpen}
      aria-disabled={isQuiet}
      onPointerDown={(event) => {
        downAt.current = event.clientY
        place.onGrip(event)
      }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        event.preventDefault()
        place.onStep(event.key === 'ArrowUp' ? -1 : 1, 'grip')
      }}
      onClick={(event) => {
        // The end of a drag is a press for the browser; one with a key has no place.
        if (event.detail === 0 || Math.abs(event.clientY - downAt.current) <= SLACK) place.onOpen()
      }}
    >
      <GripIcon />
    </button>
  )
}
