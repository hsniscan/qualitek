import {
  act,
  cloneElement,
  useMemo,
  useReducer,
  useSyncExternalStore,
  type ReactElement,
} from 'react'
import { beforeEach, vi } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type { RecordHistory } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import type { GridPanelProps } from '../grid/GridPanel.tsx'
import type { AskHistory, HistoryAnswer } from '../grid/row-history.ts'
import { all, click, hand } from '../grid/test-support.tsx'
import type { GridRow } from '../grid/types.ts'
import { cellWrites } from '../grid/write/cell-writes.ts'
import { writeKit } from '../grid/write/kit.ts'
import { settle } from '../grid/write/test-table.tsx'
import { translator } from '../messages.ts'
import { createLane } from '../modules/request-lane.ts'
import { useTableCard } from '../modules/use-table-card.tsx'
import type { TableClients } from '../modules/use-table.ts'
import { useLocation } from '../routing/routing.ts'
import { onScreen, WIDE } from '../test/screen.ts'
import { cell, fieldOf, given, GROVE_CARD, linkTo, refused, treeRecord } from './test-card.ts'

// The card itself beside a table of made-up trees, as the page holds it (modules/use-table-card.tsx), with the server a
// test gives it: for what is done in the table with what is read in the card.

const TABLE = '/projects/p/m/trees/tree_list'
const STAMP = 'first'
const VIEW = { id: 'tree_list', recordType: 'tree', stamp: STAMP } as TableView
const PERSON = 'person-1'
/** One for all that is drawn, as the page has it: with another one the card is written with anew. */
const T = translator('tr')
const LAYOUT = { ...GROVE_CARD, type: 'tree', person: PERSON, stamp: STAMP }
const writtenOf = (path: string, label: string): ReturnType<typeof fieldOf> =>
  fieldOf(path, label, 'text', { write: { field: path, required: false } })
/** Two columns of the table that is written in, a value it has no column for, and the way to another tree. */
const WRITTEN = {
  ...LAYOUT,
  tabs: LAYOUT.tabs.map((tab) =>
    tab.id === 'history'
      ? tab
      : {
          ...tab,
          boxes: [
            {
              ...{ kind: 'facts' as const, id: 'rest', label: null },
              fields: [
                writtenOf('note', 'Açıklama'),
                writtenOf('last', 'Son sütun'),
                writtenOf('bark', 'Kabuk'),
                fieldOf('neighbour', 'Komşu', 'link', { opens: 'tree' }),
              ],
            },
          ],
        },
  ),
}
/** How the card is arranged for everybody by now (decision 0032, 7c): each time with other boxes. */
let arranged: { readonly times: number; readonly hidden: readonly string[] } = {
  times: 0,
  hidden: [],
}
let onArranged = (): void => undefined
const arrangement = {
  subscribe: (listener: () => void) => {
    onArranged = listener
    return () => {
      onArranged = () => undefined
    }
  },
  now: () => arranged,
}
/** Somebody hides these values, and shows all the others. The table is read anew for it, which the test does. */
export const arrangeCard = (hidden: readonly string[]): void => {
  act(() => {
    arranged = { times: arranged.times + 1, hidden }
    onArranged()
  })
}
const stampNow = (): string =>
  arranged.times === 0 ? STAMP : `${STAMP}, arranged ${String(arranged.times)}`
const writtenNow = (): object => ({
  ...{ ...WRITTEN, stamp: stampNow() },
  tabs: WRITTEN.tabs.map((tab) => ({
    ...tab,
    boxes: tab.boxes.map((box) =>
      'fields' in box
        ? {
            ...{ ...box, id: `${box.id} ${String(arranged.times)}` },
            fields: box.fields.filter(({ path }) => !arranged.hidden.includes(path)),
          }
        : box,
    ),
  })),
})
const numberOf = (record: string): number => Number(record.replace('tree-', ''))
/** The tree of the table, as its card reads it. */
const cardOf = ({ id, version, key, values, can }: GridRow): ReturnType<typeof treeRecord> => {
  const { note = null, last = null, bark = null } = values
  const next = numberOf(id) + 7
  const neighbour = cell(linkTo(`tree-${String(next)}`, String(next)))
  const more = {
    ...{ key, version, stamp: stampNow() },
    ...(can === undefined ? {} : { can: { ...can, writable: [...can.writable] } }),
  }
  return treeRecord(id, { note, last, bark, neighbour }, more)
}
const nobody = (): Promise<void> => Promise.resolve()
const first = (): number => 1
const nothing = (): void => undefined

const answerOf = (answer: HistoryAnswer): ApiResult<RecordHistory> => {
  if (answer.kind === 'page') return given({ ...answer.page, stamp: stampNow() })
  if (answer.kind === 'failed') return refused('internal_error')
  return refused(answer.kind === 'gone' ? 'not_found' : 'validation_failed')
}

/** What the records were asked for, of which record. */
export const read: string[] = []
beforeEach(() => {
  read.length = 0
  arranged = { times: 0, hidden: [] }
  onScreen(WIDE)
  window.history.replaceState(null, '', TABLE)
})

export interface BesideOptions {
  readonly ask: AskHistory
  /** Of the record as the card reads it; null: it is not there for this person. */
  readonly versionOf?: (record: string) => number | null
  /** The trees at the server: the card shows them, and is written in with what the table is written with. */
  readonly rowOf?: (n: number) => GridRow
}

function Beside({
  panel,
  options: { ask, versionOf = first, rowOf },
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
          card: () => Promise.resolve(given(rowOf === undefined ? LAYOUT : writtenNow())),
          cardRecord: (_project: string, _type: string, record: string) => {
            read.push(record)
            if (rowOf !== undefined) return Promise.resolve(given(cardOf(rowOf(numberOf(record)))))
            const version = versionOf(record)
            const key = `Koru 0 / ${record.replace('tree-', '')}`
            return Promise.resolve(
              version === null
                ? refused('not_found')
                : given(treeRecord(record, {}, { key, version, stamp: STAMP })),
            )
          },
          linkedRecords: () => Promise.resolve(given({ groups: [], stamp: stampNow() })),
          recordHistory: async (
            _project: string,
            _type: string,
            record: string,
            { before }: { readonly before?: string },
          ) => answerOf(await ask(record, before)),
        },
      }) as unknown as TableClients,
    [ask, versionOf, rowOf],
  )
  const { writes = null } = panel.props
  const now = useSyncExternalStore(arrangement.subscribe, arrangement.now)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- another reading of the table for each arrangement
  const view = useMemo(() => ({ ...VIEW, stamp: stampNow() }), [now])
  const { beside, panel: own } = useTableCard({
    ...(rowOf === undefined || writes === null
      ? {}
      : { writes: cellWrites(writes), kit: writeKit }),
    ...{ t: T, locale: 'tr', timeZone: 'Europe/Istanbul', clients, card },
    ...{ projectId: 'p', moduleId: 'trees', person: PERSON, view, acted: 0, onGone },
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
/** The number of the tree it shows; null: none, or it is still being read. */
export const treeInCard = (): number | null => {
  const [, number] = /(\d+)$/.exec(card()?.querySelector('h2')?.textContent.trim() ?? '') ?? []
  return number === undefined ? null : Number(number)
}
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
