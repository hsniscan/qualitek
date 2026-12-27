import type { ReactElement } from 'react'
import { AlertBox } from '../auth/FormAlert.tsx'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { kindOf, typedIn, type Change, type DesignSeen } from './design-state.ts'
import type { DesignMessageKey, SayDesign } from './messages-design.ts'

// What stands around the pages of the panel, and in place of them once it is only read.

/** What was typed is of the page, whatever is asked for from it: a new column, a name, another name for one that comes back. */
const pageOf = ({ returning, column }: DesignSeen): 'restore' | 'rename' | 'add' =>
  returning !== null ? 'restore' : column !== null ? 'rename' : 'add'
const LOCKED = { add: 'locked', rename: 'name_locked', restore: 'restore_locked' } as const
const NOT_DONE = {
  add: 'leave_title',
  rename: 'name_leave_title',
  restore: 'restore_leave_title',
} as const
/** By what is asked for: the words on the button, while it is saved, and what nobody knows when they leave then. */
const AGREE: Readonly<Record<Change['is'], DesignMessageKey>> = {
  ...{ add: 'agree', rename: 'name_agree', archive: 'archive_agree', restore: 'restore_agree' },
}
const UNKNOWN: Readonly<Record<Change['is'], DesignMessageKey>> = {
  ...{ add: 'leave_unknown_add', rename: 'name_leave_unknown' },
  ...{ archive: 'archive_leave_unknown', restore: 'restore_leave_unknown' },
}

interface LockedProps {
  readonly seen: DesignSeen
  readonly say: SayDesign
}

/** In place of everything that was read with the rights of before: what they typed, to be copied. */
export function Locked({ seen, say }: LockedProps): ReactElement {
  const { isUnsettled, work } = seen
  const typed = typedIn(seen)
  const notDone = LOCKED[pageOf(seen)]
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
  /** To the list. */
  readonly onDrop: () => void
  /** From the new name of a column that comes back to where it was chosen. */
  readonly onUnname: () => void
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
  if (stage === 'archived' || (stage === 'column' && column?.of.field === null))
    return (
      <button type="button" className="button-primary" aria-disabled={isShut} onClick={onDrop}>
        {say('back')}
      </button>
    )
  if (stage === 'form' || stage === 'column' || stage === 'name')
    return (
      <>
        <button
          type="button"
          className="button-secondary"
          aria-disabled={isShut}
          onClick={stage === 'name' ? props.onUnname : onDrop}
        >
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
  const kind = kindOf(seen)
  const isSaving = work !== null && work !== 'asking'
  const isRemoval = kind === 'archive'
  return (
    <>
      <button
        type="button"
        className="button-secondary"
        aria-disabled={isShut || isUnsettled}
        onClick={onBack}
      >
        {say(isRemoval ? 'cancel' : 'back')}
      </button>
      <button
        type="button"
        className={isRemoval ? 'button-primary button-danger' : 'button-primary'}
        aria-disabled={isShut}
        onClick={onAgree}
      >
        {say(isSaving ? work : isUnsettled ? 'add_again' : AGREE[kind])}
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
  const { isUnsettled, stage } = seen
  const unknown = stage === 'list' ? 'leave_unknown_undo' : UNKNOWN[kindOf(seen)]
  const notDone = NOT_DONE[pageOf(seen)]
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
