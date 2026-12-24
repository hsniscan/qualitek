import { useMemo, useState, type ReactElement } from 'react'
import type { TableView } from '../../api/views-client.ts'
import type { Locale } from '../../messages.ts'
import type { CellContext } from '../cell-value.ts'
import { howRead, type NameOf } from './how-read.ts'
import type { PastedRow, PasteTarget } from './headings.ts'
import { LIST_SIGN, type Say } from './messages-paste.ts'
import { headingAt, inShort, sheetColumns } from './PasteMapping.tsx'
import { PreviewRows, type PreviewColumn } from './PreviewRows.tsx'
import { cellProblemText, rowText } from './problem-text.ts'
import type { Asked } from './questions.ts'
import type { ReadRow } from './read-block.ts'
import type { Sheet } from './sheet.ts'
import { stateOf, type ProblemGroup, type Summary } from './summary.ts'

export interface Reading {
  readonly asked: Asked
  readonly rows: readonly ReadRow[]
  readonly pasted: readonly PastedRow[]
  readonly summary: Summary
}

export interface PastePreviewProps {
  readonly say: Say
  readonly context: CellContext
  readonly view: Pick<TableView, 'columns'>
  readonly targets: readonly PasteTarget[]
  readonly sheet: Sheet
  readonly reading: Reading
  readonly nameOf: NameOf
  readonly onBack: () => void
}

interface CountsProps {
  readonly say: Say
  readonly locale: Locale
  readonly summary: Summary
}

function Counts({ say, locale, summary }: CountsProps): ReactElement {
  const { rows, states, withWrong, filled, empty, wrong } = summary
  const numbers = new Intl.NumberFormat(locale)
  const counts = [
    { count: rows - states.left, words: say('count_rows'), tone: '' },
    { count: withWrong, words: say('count_partly'), tone: withWrong > 0 ? 'is-wrong' : '' },
    ...(states.not_new === 0
      ? []
      : [{ count: states.not_new, words: say('count_not_new'), tone: 'is-wrong' }]),
    { count: states.left, words: say('count_left'), tone: states.left > 0 ? 'is-wrong' : '' },
    { count: filled, words: say('count_filled'), tone: '' },
    { count: wrong, words: say('count_wrong'), tone: wrong > 0 ? 'is-wrong' : '' },
    { count: empty, words: say('count_empty'), tone: '' },
  ]
  return (
    <ul className="paste-counts">
      {counts.map(({ count, words, tone }) => (
        <li key={words} className={tone}>
          <strong>{numbers.format(count)}</strong> <span>{words}</span>
        </li>
      ))}
    </ul>
  )
}

interface ProblemsProps extends Pick<PastePreviewProps, 'say' | 'context' | 'nameOf'> {
  readonly problems: readonly ProblemGroup[]
  readonly targets: readonly PasteTarget[]
  readonly onRow: (row: number) => void
}

