import type { ReactElement } from 'react'
import type { PageAction } from '../people/use-page-action.ts'
import { Lines } from './boxes.tsx'
import type { Wording } from './effect-text.ts'
import { refusalText } from './refusal-text.ts'

/** Why the last thing asked for was refused, and what it is about. Empty when nothing was. */
export function RefusalAlert({
  action,
  closedModules,
  retry,
  ...wording
}: Wording & {
  readonly action: Pick<PageAction, 'error' | 'alertRef'>
  readonly closedModules: readonly string[]
  /** Asks the same again; null where that cannot help. */
  readonly retry: (() => void) | null
}): ReactElement {
  const { error, alertRef } = action
  const text = error === null ? null : refusalText(error, wording, { closedModules })
  return (
    <div ref={alertRef} role="alert" tabIndex={-1} className="alert role-alert">
      {text === null ? null : (
        <>
          <p>{text.main}</p>
          <Lines lines={text.lines} />
          {text.more ? <p>{wording.t('roles_refusal_maybe_more')}</p> : null}
          {retry === null ? null : (
            <button type="button" className="button-secondary" onClick={retry}>
              {wording.t('retry')}
            </button>
          )}
        </>
      )}
    </div>
  )
}
