import type { ReactElement } from 'react'
import { AlertBox } from '../auth/FormAlert.tsx'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { typedIn, type DesignSeen } from './design-state.ts'
import type { SayDesign } from './messages-design.ts'

// What stands around the pages of the panel, and in place of them once it is only read.

interface LockedProps {
  readonly seen: DesignSeen
  readonly say: SayDesign
}

/** In place of everything that was read with the rights of before: what they typed, to be copied. */
export function Locked({ seen, say }: LockedProps): ReactElement {
  const { column, isUnsettled, work } = seen
  const typed = typedIn(seen)
  const notDone = column === null ? 'locked' : 'name_locked'
  const why = isUnsettled ? 'locked_unknown' : typed === '' ? 'locked_plain' : notDone
  return (
    <div className="design-pad">
      {work === null ? <AlertBox lines={[say(why)]} /> : null}
      {typed === '' ? null : <p>{say('locked_typed', { name: typed })}</p>}
    </div>
  )
}

interface ButtonsProps {
  readonly seen: DesignSeen
  readonly say: SayDesign
  readonly formId: string
  readonly isClosed: boolean
  readonly isQuiet: boolean
  readonly onBack: () => void
  readonly onAgree: () => void
  readonly onDrop: () => void
  readonly onLeave: () => void
  readonly onNext: (event: { readonly preventDefault: () => void }) => void
}

/** Under the page. For a moment after another one has come they take no press. */
export function Buttons(props: ButtonsProps): ReactElement {
  const { seen, say, formId, isClosed, isQuiet, onBack, onAgree, onDrop, onLeave } = props
  const { stage, work, isUnsettled, column } = seen
  const isShut = isQuiet || work !== null
  if (isClosed || stage === 'list')
    return (
      <button type="button" className="button-primary" aria-disabled={isShut} onClick={onLeave}>
        {say(isClosed ? 'close_plain' : 'close')}
      </button>
    )
  if (stage === 'column' && column?.of.field === null)
    return (
      <button type="button" className="button-primary" aria-disabled={isShut} onClick={onDrop}>
        {say('back')}
      </button>
    )
  if (stage === 'form' || stage === 'column')
    return (
      <>
        <button type="button" className="button-secondary" aria-disabled={isShut} onClick={onDrop}>
          {say('cancel')}
        </button>
        <button
          type="submit"
          form={formId}
          className="button-primary"
          aria-disabled={isShut}
          onClick={props.onNext}
        >
          {say('next')}
        </button>
      </>
    )
  const agree = column === null ? 'agree' : 'name_agree'
  const isSaving = work === 'adding' || work === 'renaming'
  return (
    <>
      <button
        type="button"
        className="button-secondary"
        aria-disabled={isShut || isUnsettled}
        onClick={onBack}
      >
        {say('back')}
      </button>
      <button type="button" className="button-primary" aria-disabled={isShut} onClick={onAgree}>
        {say(isSaving ? work : isUnsettled ? 'add_again' : agree)}
      </button>
    </>
  )
}

interface QuestionProps {
  readonly seen: DesignSeen
  readonly say: SayDesign
  readonly onLeave: () => void
  readonly onStay: () => void
}

export function Question({ seen, say, onLeave, onStay }: QuestionProps): ReactElement {
  const { isUnsettled, stage, column } = seen
  const ofPage = column === null ? 'leave_unknown_add' : 'name_leave_unknown'
  const unknown = stage === 'list' ? 'leave_unknown_undo' : ofPage
  const notDone = column === null ? 'leave_title' : 'name_leave_title'
  return (
    <ConfirmDialog
      title={say(isUnsettled ? 'leave_unknown_title' : notDone)}
      confirmLabel={say(isUnsettled ? 'leave_unknown' : 'leave')}
      cancelLabel={say('stay')}
      pending={false}
      onConfirm={onLeave}
      onCancel={onStay}
    >
      <p>{say(isUnsettled ? unknown : 'leave_text')}</p>
    </ConfirmDialog>
  )
}
