import type { ReactElement } from 'react'
import type { Asked } from '../grid/paste/questions.ts'
import { inWords } from '../grid/paste/how-read.ts'
import { sayIn } from '../grid/paste/messages-paste.ts'
import { otherMeasure } from '../grid/paste/headings.ts'
import { keyParts } from '../grid/paste/mapping.ts'
import type { Locale, Translate } from '../messages.ts'
import type { ImportSession, ImportState } from './session.ts'
import type { MappingView } from './sheet-work.ts'
import type { ImportTarget } from './targets.ts'
import { fileText } from './words.ts'

type Column = MappingView['columns'][number]
type NameOf = (path: string) => string
/** The person has to say where it goes. */
const isAsked = ({ isTwice, isElsewhere }: Column): boolean => isTwice || isElsewhere
/** Not said yet, and said to go nowhere, are two answers. */
const OPEN = ''
const NOWHERE = '-'

export interface ColumnsStepProps {
  readonly t: Translate
  readonly locale: Locale
  readonly session: ImportSession
  readonly state: ImportState
  readonly mapping: MappingView
  readonly targets: readonly ImportTarget[]
  readonly nameOf: NameOf
  /** Somebody wanted to go on: what is open is marked. */
  readonly isPressed: boolean
}

export const headingOf = ({ at, name, above }: Column, t: Translate): string =>
  [above, name].filter((one) => one !== '').join(', ') || t('import_column_n', { n: at + 1 })

