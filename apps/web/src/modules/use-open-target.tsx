import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import type { NearNumbers, RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import type { OpenRecordDialog } from '../form/OpenRecordDialog.tsx'
import type { CellContext } from '../grid/cell-value.ts'
import { writeOpen } from '../grid/lead.ts'
import type { OpenRecordFrom } from '../grid/open-record.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { MissingRecord } from '../grid/write/openings.ts'
import type { Lane } from './request-lane.ts'

export interface OpenTargetProps {
  readonly records: RecordsClient
  /** One question at a time beside the lists, as everything a cell asks. */
  readonly lane: Lane
  readonly projectId: string
  readonly person: string
  readonly view: TableView
  readonly context: CellContext
  /** Null: what writing takes is not there yet. */
  readonly writes: CellWrites | null
}

export interface OpenTarget {
  /** Null: nothing can be opened yet, and no button says so. */
  readonly open: OpenRecordFrom | null
  /** While it is open. */
  readonly window: ReactElement | null
}

type OpenWindow = typeof OpenRecordDialog
const loadWindow = (): Promise<OpenWindow> =>
  import('../form/OpenRecordDialog.tsx').then((loaded) => loaded.OpenRecordDialog)
/** It could not be loaded: nobody has asked for it, so it is only tried again. */
const AGAIN_MS = 5_000

interface Asked {
  /** When the rights have changed there are others: the window goes, and none opens by itself. */
  readonly from: CellWrites
  readonly missing: MissingRecord
  readonly records: readonly string[]
}

const NO_WAY = { isWanted: () => true, first: true } as const

/**
 * Opening the record whose number was typed into a cell and is not there yet (decision 0024, section 10). The window is
 * loaded behind what writing takes, before anybody can press: pressed, it is there at once, and no key falls between.
 */
export function useOpenTarget(props: OpenTargetProps): OpenTarget {
  const { records, lane, projectId, person, view, context, writes } = props
  const { recordType } = view
  const hasAny = useMemo(
    () => view.columns.some(({ write }) => write?.opens !== undefined),
    [view.columns],
  )
  const [Window, setWindow] = useState<OpenWindow | null>(null)
  const [tries, setTries] = useState(0)
  const [asked, setAsked] = useState<Asked | null>(null)

  const isAwaited = hasAny && writes !== null && Window === null
  useEffect(() => {
    if (!isAwaited) return undefined
    let timer: number | undefined
    let isOver = false
    loadWindow().then(
      (loaded) => {
        if (!isOver) setWindow(() => loaded)
      },
      () => {
        if (isOver) return
        timer = window.setTimeout(() => {
          setTries((last) => last + 1)
        }, AGAIN_MS)
      },
    )
    return () => {
      isOver = true
      window.clearTimeout(timer)
    }
  }, [isAwaited, tries])

  const open = useMemo<OpenRecordFrom | null>(() => {
    if (!hasAny || writes === null || Window === null) return null
    return (missing, record) => {
      // What is in an open box is written first: it may be another number by now.
      writeOpen()
      const now = writes.missing().find(({ key }) => key === missing.key)
      const waiting = new Set([
        ...(now?.waiting ?? []).map((one) => one.record),
        ...(record === undefined ? [] : [record]),
      ])
      if (waiting.size > 0)
        setAsked({ from: writes, missing: now ?? missing, records: [...waiting] })
    }
  }, [hasAny, writes, Window])

  const near = useCallback(
    async ({ column, number, beside }: MissingRecord): Promise<NearNumbers | null> => {
      const question = { field: column.path, person, near: { text: number, with: beside } }
      const result = await lane.run(() => records.near(projectId, recordType, question), NO_WAY)
      return result?.ok === true ? result.data : null
    },
    [lane, records, projectId, recordType, person],
  )
  const options = useCallback(
    async (...[type, question]: Parameters<Parameters<OpenWindow>[0]['options']>) => {
      const result = await lane.run(() => records.options(projectId, type, question), NO_WAY)
      return result?.ok === true ? result.data : null
    },
    [lane, records, projectId],
  )
  const onClose = useCallback(() => {
    setAsked(null)
  }, [])
  return {
    open,
    window:
      asked === null || asked.from !== writes || Window === null ? null : (
        <Window
          {...{ context, projectId, person, near, options, onClose }}
          writes={asked.from}
          client={records}
          missing={asked.missing}
          records={asked.records}
        />
      ),
  }
}
