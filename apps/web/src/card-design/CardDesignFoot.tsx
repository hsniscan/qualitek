import type { ReactElement, RefObject } from 'react'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { Quiet } from '../grid/write/use-quiet.ts'
import { canRemove } from './box-draft.ts'
import type { CardRun, CardSeen } from './card-state.ts'
import type { Words } from './card-text.ts'
import { sayCardDesign, sayCount } from './messages-card-design.ts'
import { WhereList } from './WhereList.tsx'

export interface CardDesignFootProps extends Words {
  readonly run: CardRun
  readonly seen: CardSeen
  readonly quiet: Quiet
  /** They have the card no more. */
  readonly isClosed: boolean
  /** There is no card to arrange: the page can only be closed. */
  readonly isPlain: boolean
  readonly isNewBox: boolean
  /** Of the form on the page, which is sent from here. */
  readonly formId: string
  readonly moveRef: RefObject<HTMLButtonElement | null>
  /** What went wrong, where the page itself does not say it. */
  readonly text: string | null
  /** What is on its way, or was done last; drawn only while it is on its way. */
  readonly told: string | null
  readonly isBusy: boolean
  readonly onLeave: () => void
  /** Goes to another page from this one. */
  readonly onLeavePage: (act: () => void) => void
  readonly onRemove: () => void
  readonly onBackToBox: () => void
  readonly onBackFromTab: () => void
  readonly onHide: () => void
  readonly onMove: (box: string) => void
}

/** Under every page of "Kartı düzenle": what is said of it, and the ways on and back. */
export function CardDesignFoot(props: CardDesignFootProps): ReactElement {
  const { locale, run, seen, quiet, isPlain, isNewBox, formId, moveRef } = props
  const { text, told, isBusy, onLeave, onLeavePage, onMove } = props
  const { stage, work, design, draft, chosen, editing, tab } = seen
  const say = sayCardDesign(locale)
  const isShut = quiet.isOn || work !== null
  const pressed = (act: () => void) => (): void => {
    if (!quiet.isNow()) act()
  }
  const button = (
    kind: 'primary' | 'secondary',
    words: string,
    onClick: () => void,
    isOff = false,
  ): ReactElement => (
    <button
      type="button"
      className={kind === 'primary' ? 'button-primary' : 'button-secondary'}
      aria-disabled={isShut || isOff}
      onClick={pressed(() => {
        if (!isOff) onClick()
      })}
    >
      {words}
    </button>
  )
  /** Sends the page they write on. */
  const submit = (words: string): ReactElement => (
    <button
      type="submit"
      form={formId}
      className="button-primary"
      aria-disabled={isShut}
      onClick={(event) => {
        if (quiet.isNow()) event.preventDefault()
      }}
    >
      {words}
    </button>
  )

  return (
    <>
      {props.isClosed ? null : <AlertBox lines={text === null ? [] : [text]} />}
      <p role="status" className={isBusy ? 'design-busy' : 'visually-hidden'}>
        {told}
      </p>
      {isPlain || design === null || draft === null ? (
        button('primary', say('close'), onLeave)
      ) : stage === 'effect' ? (
        <>
          {button('secondary', say('back'), run.back, seen.isUnsettled)}
          {button('primary', agreeText(seen, say), run.agree)}
        </>
      ) : stage === 'name' ? (
        <>
          {button('secondary', say('cancel'), run.back)}
          {submit(say('make'))}
        </>
      ) : stage === 'box' && editing !== null ? (
        <>
          {editing.key !== null && canRemove(design, draft, editing.key) ? (
            <button
              type="button"
              className="button-secondary card-remove"
              aria-disabled={isShut}
              onClick={pressed(props.onRemove)}
            >
              {say('remove')}
            </button>
          ) : null}
          {isNewBox && editing.fields.length > 0 ? (
            <b className="card-chosen">{sayCount(locale, 'picked_foot', editing.fields.length)}</b>
          ) : null}
          {button('secondary', say('cancel'), props.onBackToBox)}
          {submit(say(isNewBox ? 'add' : 'make'))}
        </>
      ) : stage === 'tab' && tab !== null ? (
        <>
          {button('secondary', say('cancel'), props.onBackFromTab)}
          {submit(say('make'))}
        </>
      ) : chosen.length === 0 ? (
        <>
          <button
            type="button"
            className="button-secondary card-new"
            aria-disabled={isShut}
            onClick={pressed(() => {
              onLeavePage(run.newTab)
            })}
          >
            {say('add_tab')}
          </button>
          {button('secondary', say('cancel'), onLeave)}
          {button('primary', say('next'), () => {
            onLeavePage(run.next)
          })}
        </>
      ) : (
        <>
          <b className="card-chosen">{sayCount(locale, 'chosen', chosen.length)}</b>
          {button(
            'secondary',
            say('hide'),
            props.onHide,
            // While it is asked where they go nothing is hidden.
            stage === 'where' || chosen.every((one) => draft.hidden.includes(one)),
          )}
          <button
            ref={moveRef}
            type="button"
            className="button-primary"
            aria-haspopup="menu"
            aria-expanded={stage === 'where'}
            aria-disabled={isShut}
            onClick={pressed(() => {
              onLeavePage(run.where)
            })}
          >
            {say('move')}
          </button>
        </>
      )}
      {stage === 'where' && !isPlain && design !== null && draft !== null ? (
        <WhereList
          {...{ locale, design, draft, chosen }}
          isQuiet={quiet.isOn}
          onMove={(key) => {
            if (!quiet.isNow()) onMove(key)
          }}
          onNew={(key) => {
            if (!quiet.isNow()) run.nameNew(key)
          }}
          onClose={run.back}
        />
      ) : null}
    </>
  )
}

const agreeText = (
  { work, isUnsettled }: CardSeen,
  say: ReturnType<typeof sayCardDesign>,
): string => say(work === 'saving' ? 'saving' : isUnsettled ? 'again_button' : 'agree')
