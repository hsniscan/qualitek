import { useCallback, useMemo, useState } from 'react'
import type { TableView, ViewsClient } from '../api/views-client.ts'
import { ownArrangement, type Arrangement } from '../grid/columns/arrangement.ts'
import { arrangementKeeper } from './arrangement-keeper.ts'

export interface KeptArrangement {
  readonly arrangement: Arrangement
  readonly onArrange: (arrangement: Arrangement) => void
  /** Null: the last change was kept, or is on its way. */
  readonly onKeepAgain: (() => void) | null
  /** Takes note that everybody has another arrangement now, which took theirs away; null: there is nothing to say. */
  readonly onSeen: (() => void) | null
}

export interface ArrangementOwner {
  readonly projectId: string
  /** Who is signed in on this page. */
  readonly person: string
  readonly view: TableView
  readonly onOtherPerson: () => Promise<void>
  /** The arrangement for everybody of which they know, whatever is read later; undefined: of none yet. */
  readonly known: string | null | undefined
  /** It must keep its identity. */
  readonly onKnown: (layout: string | null) => void
}

/** How this person has arranged the table: as it was read with it, and kept whenever it changes. */
export function useArrangement(views: ViewsClient, owner: ArrangementOwner): KeptArrangement {
  const { projectId, person, view, onOtherPerson, known, onKnown } = owner
  const [isKept, setIsKept] = useState(true)
  const keeper = useMemo(
    () =>
      arrangementKeeper({
        save: (arrangement) => views.saveArrangement(projectId, view.id, { person, arrangement }),
        onKept: setIsKept,
        onOtherPerson: () => {
          void onOtherPerson()
        },
      }),
    [views, projectId, view.id, person, onOtherPerson],
  )
  // Said of the table it was made on, however late it is sent: that may be another one by then.
  const onArrange = useCallback(
    (arrangement: Arrangement): void => {
      keeper.keep(ownArrangement(view, arrangement))
      // It says on which arrangement for everybody it was made: with that they have moved on to it.
      onKnown(view.layout)
    },
    [keeper, view, onKnown],
  )
  return {
    arrangement: view.arrangement,
    onArrange,
    onKeepAgain: isKept ? null : keeper.again,
    onSeen:
      view.arrangement.wasReset === true && known !== view.layout
        ? () => {
            onArrange(view.arrangement)
          }
        : null,
  }
}
