import type { ReactElement } from 'react'
import type { Asked } from '../grid/paste/questions.ts'
import { inWords } from '../grid/paste/how-read.ts'
import { sayIn } from '../grid/paste/messages-paste.ts'
import { canTake, otherMeasure } from '../grid/paste/headings.ts'
import { keyParts } from '../grid/paste/mapping.ts'
import type { Locale, Translate } from '../messages.ts'
import type { ImportSession, ImportState } from './session.ts'
import type { AnsweredBefore } from './mapping-memory.ts'
import type { MappingView } from './sheet-work.ts'
import { placeText } from './mapping-document.ts'
import type { ImportTarget } from './targets.ts'
import { SpellingQuestions } from './SpellingQuestions.tsx'
import { newSpellings } from './spelling-work.ts'
import { fileText } from './words.ts'
import { OwnerQuestion } from './OwnerPart.tsx'
import type { AskCompanies } from './OpenStep.tsx'

type Column = MappingView['columns'][number]
type NameOf = (path: string) => string
/** The person has to say where it goes. */
const isAsked = ({ isTwice, isElsewhere, isAgain }: Column): boolean =>
  isTwice || isElsewhere || isAgain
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
  /** The companies a record of the table can be of. */
  readonly askOwners: () => ReturnType<AskCompanies>
  /** Somebody wanted to go on: what is open is marked. */
  readonly isPressed: boolean
  /** Of a file that is known: only what is new or has changed. */
  readonly isBrief: boolean
}

export const headingOf = ({ at, name, above }: Column, t: Translate): string =>
  [above, name].filter((one) => one !== '').join(', ') || t('import_column_n', { n: at + 1 })

/** Which sheet, which heading, which column goes where, and what cannot be read without asking (decision 0034 §6). */
export function ColumnsStep(props: ColumnsStepProps): ReactElement {
  const { t, session, state, mapping, isBrief } = props
  const { columns } = mapping
  const twice = columns.filter(({ isTwice }) => isTwice)
  const elsewhere = columns.filter(({ isElsewhere }) => isElsewhere)
  const others = columns.filter(
    ({ isTwice, isElsewhere, name, above, samples }) =>
      !isTwice && !isElsewhere && (name !== '' || above !== '' || samples.length > 0),
  )
  const news = isBrief ? newsIn(mapping) : []
  const newCount = news.length + openIn(state.questions).length + spellingsIn(state)
  const sheets = state.sheets.flatMap((sheet, at) => (sheet.hidden ? [] : [{ ...sheet, at }]))
  return (
    <>
      {isBrief ? null : (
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
      )}
      {isBrief ? null : <p className="paste-help">{t('import_mapping_help')}</p>}
      <NumberParts {...props} />
      {mapping.owner === null ? null : <OwnerQuestion {...{ ...props, owner: mapping.owner }} />}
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
      {isBrief && newCount > 0 ? <p>{t('import_known_news', { n: newCount })}</p> : null}
      {isBrief && news.length === 0 ? null : (
        <ColumnTable
          {...props}
          label={t('import_mapping_title')}
          columns={isBrief ? news : others}
        />
      )}
      {state.questions === null ? null : (
        <>
          <Questions {...props} asked={state.questions} />
          <SpellingQuestions {...props} spellings={state.questions.spellings} />
        </>
      )}
    </>
  )
}

const newsIn = ({ columns }: MappingView): readonly Column[] =>
  columns.filter(({ isNew, isAgain }) => isNew || isAgain)
/** Not answered in an earlier upload, or answered otherwise since: by their place among the questions. */
function openIn(
  asked: Pick<NonNullable<ImportState['questions']>, 'questions' | 'before'> | null,
): readonly number[] {
  const { questions = [], before = [] } = asked ?? {}
  return questions.flatMap(({ doubt, isSkipped }, at) =>
    before[at]?.isKnown === true && (isSkipped || doubt.chosen !== null) ? [] : [at],
  )
}
/** Texts that were not answered before, and columns with too many of them. */
const spellingsIn = ({ questions }: Pick<ImportState, 'questions'>): number =>
  questions === null
    ? 0
    : newSpellings(questions.spellings).length + questions.spellings.misfits.length
/** Whether the file has anything that the mapping of an earlier upload does not say. */
export const hasNews = ({ mapping, questions }: ImportState): boolean =>
  mapping !== null &&
  (newsIn(mapping).length > 0 ||
    mapping.owner !== null ||
    mapping.columns.some(({ isTwice, isElsewhere }) => isTwice || isElsewhere) ||
    openIn(questions).length + spellingsIn({ questions }) > 0)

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
          const lent = mapping.standIns.find(({ holder }) => holder === path)
          if (lent !== undefined)
            return (
              <li key={path} className="paste-sure">
                {t('import_stand_in', { name, other: nameOf(lent.by) })}
              </li>
            )
          // It has a question of its own.
          if (mapping.owner?.path === path) return null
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
  const names = targets.map((target) => ({
    ...{ path: target.path, name: nameOf(target.path), isClosed: !canTake(target) },
  }))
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
                  {names.map(({ path: to, name, isClosed }) => {
                    const isTaken = to !== path && used.has(to)
                    const said = isClosed ? 'import_closed' : isTaken ? 'import_taken' : null
                    return (
                      <option key={to} value={to} disabled={said !== null}>
                        {said === null ? name : t(said, { name })}
                      </option>
                    )
                  })}
                </select>
                <LastTime {...{ t, answer: lastPlace(column, { t, locale, targets, nameOf }) }} />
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

function LastTime({
  t,
  answer,
}: {
  readonly t: Translate
  readonly answer: string | null
}): ReactElement | null {
  return answer === null ? null : (
    <span className="paste-help">{t('import_last_time', { answer })}</span>
  )
}

/** Null: nothing is known, or it is a column that is not there any more. */
function lastPlace(
  { last }: Column,
  { t, locale, targets, nameOf }: Pick<ColumnsStepProps, 't' | 'locale' | 'targets' | 'nameOf'>,
): string | null {
  if (last === null) return null
  if (last.path === null) return t('import_nowhere')
  // A place that is called otherwise now: as it was called then.
  if (last.place !== null) return placeText(last.place, locale)
  return targets.some(({ path }) => path === last.path) ? nameOf(last.path) : null
}

function Questions({
  t,
  locale,
  session,
  nameOf,
  isPressed,
  isBrief,
  asked,
}: ColumnsStepProps & {
  readonly asked: Pick<Asked, 'questions' | 'isReady'> & {
    readonly before: readonly AnsweredBefore[]
  }
}): ReactElement | null {
  const open = openIn(asked)
  const shown = isBrief ? open : asked.questions.map((_, at) => at)
  if (shown.length === 0) return null
  return (
    <section className="import-questions">
      <p>{t('import_asks', { n: shown.length })}</p>
      {shown.map((at) => {
        const question = asked.questions[at]
        if (question === undefined) return null
        const { doubt, marked } = question
        const { title, choices } = inWords(doubt, nameOf, locale)
        const last = choices.find(({ id }) => id === asked.before[at]?.last)?.label ?? null
        const name = `import-question-${String(at)}`
        const isOpen = isPressed && marked === null
        return (
          <fieldset
            key={`${doubt.kind} ${doubt.columns.join(' ')}`}
            className={isOpen ? 'paste-question paste-open' : 'paste-question'}
          >
            <legend>{title}</legend>
            {open.includes(at) ? <LastTime {...{ t, answer: last }} /> : null}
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
