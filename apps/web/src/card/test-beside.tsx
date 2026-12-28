import { act, cloneElement, useMemo, useReducer, type ReactElement } from 'react'
import { beforeEach, vi } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type { RecordHistory } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import type { GridPanelProps } from '../grid/GridPanel.tsx'
import type { AskHistory, HistoryAnswer } from '../grid/row-history.ts'
import { all, click, hand } from '../grid/test-support.tsx'
import { settle } from '../grid/write/test-table.tsx'
import { translator } from '../messages.ts'
import { createLane } from '../modules/request-lane.ts'
import { useTableCard } from '../modules/use-table-card.tsx'
import type { TableClients } from '../modules/use-table.ts'
import { useLocation } from '../routing/routing.ts'
import { onScreen, WIDE } from '../test/screen.ts'
import { given, GROVE_CARD, refused, treeRecord } from './test-card.ts'

// The card itself beside a table of made-up trees, as the page holds it (modules/use-table-card.tsx), with the server a
// test gives it: for what is done in the table with what is read in the card.

const TABLE = '/projects/p/m/trees/tree_list'
const STAMP = 'first'
const VIEW = { id: 'tree_list', recordType: 'tree', stamp: STAMP } as TableView
const PERSON = 'person-1'
const LAYOUT = { ...GROVE_CARD, type: 'tree', person: PERSON, stamp: STAMP }
const nobody = (): Promise<void> => Promise.resolve()
const first = (): number => 1
const nothing = (): void => undefined

const answerOf = (answer: HistoryAnswer): ApiResult<RecordHistory> => {
  if (answer.kind === 'page') return given({ ...answer.page, stamp: STAMP })
  if (answer.kind === 'failed') return refused('internal_error')
  return refused(answer.kind === 'gone' ? 'not_found' : 'validation_failed')
}

/** What the records were asked for, of which record. */
export const read: string[] = []
beforeEach(() => {
  read.length = 0
  onScreen(WIDE)
  window.history.replaceState(null, '', TABLE)
})

export interface BesideOptions {
  readonly ask: AskHistory
  /** Of the record as the card reads it; null: it is not there for this person. */
  readonly versionOf?: (record: string) => number | null
}

function Beside({
  panel,
  options: { ask, versionOf = first },
}: {
  readonly panel: ReactElement<Partial<GridPanelProps>>
  readonly options: BesideOptions
}): ReactElement {
  const [type, id] = useLocation().split('?')[0]?.split('/r/')[1]?.split('/') ?? []
  const card = useMemo(
    () => (type === undefined || id === undefined ? null : { type, id: decodeURIComponent(id) }),
    [type, id],
  )
  const [gone, onGone] = useReducer((times: number) => times + 1, 0)
  const clients = useMemo(
    () =>
      ({
        desk: { asking: createLane(1) },
        records: {
          card: () => Promise.resolve(given(LAYOUT)),
          cardRecord: (_project: string, _type: string, record: string) => {
            read.push(record)
            const version = versionOf(record)
            const key = `Koru 0 / ${record.replace('tree-', '')}`
            return Promise.resolve(
              version === null
                ? refused('not_found')
                : given(treeRecord(record, {}, { key, version, stamp: STAMP })),
            )
          },
          linkedRecords: () => Promise.resolve(given({ groups: [], stamp: STAMP })),
          recordHistory: async (
            _project: string,
            _type: string,
            record: string,
            { before }: { readonly before?: string },
          ) => answerOf(await ask(record, before)),
        },
      }) as unknown as TableClients,
    [ask, versionOf],
  )
  const { beside, panel: own } = useTableCard({
    ...{ t: translator('tr'), locale: 'tr', timeZone: 'Europe/Istanbul', clients, card },
    ...{ projectId: 'p', moduleId: 'trees', person: PERSON, view: VIEW, acted: 0, onGone },
    ...{ isReading: false, isAway: false, onRenew: nothing, onOtherPerson: nobody },
  })
  return (
    <>
      {cloneElement(panel, { card: beside, written: gone })}
      {own}
    </>
  )
}

/** For `openGrid`, `openWoods` and `openGroups`. */
export const cardBeside = (
  options: BesideOptions,
): { readonly around: (panel: ReactElement) => ReactElement } => ({
  around: (panel) => (
    <Beside panel={panel as ReactElement<Partial<GridPanelProps>>} options={options} />
  ),
})

export const arrive = async (): Promise<void> => {
  await act(() => vi.dynamicImportSettled())
  await settle()
}
export const card = (): HTMLElement | null =>
  document.querySelector('aside.record-card, dialog.record-card[open]')
export const inCard = (name: string): HTMLElement => {
  const found = [...(card()?.querySelectorAll<HTMLElement>('button') ?? [])].find(
    (one) => (one.getAttribute('aria-label') ?? one.textContent) === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
/** Under the table, as far as they stand on a record. */
export const historyButton = (): HTMLElement | undefined =>
  all('.grid-status button').find((one) => one.textContent === 'Geçmiş')
export const pressHistory = async (): Promise<void> => {
  const button = historyButton()
  if (button === undefined) throw new Error('there is no history here')
  // As a mouse does it: the button may be pressed only where the press lets it.
  hand('mousedown', button)
  click(button)
  await arrive()
}
/** A step back in the browser takes it away, which comes a moment later. */
export const closes = async (press: () => void): Promise<void> => {
  const step = new Promise((resolve) => {
    window.addEventListener('popstate', resolve, { once: true })
  })
  press()
  await act(async () => {
    await step
  })
  await settle()
}
export const closeCard = (): Promise<void> =>
  closes(() => {
    click(inCard('Kartı kapat'))
  })
