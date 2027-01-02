import { useId, type ReactElement, type ReactNode } from 'react'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import {
  CompareGroups,
  CompareLists,
  type AskNames,
  type FirstProps,
  type ListProps,
} from './ComparedStep.tsx'
import type { ImportTable } from './entry.ts'
import { inOne, NumberCell, Part } from './parts.tsx'
import type { ImportState } from './session.ts'
import type { MappingView, WaitingRow, WorkSetup } from './sheet-work.ts'
import { SpellingsUsed } from './SpellingQuestions.tsx'
import { importTargets, type ImportTarget } from './targets.ts'
import { WindowTable } from './WindowTable.tsx'
import { countText } from './words.ts'

// What the window says of records that the rows of a file are written as besides, each linked to that of its row
// (decision 0034 §6). It knows no type: what they are called comes with the entry.

/** As they are called, and what they are linked to. */
export interface SecondNames {
  readonly label: string
  readonly host: string
}
export interface SecondSide {
  readonly names: SecondNames
  readonly table: ImportTable
  /** Where a column of the file may go. */
  readonly targets: readonly ImportTarget[]
  /** And the link, which the lists show. */
  readonly listed: readonly ImportTarget[]
  readonly nameOf: (path: string) => string
}

/** Null: the rows are written once. */
export function secondSide({ table, then }: WorkSetup, locale: Locale): SecondSide | null {
  if (then === undefined) return null
  const own = { recordType: then.type, columns: then.columns, lists: table.lists }
  const targets = importTargets(own, then.entry)
  const all = { ...own, columns: [...then.columns, then.link] }
  const listed = importTargets(all, then.entry)
  const names = new Map(listed.map(({ path, name }) => [path, labelText(name, locale, path)]))
  return {
    names: {
      label: labelText(then.label, locale, then.type),
      host: labelText(then.link.label, locale, ''),
    },
    ...{ table: all, targets, listed },
    nameOf: (path) => names.get(path) ?? path,
  }
}

/** The lists of a comparison, of these records. Null: there is nothing to list. */
export function secondList(
  props: FirstProps,
  side: SecondSide | null,
  askNames: AskNames,
): ListProps | null {
  const { t, locale, session, state } = props
  const { then } = state
  if (side === null || then == null || then.compared === null) return null
  return {
    ...{ t, locale, askNames, session: session.second, compared: then.compared },
    state: { ...state, written: then.written },
    ...{ table: side.table, targets: side.listed, nameOf: side.nameOf, second: side.names },
    ...{ standIn: {}, isFromBefore: false, isNumbered: false },
  }
}

type Columns = MappingView['columns']
export type FileColumn = Columns[number] & { readonly isSecond: boolean }
/** Each column of the file once, as it is said of the record it goes to. */
export function columnsOf({
  mapping,
  then,
}: Pick<ImportState, 'mapping' | 'then'>): readonly FileColumn[] {
  const second = then?.mapping ?? null
  return (mapping?.columns ?? []).map((column) => {
    const other = second?.columns[column.at]
    const isTheirs =
      column.path === null &&
      other !== undefined &&
      (other.path !== null || second?.open.includes(column.at) === true)
    return isTheirs ? { ...other, isSecond: true } : { ...column, isSecond: false }
  })
}

/** What is known before anything is compared: that none of them is written, or not all of one. */
export function ThenNotes({
  t,
  locale,
  setup,
  side,
  state: { then },
}: {
  readonly t: Translate
  readonly locale: Locale
  readonly setup: WorkSetup
  readonly side: SecondSide | null
  readonly state: Pick<ImportState, 'then'>
}): ReactElement | null {
  const offered = setup.entry.then
  if (offered !== undefined && setup.then === undefined)
    return (
      <p className="paste-warn">
        {t('import_then_closed', { label: labelText(offered.label, locale, '') })}
      </p>
    )
  const mapping = then?.mapping
  if (side === null || then == null || mapping == null || mapping.status === 'none') return null
  const { label } = side.names
  if (mapping.status === 'no_number') {
    const number = side.targets.flatMap(({ key, path }) =>
      key === undefined ? [] : [side.nameOf(path)],
    )
    return (
      <p className="paste-warn">
        {t('import_then_no_number', { label, number: number.join(', ') })}
      </p>
    )
  }
  const inFile = new Set(mapping.columns.map(({ path }) => path))
  const closed = then.closed.filter((path) => inFile.has(path)).map(side.nameOf)
  if (!then.canCreate) return <p className="paste-warn">{t('import_then_no_create', { label })}</p>
  return closed.length === 0 ? null : (
    <p className="paste-warn">
      {t('import_then_closed_columns', { label, names: closed.join(', ') })}
    </p>
  )
}

/** Under the heading of what they are called. */
export function Called({
  name,
  children,
}: {
  readonly name: string
  readonly children: ReactNode
}): ReactElement {
  const id = useId()
  return (
    <section className="import-then" aria-labelledby={id}>
      <h3 id={id} className="import-then-name">
        {name}
      </h3>
      {children}
    </section>
  )
}

/** Their groups, under those of the records of the table: what is ticked there is seen here at once. */
export function ThenCompared(
  props: ListProps & { readonly second: SecondNames; readonly onAnswered: () => void },
): ReactElement {
  const { t, locale, state, nameOf, second } = props
  const questions = state.then?.questions ?? null
  return (
    <Called name={second.label}>
      <CompareGroups {...props} />
      {questions === null ? null : (
        <SpellingsUsed {...{ t, locale, nameOf, spellings: questions.spellings }} />
      )}
      <WaitingList {...props} />
      <CompareLists {...props} />
    </Called>
  )
}

/** Those that are not written as it is not sure whose they are. */
export function WaitingList(
  props: ListProps & { readonly second: SecondNames },
): ReactElement | null {
  const { t, locale, session, state, compared, second } = props
  const { waiting = 0 } = compared
  const { waitingRows } = session
  if (waiting === 0 || waitingRows === undefined) return null
  const { host } = second
  const title = t('import_waiting', { host, n: countText(waiting, locale) })
  const help = state.phase === 'compared' ? 'import_waiting_help' : 'import_waiting_help_done'
  return (
    <Part title={title}>
      <p className="paste-help">{t(help, { host })}</p>
      <WindowTable<WaitingRow>
        {...{ label: title, count: waiting, version: compared, load: waitingRows }}
        rowKey={({ row }) => String(row)}
        head={[
          { id: 'row', name: t('import_row') },
          { id: 'number', name: t('import_number') },
          { id: 'host', name: host },
        ]}
        cells={({ row, key, hostKey }) => [
          row,
          <NumberCell key="number" parts={key} t={t} />,
          inOne(hostKey) || t('import_part_unread'),
        ]}
      />
    </Part>
  )
}
