import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { WriteStore } from '../grid/write/write-store.ts'
import type * as ProposalWindows from '../proposals/windows.ts'
import { useLate } from '../ui/use-late.ts'
import type { Lane } from './request-lane.ts'

type Windows = typeof ProposalWindows
const loadWindows = (): Promise<Windows> => import('../proposals/windows.ts')

/** The list of whoever says yes or no, or what the person and their colleagues have asked for. */
export type ProposalSide = 'decide' | 'own'

export interface ProposalsProps {
  readonly context: CellContext
  readonly records: RecordsClient
  readonly lane: Lane
  readonly projectId: string
  readonly person: string
  readonly timeZone: string
  readonly view: TableView
  /** Null: nothing is written here, or not yet. */
  readonly writes: CellWrites | null
  readonly onWritten: () => void
  readonly onRenew: () => void
  readonly onOtherPerson: () => Promise<void>
  readonly onSignInAgain: () => void
}

/** What the table needs of the windows of values that wait for a yes. */
export interface ProposalsOffer {
  readonly open: (side: ProposalSide) => void
  /** The window could not be loaded. */
  readonly hasFailed: boolean
  /** Another number: something was decided here, or taken back. */
  readonly decided: number
}

interface Opened {
  readonly side: ProposalSide
  readonly view: TableView
  readonly store: WriteStore | null
}

/** The two windows of values that wait for a yes (decision 0034 §7): over the table, and not in it. */
export function useProposals(props: ProposalsProps): {
  readonly offer: ProposalsOffer
  readonly window: ReactElement | null
} {
  const { view, writes } = props
  const [opened, setOpened] = useState<Opened | null>(null)
  const [decided, setDecided] = useState(0)
  const onClose = useCallback(() => {
    setOpened(null)
  }, [])
  const isWanted = opened !== null
  const { part, hasFailed } = useLate(loadWindows, { isNear: false, isWanted }, onClose)
  /** What Ctrl+Z says of them, for as long as the table is there. */
  const steps = useRef(new Map<string, { readonly store: WriteStore; readonly view: string }>())
  useEffect(() => {
    const own = steps.current
    return () => {
      for (const [id, { store, view: table }] of own) store.bound({ id, view: table }, false)
      own.clear()
    }
  }, [])
  const onAccepted = useCallback(
    (id: string, isThere: boolean) => {
      const store = opened?.store ?? null
      if (opened === null || store === null) return
      const table = opened.view.id
      if (isThere) steps.current.set(id, { store, view: table })
      else steps.current.delete(id)
      store.bound({ id, view: table }, isThere, 'accepted')
    },
    [opened],
  )
  const Window =
    opened === null ? null : part?.[opened.side === 'own' ? 'OwnDialog' : 'DecideDialog']
  return {
    offer: {
      ...{ hasFailed, decided },
      open: (side) => {
        setOpened({ side, view, store: writes?.store ?? null })
      },
    },
    window:
      opened === null || Window == null ? null : (
        <Window
          {...props}
          {...{ view: opened.view, store: opened.store, onAccepted, onClose }}
          onDecided={() => {
            setDecided((times) => times + 1)
          }}
        />
      ),
  }
}
