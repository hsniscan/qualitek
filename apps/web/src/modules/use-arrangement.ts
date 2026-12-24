import { useMemo, useState } from 'react'
import type { TableView, ViewsClient } from '../api/views-client.ts'
import type { Arrangement } from '../grid/columns/arrangement.ts'
import { arrangementKeeper } from './arrangement-keeper.ts'

export interface KeptArrangement {
  readonly arrangement: Arrangement
  readonly onArrange: (arrangement: Arrangement) => void
  /** Null: the last change was kept, or is on its way. */
  readonly onKeepAgain: (() => void) | null
}

export interface ArrangementOwner {
  readonly projectId: string
  /** Who is signed in on this page. */
  readonly person: string
  readonly view: TableView
  readonly onOtherPerson: () => Promise<void>
}

/** How this person has arranged the table: as it was read with it, and kept whenever it changes. */
export function useArrangement(views: ViewsClient, owner: ArrangementOwner): KeptArrangement {
  const { projectId, person, view, onOtherPerson } = owner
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
  return {
    arrangement: view.arrangement,
    onArrange: keeper.keep,
    onKeepAgain: isKept ? null : keeper.again,
  }
}