function Problems(props: ProblemsProps): ReactElement {
  const { say, context, nameOf, problems, targets, onRow } = props
  const ruleOf = new Map(targets.map(({ path, rule }) => [path, rule]))
  const { locale } = context
  return (
    <section className="paste-problems" aria-label={say('problems_title')}>
      <h3>{say('problems_title')}</h3>
      <ul>
        {problems.map((group) => {
          const isRow = group.kind === 'row'
          const rule = isRow ? undefined : ruleOf.get(group.path)
          return (
            <li key={isRow ? group.code : `${group.path} ${group.code}`}>
              <strong>{isRow ? say('row_number') : nameOf(group.path)}</strong>
              <span>{say(isRow ? 'in_rows' : 'in_cells', { count: group.count })}</span>
              <span>
                {isRow
                  ? rowText(group.code, locale)
                  : cellProblemText(group.code, rule ?? { type: 'text', required: false }, locale)}
                {isRow ? null : (
                  <span className="paste-texts">
                    {group.texts.map(({ text }) => inShort(text)).join(LIST_SIGN)}
                    {group.others === 0 ? null : ` ${say('other_texts', { count: group.others })}`}
                  </span>
                )}
              </span>
              <button
                type="button"
                className="button-secondary"
                onClick={() => {
                  onRow(group.firstRow)
                }}
              >
                {say('show_row', { row: group.firstRow })}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** What nobody was asked and yet has to be known before it is trusted. */
function Remarks(props: PastePreviewProps): ReactElement {
  const { say, view, sheet, nameOf } = props
  const { summary } = props.reading
  const { continued, notLookedUp, ahead, notNew } = summary
  // Only of what was done: what is planned lies ahead (decision 0024, section 6).
  const late = view.columns.filter(
    ({ path, write }) => write?.happened === true && (ahead[path] ?? 0) > 0,
  )
  // Also those the person left out when they were asked about them.
  const written = new Set(props.reading.asked.doubts.columns.map(({ at }) => at))
  const left = sheetColumns(sheet).filter(({ at }) => !written.has(at))
  return (
    <div role="note" className="paste-remarks">
      <p>
        <strong>{say('preview_only')}</strong>
      </p>
      <p>
        {say('preview_not_compared')}{' '}
        {notLookedUp.length === 0
          ? null
          : say('preview_not_looked_up', { names: notLookedUp.map(nameOf).join(LIST_SIGN) })}
      </p>
      {notNew === null ? null : (
        <p className="paste-warn">
          {say('not_new', {
            count: notNew.count,
            names: notNew.paths.map(nameOf).join(LIST_SIGN),
          })}
        </p>
      )}
      {continued === null ? null : (
        <p>
          {say('continued', {
            count: continued.count,
            pairs: continued.shown.map((one) => say('continued_pair', { ...one })).join(LIST_SIGN),
          })}
        </p>
      )}
      {late.map(({ path }) => (
        <p key={path} className="paste-warn">
          {say('ahead', { name: nameOf(path), count: ahead[path] ?? 0 })}
        </p>
      ))}
      {left.length === 0 ? null : (
        <p>
          {say('left_columns', {
            names: left.map(({ at }) => headingAt(sheet, at, say)).join(LIST_SIGN),
          })}
        </p>
      )}
    </div>
  )
}

/** How the block was read. Nothing here can be written yet, and nothing says that it can. */
export function PastePreview(props: PastePreviewProps): ReactElement {
  const { say, context, view, targets, sheet, reading, nameOf, onBack } = props
  const { asked: said, rows, pasted, summary } = reading
  const [isOnlyWrong, setIsOnlyWrong] = useState(false)
  const [asked, setAsked] = useState<{ row: number; turn: number } | null>(null)
  const byRow = useMemo(() => new Map(pasted.map((one) => [one.row, one])), [pasted])
  const columns = useMemo(
    () =>
      said.doubts.columns.flatMap((one): readonly PreviewColumn[] => {
        const column = view.columns.find(({ path }) => path === one.path)
        return column === undefined
          ? []
          : [{ pasted: one, column, heading: headingAt(sheet, one.at, say) }]
      }),
    [said, view.columns, sheet, say],
  )
  const states = useMemo(
    () => new Map(rows.map((row) => [row.row, stateOf(row, said.doubts.columns)])),
    [rows, said],
  )
  const wrong = useMemo(() => rows.filter(({ row }) => states.get(row) !== 'read'), [rows, states])
  const how = howRead(said, sheet.notInSheet, nameOf, context.locale, summary.emptyParts)
  return (
    <div className="paste-body paste-preview">
      <Counts {...{ say, summary }} locale={context.locale} />
      <Remarks {...props} />
      <div className="paste-how">
        <strong>{say('how_read')}</strong>
        <ul>
          {how.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
        <button type="button" className="paste-link" onClick={onBack}>
          {say('change')}
        </button>
      </div>
      <div className="paste-shown" role="group">
        {[false, true].map((one) => (
          <button
            key={String(one)}
            type="button"
            className="button-secondary"
            aria-pressed={isOnlyWrong === one}
            onClick={() => {
              setIsOnlyWrong(one)
              setAsked(null)
            }}
          >
            {say(one ? 'show_problems' : 'show_all', { count: one ? wrong.length : rows.length })}
          </button>
        ))}
      </div>
      <PreviewRows
        {...{ say, context, columns, states, nameOf, asked }}
        rows={isOnlyWrong ? wrong : rows}
        pasted={byRow}
      />
      {summary.problems.length === 0 ? null : (
        <Problems
          {...{ say, context, nameOf, targets }}
          problems={summary.problems}
          onRow={(row) => {
            setIsOnlyWrong(false)
            setAsked((last) => ({ row, turn: (last?.turn ?? 0) + 1 }))
          }}
        />
      )}
    </div>
  )
}
