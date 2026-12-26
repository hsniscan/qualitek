import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import type { ViewsClient } from '../api/views-client.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { TableDesigning } from '../table-design/designing.ts'
import type { DesignRun } from '../table-design/design-run.ts'
import { useLate } from '../ui/use-late.ts'
import { useLatest, type TableNow } from './window-lock.ts'

export interface DesignPanelOptions {
  readonly context: CellContext
  readonly views: ViewsClient
  readonly projectId: string
  readonly table: TableNow
  /** Of the project: when the last change was made there. */
  readonly timeZone: string
  /** The table is another one now, or may be: it is read anew. */
  readonly onRenew: () => void
}

export interface TableDesigner {
  /** `path`: the column they are at. Undefined: this person changes no table. */
  readonly open: ((path: string | null) => void) | undefined
  /** The panel could not be loaded. */
  readonly note: ReactElement | null
  /** While it is open: also over a table that is read anew. */
  readonly window: ReactElement | null
  /** The column that was added here last, for as long as the page is open. */
  readonly added: string | null
  /** The column they are led to once the panel is closed; null: none, or they are there. */
  readonly leadTo: string | null
  readonly onLed: () => void
}

const loadDesigning = (): Promise<TableDesigning> =>
  import('../table-design/designing.ts').then((loaded) => loaded.designing)

interface Open {
  /** Another panel for another opening: nothing of the one before is in it. */
  readonly id: string
  readonly run: DesignRun
}

/** "Tabloyu düzenle": the panel in which a table is changed for everybody in the project (decision 0031). */
export function useDesignPanel(options: DesignPanelOptions): TableDesigner {
  const { context, views, projectId, table, timeZone, onRenew } = options
  const { view, isClosed } = table
  const mayDesign = view.design === true && !isClosed
  /** What the panel takes is on its way: for the column they were at. */
  const [asked, setAsked] = useState<{ readonly path: string | null } | null>(null)
  const [open, setOpen] = useState<Open | null>(null)
  const [added, setAdded] = useState<string | null>(null)
  const [leadTo, setLeadTo] = useState<string | null>(null)
  const latest = useLatest({ view, onRenew })
  const { part, hasFailed } = useLate(
    loadDesigning,
    { isNear: false, isWanted: asked !== null },
    () => {
      setAsked(null)
    },
  )

  const begin = (path: string | null, { createDesignRun }: TableDesigning): void => {
    const { id } = view
    const run = createDesignRun({
      read: () => views.design(projectId, id),
      add: (what) => views.addColumn(projectId, id, what),
      revert: (what) => views.revertColumn(projectId, id, what),
      columns: () => latest.current.view.columns,
      at: path,
      onChanged: () => {
        const { done } = run.seen()
        setAdded(done?.was === 'added' ? done.field : null)
        latest.current.onRenew()
      },
    })
    run.open()
    setLeadTo(null)
    setOpen({ id: crypto.randomUUID(), run })
  }
  const beginning = useLatest(begin)
  useEffect(() => {
    if (asked === null || part === null) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what it takes has only arrived now
    setAsked(null)
    beginning.current(asked.path, part)
  }, [asked, part, beginning])

  // The table was read anew under it.
  const run = open?.run
  const seenView = useRef(view)
  useEffect(() => {
    if (seenView.current === view) return
    seenView.current = view
    run?.renewed()
  }, [view, run])
  useEffect(() => () => run?.stop(), [run])

  const close = (): void => {
    const seen = run?.seen()
    // What was sent last may be done: the table shows whether it is.
    if (seen?.isUnsettled === true) onRenew()
    if (seen?.done?.was === 'added') setLeadTo(seen.done.field)
    setOpen(null)
  }
  // The button they came from is another one when the table was read anew: nothing has given it the focus back.
  const wasOpen = useRef(false)
  const isOpen = open !== null
  useLayoutEffect(() => {
    if (wasOpen.current && !isOpen && document.activeElement === document.body)
      document.querySelector<HTMLElement>('.grid-columns button')?.focus()
    wasOpen.current = isOpen
  }, [isOpen])

  const onLed = useCallback(() => {
    setLeadTo(null)
  }, [])
  return {
    open: mayDesign
      ? (path) => {
          if (part === null) setAsked({ path })
          else begin(path, part)
        }
      : undefined,
    note: hasFailed ? (
      <p role="alert" className="table-note">
        {context.t('table_add_failed')}
      </p>
    ) : null,
    window:
      open === null || part === null ? null : (
        <part.DesignPanel
          key={open.id}
          {...{ context, timeZone, isClosed: !mayDesign, onClose: close }}
          {...{ run: open.run, label: view.label, columns: view.columns }}
        />
      ),
    ...{ added, leadTo, onLed },
  }
}
