import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react'
import type { ViewsClient } from '../api/views-client.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { Arrangement } from '../grid/columns/arrangement.ts'
import type { TableDesigning } from '../table-design/designing.ts'
import type { DesignRun } from '../table-design/design-state.ts'
import { labelText } from '../ui/show.ts'
import { useLate } from '../ui/use-late.ts'
import { columnsAdded } from './columns-added.ts'
import { useLatest, type TableNow } from './window-lock.ts'

export interface DesignPanelOptions {
  readonly context: CellContext
  readonly views: ViewsClient
  readonly projectId: string
  /** On whose behalf it is done: whose page this is, and not who is signed in by the time it is sent. */
  readonly person: string
  readonly table: TableNow
  /** Of the project: when the last change was made there. */
  readonly timeZone: string
  /** How this person has the table on their screen by now. */
  readonly arrangedNow: () => Arrangement
  /** The table is another one now, or may be: it is read anew. */
  readonly onRenew: () => void
  readonly onOtherPerson: () => Promise<void>
}

export interface TableDesigner {
  /** `path`: the column they are at. Undefined: this person changes no table. */
  readonly open: ((path: string | null) => void) | undefined
  /** The panel could not be loaded, or was taken away. */
  readonly note: ReactElement | null
  /** While it is open: also over a table that is read anew. */
  readonly window: ReactElement | null
  /** The columns that were added here last, for as long as the page is open. */
  readonly added: readonly string[]
  /** Those that were moved here last for everybody. */
  readonly moved: readonly string[]
  /** This person has changed how everybody finds the table, or taken that back, for as long as the page is open. */
  readonly hasArranged: boolean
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
  const { context, views, projectId, person, table, timeZone, onRenew, onOtherPerson } = options
  const { arrangedNow } = options
  const { view, isClosed } = table
  const mayDesign = view.design === true && !isClosed
  /** What the panel takes is on its way: for the column they were at. */
  const [asked, setAsked] = useState<{ readonly path: string | null } | null>(null)
  const [open, setOpen] = useState<Open | null>(null)
  const [added, setAdded] = useState<readonly string[]>([])
  const [moved, setMoved] = useState<readonly string[]>([])
  const [hasArranged, setHasArranged] = useState(false)
  const [leadTo, setLeadTo] = useState<readonly string[]>([])
  /** The session was somebody else's, and nobody could say whose it is, or it is theirs again. */
  const [isOfOther, setIsOfOther] = useState(false)
  const latest = useLatest({ view, onRenew, locale: context.locale })
  const isHere = useRef(true)
  useEffect(() => {
    isHere.current = true
    return () => {
      isHere.current = false
    }
  }, [])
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
      read: () => views.design(projectId, id, person),
      add: (what) => views.addColumn(projectId, id, { ...what, person }),
      column: (what) => views.column(projectId, id, { ...what, person }),
      rename: (what) => views.renameColumn(projectId, id, { ...what, person }),
      archive: (what) => views.archiveColumn(projectId, id, { ...what, person }),
      archived: () => views.archivedColumns(projectId, id, person),
      restore: (what) => views.restoreColumn(projectId, id, { ...what, person }),
      arrange: (what) => views.arrangeColumns(projectId, id, { ...what, person }),
      options: (what) => views.changeOptions(projectId, id, { ...what, person }),
      places: (what) => views.changePlaces(projectId, id, { ...what, person }),
      addToGroup: ({ group, ...what }) =>
        views.addGroupField(projectId, id, group, { ...what, person }),
      revert: (what) => views.revertColumn(projectId, id, { ...what, person }),
      nameOf: ({ label, place }) => labelText(label, latest.current.locale, place),
      columns: () => latest.current.view.columns,
      arrangement: arrangedNow,
      at: path,
      onChanged: () => {
        setAdded(run.seen().added)
        setMoved(run.seen().done?.moved ?? [])
        if (run.seen().done?.kind === 'arrange') setHasArranged(true)
        latest.current.onRenew()
      },
      onOtherPerson: () => {
        setOpen(null)
        void onOtherPerson().then(() => {
          // Whoever is here now has another page.
          if (!isHere.current) return
          setIsOfOther(true)
          // What was sent last may be done: the table shows whether it is.
          if (run.seen().isUnsettled) latest.current.onRenew()
        })
      },
    })
    run.open()
    setLeadTo([])
    setIsOfOther(false)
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
    // Of a table they may change no more nothing is asked.
    if (mayDesign) run?.renewed()
  }, [view, run, mayDesign])
  useEffect(() => () => run?.stop(), [run])

  const close = (): void => {
    const seen = run?.seen()
    // What was sent last may be done: the table shows whether it is.
    if (seen?.isUnsettled === true) onRenew()
    if (seen !== undefined) setLeadTo(seen.added)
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

  const marked = useMemo(() => columnsAdded(view.columns, added), [view.columns, added])
  const onLed = useCallback(() => {
    setLeadTo([])
  }, [])
  return {
    open: mayDesign
      ? (path) => {
          if (part === null) setAsked({ path })
          else begin(path, part)
        }
      : undefined,
    note:
      hasFailed || isOfOther ? (
        <p role="alert" className="table-note">
          {context.t(isOfOther ? 'error_person_changed' : 'table_add_failed')}
        </p>
      ) : null,
    window:
      open === null || part === null ? null : (
        <part.DesignPanel
          key={open.id}
          {...{ context, timeZone, isClosed: !mayDesign, onClose: close }}
          {...{ run: open.run, label: view.label, columns: view.columns }}
          hasForm={view.form !== null}
        />
      ),
    ...{ added: marked, moved, hasArranged, onLed },
    leadTo: columnsAdded(view.columns, leadTo)[0] ?? null,
  }
}