/** Which sheet, which heading, which column goes where, and what cannot be read without asking (decision 0034 §6). */
export function ColumnsStep(props: ColumnsStepProps): ReactElement {
  const { t, session, state, mapping } = props
  const { columns } = mapping
  const twice = columns.filter(({ isTwice }) => isTwice)
  const elsewhere = columns.filter(({ isElsewhere }) => isElsewhere)
  const others = columns.filter(
    ({ isTwice, isElsewhere, name, above, samples }) =>
      !isTwice && !isElsewhere && (name !== '' || above !== '' || samples.length > 0),
  )
  const sheets = state.sheets.flatMap((sheet, at) => (sheet.hidden ? [] : [{ ...sheet, at }]))
  return (
    <>
      <div className="import-pickers">
        {sheets.length < 2 ? null : (
          <label>
            {t('import_sheet')}
            <select
              value={String(state.sheet)}
              onChange={(event) => {
                void session.chooseSheet(Number(event.target.value))
              }}
            >
              {sheets.map(({ name, at }) => (
                <option key={at} value={at}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <HeadingRows {...{ t, session, mapping }} />
      </div>
      <NumberParts {...props} />
      {twice.length === 0 ? null : (
        <section className="import-asked">
          <p>{t('import_twice')}</p>
          <ColumnTable {...props} label={t('import_twice')} columns={twice} />
        </section>
      )}
      {elsewhere.length === 0 ? null : (
        <section className="import-asked">
          <p>{t('import_elsewhere')}</p>
          <ColumnTable {...props} label={t('import_elsewhere')} columns={elsewhere} />
        </section>
      )}
      <ColumnTable {...props} label={t('import_mapping_title')} columns={others} />
      {state.questions === null ? null : <Questions {...props} asked={state.questions} />}
    </>
  )
}

function HeadingRows({
  t,
  session,
  mapping: { place, topRows },
}: Pick<ColumnsStepProps, 't' | 'session' | 'mapping'>): ReactElement {
  const places = topRows.flatMap((a, first) => {
    const b = topRows[first + 1]
    const two = b === undefined ? [] : [{ first, rows: 2 as const, a, b }]
    return [{ first, rows: 1 as const, a, b: a }, ...two]
  })
  const nameOf = (first: number, rows: number): string => `${String(first)} ${String(rows)}`
  return (
    <label>
      {t('import_heading_rows')}
      <select
        value={nameOf(place.rows === 0 ? 0 : place.first, place.rows)}
        onChange={(event) => {
          const chosen = event.target.value
          const one = places.find(({ first, rows }) => nameOf(first, rows) === chosen)
          void session.setHeading(one === undefined ? { first: 0, rows: 0 } : one)
        }}
      >
        <option value={nameOf(0, 0)}>{t('import_heading_none')}</option>
        {places.map(({ first, rows, a, b }) => (
          <option key={nameOf(first, rows)} value={nameOf(first, rows)}>
            {rows === 1 ? a : t('import_heading_two', { a, b })}
          </option>
        ))}
      </select>
    </label>
  )
}

/** Without them nothing can be found: which column stands for each part of the number. */
function NumberParts(props: ColumnsStepProps): ReactElement {
  const { t, locale, session, mapping, targets, nameOf, isPressed } = props
  const say = sayIn(locale)
  return (
    <div className="paste-number" role="group" aria-label={say('number_title')}>
      <strong>{say('number_title')}</strong>
      <ul>
        {keyParts(targets).map(({ path, key }) => {
          const name = nameOf(path)
          const column = mapping.columns.find((one) => one.path === path)
          if (column !== undefined)
            return (
              <li key={path} className="paste-sure">
                {say('number_found', { name, heading: headingOf(column, t) })}
              </li>
            )
          if (key?.isOptional !== true)
            return (
              <li key={path} className={isPressed ? 'import-open' : 'paste-warn'}>
                {say('number_open', { name })}
              </li>
            )
          return (
            <li key={path}>
              <label className="paste-check">
                <input
                  type="checkbox"
                  checked={mapping.notInSheet.includes(path)}
                  onChange={(event) => {
                    void session.setPartMissing(path, event.target.checked)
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

function ColumnTable({
  t,
  locale,
  session,
  mapping,
  targets,
  nameOf,
  isPressed,
  label,
  columns,
}: ColumnsStepProps & {
  readonly label: string
  readonly columns: readonly Column[]
}): ReactElement {
  const used = new Set(mapping.columns.map(({ path }) => path))
  return (
    <table className="paste-mapping import-mapping" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">{t('import_file_column')}</th>
          <th scope="col">{t(columns.some(isAsked) ? 'import_samples' : 'import_sample')}</th>
          <th scope="col">{t('import_program_column')}</th>
        </tr>
      </thead>
      <tbody>
        {columns.map((column) => {
          const { at, path, isSaid, samples } = column
          const heading = headingOf(column, t)
          const isOpen = isPressed && isAsked(column) && !isSaid
          const unit = targets.find((one) => one.path === path)?.rule.unit
          const measure = otherMeasure(column.name, unit)
          return (
            <tr key={at}>
              <th scope="row">{heading}</th>
              <td>
                {samples
                  .slice(0, isAsked(column) ? 3 : 1)
                  .map((one) => fileText(one, locale))
                  .join(' · ')}
              </td>
              <td>
                <select
                  aria-label={t('import_goes_to', { name: heading })}
                  aria-invalid={isOpen}
                  value={path ?? (isSaid ? NOWHERE : OPEN)}
                  onChange={(event) => {
                    const chosen = event.target.value
                    void session.setColumn(at, chosen === NOWHERE ? null : chosen)
                  }}
                >
                  <option value={OPEN} disabled>
                    {t('import_pick')}
                  </option>
                  <option value={NOWHERE}>{t('import_nowhere')}</option>
                  {targets.map(({ path: to }) => {
                    const isTaken = to !== path && used.has(to)
                    const name = nameOf(to)
                    return (
                      <option key={to} value={to} disabled={isTaken}>
                        {isTaken ? t('import_taken', { name }) : name}
                      </option>
                    )
                  })}
                </select>
                {measure === null ? null : (
                  <span className="paste-warn">
                    {sayIn(locale)('other_measure', { measure, unit: unit ?? '' })}
                  </span>
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function Questions({
  t,
  locale,
  session,
  nameOf,
  isPressed,
  asked: { questions },
}: ColumnsStepProps & { readonly asked: Pick<Asked, 'questions'> }): ReactElement | null {
  if (questions.length === 0) return null
  return (
    <section className="import-questions">
      <p>{t('import_asks', { n: questions.length })}</p>
      {questions.map(({ doubt, marked }, at) => {
        const { title, choices } = inWords(doubt, nameOf, locale)
        const name = `import-question-${String(at)}`
        const isOpen = isPressed && marked === null
        return (
          <fieldset
            key={`${doubt.kind} ${doubt.columns.join(' ')}`}
            className={isOpen ? 'paste-question paste-open' : 'paste-question'}
          >
            <legend>{title}</legend>
            <div className="paste-choices">
              {choices.map(({ id, label, help }) => (
                <label key={id} className="paste-choice">
                  <input
                    type="radio"
                    name={name}
                    checked={marked === id}
                    aria-label={label}
                    aria-describedby={`${name}-${id}`}
                    onChange={() => {
                      void session.answer(at, id)
                    }}
                  />
                  <strong>{label}</strong>
                  <span id={`${name}-${id}`}>{help}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )
      })}
    </section>
  )
}
