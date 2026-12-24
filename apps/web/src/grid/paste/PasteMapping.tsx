import { useId, type ReactElement } from 'react'
import { partId } from '../../form/ids.ts'
import type { Locale } from '../../messages.ts'
import { visible } from '../write/read-cell.ts'
import { isBlankText } from './clipboard.ts'
import { canTake, otherMeasure, type HeadingRows, type PasteTarget } from './headings.ts'
import type { NameOf } from './how-read.ts'
import { keyParts } from './mapping.ts'
import type { PasteMessageKey, Say } from './messages-paste.ts'
import { notMappedText } from './problem-text.ts'
import type { Origin, Sheet } from './sheet.ts'

export interface PasteMappingProps {
  readonly say: Say
  readonly locale: Locale
  readonly sheet: Sheet
  readonly targets: readonly PasteTarget[]
  readonly nameOf: NameOf
  readonly onHeadingRows: (rows: HeadingRows) => void
  readonly onColumn: (at: number, path: string | null) => void
  readonly onPartMissing: (path: string, isMissing: boolean) => void
}

const HEADING_ROWS = [0, 1, 2] as const
const HEADING_LABELS: Readonly<Record<HeadingRows, PasteMessageKey>> = {
  0: 'heading_rows_0',
  1: 'heading_rows_1',
  2: 'heading_rows_2',
}
const LONGEST = 60
export const inShort = (text: string): string => {
  const seen = visible(text).replaceAll('\n', ' ')
  return seen.length > LONGEST ? `${seen.slice(0, LONGEST)}…` : seen
}

/** The name a column of the worksheet has here; without a heading its place. */
export function headingAt({ headings }: Pick<Sheet, 'headings'>, at: number, say: Say): string {
  const { name = '', above = '' } = headings?.[at] ?? {}
  if (name === '') return say('sheet_column', { n: at + 1 })
  return inShort(above === '' ? name : `${above}, ${name}`)
}

interface SheetColumn {
  readonly at: number
  /** The first value under the heading; empty: it has none. */
  readonly first: string
}

/** Those that have something in them: a row that is copied as a whole brings many that have not. */
export function sheetColumns({ block, headingRows, headings }: Sheet): readonly SheetColumn[] {
  const rows = block.rows.slice(headingRows)
  return Array.from({ length: block.width }, (_, at) => ({
    at,
    first: rows.find((cells) => !isBlankText(cells[at] ?? ''))?.[at] ?? '',
  })).filter(({ at, first }) => first !== '' || (headings?.[at]?.name ?? '') !== '')
}

const ORIGINS: Readonly<Record<Origin, PasteMessageKey>> = {
  name: 'origin_name',
  before: 'origin_before',
  person: 'origin_person',
}

function Note({
  say,
  locale,
  sheet,
  at,
  target,
}: Pick<PasteMappingProps, 'say' | 'locale' | 'sheet'> & {
  readonly at: number
  readonly target: PasteTarget | undefined
}): ReactElement {
  const origin = sheet.origins[at] ?? null
  const why = sheet.why[at] ?? null
  if (target === undefined) {
    const isOpen = origin === null && why !== null
    return <span>{isOpen ? notMappedText(why, locale) : say('origin_nowhere')}</span>
  }
  const { unit } = target.rule
  const heading = sheet.headings?.[at]?.name ?? ''
  const measure = otherMeasure(heading, unit)
  const said = origin === null ? '' : say(ORIGINS[origin])
  return (
    <>
      <span className={origin === 'name' ? 'paste-sure' : undefined}>
        {target.key === undefined ? said : `${said}, ${say('number_column')}`}
      </span>
      {measure === null ? null : (
        <span className="paste-warn">{say('other_measure', { measure, unit: unit ?? '' })}</span>
      )}
    </>
  )
}

/** Which of them stand for the number is said over the list: without them nothing can be found. */
function NumberParts(props: PasteMappingProps): ReactElement {
  const { say, sheet, targets, nameOf, onPartMissing } = props
  return (
    <div className="paste-number" role="group" aria-label={say('number_title')}>
      <strong>{say('number_title')}</strong>
      <ul>
        {keyParts(targets).map(({ path, key }) => {
          const at = sheet.mapping.indexOf(path)
          const name = nameOf(path)
          if (at !== -1) {
            const heading = headingAt(sheet, at, say)
            return (
              <li key={path} className="paste-sure">
                {say('number_found', { name, heading })}
              </li>
            )
          }
          if (key?.isOptional !== true) {
            return (
              <li key={path} className="paste-warn">
                {say('number_open', { name })}
              </li>
            )
          }
          return (
            <li key={path}>
              <label className="paste-check">
                <input
                  type="checkbox"
                  checked={sheet.notInSheet.includes(path)}
                  onChange={(event) => {
                    onPartMissing(path, event.target.checked)
                  }}
                />
                {say('number_not_in_sheet', { name })}
              </label>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function PasteMapping(props: PasteMappingProps): ReactElement {
  const { say, locale, sheet, targets, nameOf, onHeadingRows, onColumn } = props
  const id = useId()
  const open = targets.filter(canTake)
  const used = new Set(sheet.mapping)
  return (
    <section aria-labelledby={partId(id, 'title')} className="paste-part">
      <div className="paste-part-head">
        <h3 id={partId(id, 'title')}>{say('question', { n: 1, title: say('mapping_title') })}</h3>
        <label className="paste-heading-rows">
          {say('heading_rows')}
          <select
            value={sheet.headingRows}
            onChange={(event) => {
              const chosen = HEADING_ROWS.find((one) => String(one) === event.target.value)
              if (chosen !== undefined) onHeadingRows(chosen)
            }}
          >
            {HEADING_ROWS.map((one) => (
              <option key={one} value={one}>
                {say(HEADING_LABELS[one])}
              </option>
            ))}
          </select>
        </label>
      </div>
      <NumberParts {...props} />
      <table className="paste-mapping">
        <thead>
          <tr>
            <th scope="col">{say('sheet_heading')}</th>
            <th scope="col">{say('sheet_first')}</th>
            <th scope="col" colSpan={2}>
              {say('program_column')}
            </th>
          </tr>
        </thead>
        <tbody>
          {sheetColumns(sheet).map(({ at, first }) => {
            const path = sheet.mapping[at] ?? null
            const heading = headingAt(sheet, at, say)
            const noteId = partId(id, `note${String(at)}`)
            return (
              <tr key={at}>
                <th scope="row">{heading}</th>
                <td>{inShort(first)}</td>
                <td>
                  <select
                    aria-label={say('goes_to', { heading })}
                    aria-describedby={noteId}
                    value={path ?? ''}
                    data-open={path === null ? '' : undefined}
                    onChange={(event) => {
                      onColumn(at, event.target.value === '' ? null : event.target.value)
                    }}
                  >
                    <option value="">{say('goes_nowhere')}</option>
                    {open.map((one) => {
                      const isTaken = one.path !== path && used.has(one.path)
                      const name = nameOf(one.path)
                      return (
                        <option key={one.path} value={one.path} disabled={isTaken}>
                          {isTaken ? say('taken', { name }) : name}
                        </option>
                      )
                    })}
                  </select>
                </td>
                <td id={noteId} className="paste-note">
                  <Note
                    {...{ say, locale, sheet, at }}
                    target={targets.find((one) => one.path === path)}
                  />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}
