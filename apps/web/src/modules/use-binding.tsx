import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import type { TextGroup } from '../api/texts-schema.ts'
import type { TableView } from '../api/views-client.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { GridColumn } from '../grid/types.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { WriteStore } from '../grid/write/write-store.ts'
import type { BindDialog } from '../texts/bind/BindDialog.tsx'
import { useLate } from '../ui/use-late.ts'
import type { Lane } from './request-lane.ts'

type BindWindow = typeof BindDialog
const loadWindow = (): Promise<BindWindow> =>
  import('../texts/bind/BindDialog.tsx').then((loaded) => loaded.BindDialog)

export interface BindingProps {
  readonly context: CellContext
  readonly records: RecordsClient
  readonly lane: Lane
  readonly projectId: string
  readonly person: string
  readonly view: TableView
  /** Null: nothing is written here, or not yet. */
  readonly writes: CellWrites | null
  /** The list is open, and the window may be wanted. */
  readonly isNear: boolean
  readonly onWritten: () => void
  readonly onRenew: () => void
  readonly onOtherPerson: () => Promise<void>
  readonly onSignInAgain: () => void
}

/** What the list "Yüklemeden kalanlar" needs of it. */
export interface BindOffer {
  /** Null: the text of this line cannot be linked here. */
  readonly of: (group: TextGroup) => (() => void) | null
  /** The window could not be loaded. */
  readonly hasFailed: boolean
}

interface Opened {
  readonly view: TableView
  readonly column: GridColumn
  readonly group: TextGroup
  readonly store: WriteStore
}

/** The column of a text that names a record which was not found, where this person writes into records that are there. */
export function bindColumn(view: TableView, { kind, path }: TextGroup): GridColumn | null {
  if (kind !== 'undefined') return null
  const column = [...view.columns, ...(view.others ?? [])].find((one) => one.path === path)
  const { write } = column ?? {}
  const isOffered = write?.link === true && write.only !== 'create' && write.through !== true
  return column !== undefined && isOffered ? column : null
}

/** The window that links a text on all its records (decision 0034 §4a): over the table, in the place of the list. */
export function useBinding(props: BindingProps): {
  readonly offer: BindOffer
  readonly window: ReactElement | null
} {
  const { view, writes, isNear } = props
  const [opened, setOpened] = useState<Opened | null>(null)
  const { part: Window, hasFailed } = useLate(
    loadWindow,
    { isNear, isWanted: opened !== null },
    () => {
      setOpened(null)
    },
  )
  /** What Ctrl+Z says of them, for as long as the table is there. */
  const steps = useRef(new Map<string, { readonly store: WriteStore; readonly view: string }>())
  useEffect(() => {
    const own = steps.current
    return () => {
      for (const [id, { store, view: table }] of own) store.bound({ id, view: table }, false)
      own.clear()
    }
  }, [])
  const onBound = useCallback(
    (id: string, isThere: boolean) => {
      if (opened === null) return
      const { store, view: table } = opened
      if (isThere) steps.current.set(id, { store, view: table.id })
      else steps.current.delete(id)
      store.bound({ id, view: table.id }, isThere)
    },
    [opened],
  )
  return {
    offer: {
      hasFailed,
      of: (group) => {
        const column = bindColumn(view, group)
        if (column === null || writes === null) return null
        return () => {
          setOpened({ view, column, group, store: writes.store })
        }
      },
    },
    window:
      opened === null || Window === null ? null : (
        <Window
          {...props}
          {...opened}
          onBound={onBound}
          onClose={() => {
            setOpened(null)
          }}
        />
      ),
  }
}
