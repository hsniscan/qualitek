import { useEffect, useId, useState, type ReactElement } from 'react'
import { IMPORT_ROW_CODES } from '../api/imports-schema.ts'
import { dayText } from '../grid/cell-value.ts'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { TickAll } from './ComparedStep.tsx'
import { CompaniesPart, SplitsPart } from './FirstParts.tsx'
import type { BeforeView, OpenPart, OpenRowView, OpenTypeView } from './open-work.ts'
import { Folded, Part } from './parts.tsx'
import type { ImportSession } from './session.ts'
import { WindowTable } from './WindowTable.tsx'
import { countText } from './words.ts'

/** The companies a record of the type may be opened for; id -> name. */
export type AskCompanies = (type: string, field: string) => Promise<ReadonlyMap<string, string>>

interface OpenProps {
  readonly t: Translate
  readonly locale: Locale
  readonly session: ImportSession
  readonly opens: BeforeView
  readonly nameOf: (path: string) => string
  readonly askCompanies: AskCompanies
  /** What the column of the companies is called. */
  readonly companyName: string
  /** What a record of the link is called; its path has no place. */
  readonly linkName: (path: string) => string
  /** Somebody wanted to go on: what is not answered is marked. */
  readonly isPressed: boolean
}
type TypeProps = OpenProps & { readonly one: OpenTypeView }

/** "Programda olmayanlar": what the file names and is not there yet, to be opened together (decision 0034 §4). */
export function OpenStep(props: OpenProps): ReactElement {
  const { t, locale, opens, nameOf } = props
  const listed = opens.types.filter(({ isListed }) => isListed)
  const others = opens.types.filter(({ isListed }) => !isListed)
  const labelOf = ({ label, type }: OpenTypeView): string => labelText(label, locale, type)
  const names = new Intl.ListFormat(locale, { type: 'conjunction' }).format(others.map(labelOf))
  const n = (count: number): string => countText(count, locale)
  return (
    <>
      <CompaniesPart {...props} />
      <SplitsPart {...props} />
      {listed.map((one) => (
        <Part key={one.path} title={t('import_opens_n', { name: labelOf(one), n: n(one.count) })}>
          <Notes {...{ ...props, one }} />
          <OpenRows {...{ ...props, one }} part="all" label={labelOf(one)} />
        </Part>
      ))}
      {others.length === 0 ? null : (
        <Part title={names}>
          {others.map((one) => (
            <Together key={one.path} {...{ ...props, one }} />
          ))}
        </Part>
      )}
      {opens.others.map(({ path, count, rows, examples }) => (
        <Part key={path} title={t('import_opens_n', { name: nameOf(path), n: n(count) })}>
          <div className="import-opens-line">
            <span className="import-opens-names">{exampleText(examples, count, t, locale)}</span>
            <span>{t('import_opens_rows', { n: n(rows) })}</span>
          </div>
          <p className="paste-help">{t('import_opens_elsewhere', { list: nameOf(path) })}</p>
        </Part>
      ))}
    </>
  )
}

function exampleText(
  examples: readonly string[],
  count: number,
  t: Translate,
  locale: Locale,
): string {
  const names = examples.join(', ')
  const more = count - examples.length
  return more === 0 ? names : t('import_opens_more', { names, n: countText(more, locale) })
}

/** Those that are parts of numbers: one line for all of a type. */
function Together(props: TypeProps): ReactElement {
  const { t, locale, session, one } = props
  const { path, count, examples, tickable, ticked, canOpen, alike } = one
  const name = labelText(one.label, locale, one.type)
  const n = (number: number): string => countText(number, locale)
  return (
    <div className="import-opens-type">
      <div className="import-opens-line">
        <strong>{t('import_opens_count', { n: n(count), name })}</strong>
        <span className="import-opens-names">{exampleText(examples, count, t, locale)}</span>
        <TickAll
          label={t('import_opens_all')}
          name={t('import_opens_all_of', { name })}
          count={tickable}
          {...{ ticked }}
          isClosed={!canOpen || tickable === 0}
          onTick={(isTicked) => {
            void session.tickOpens(path, isTicked)
          }}
          isShown
        />
      </div>
      <Notes {...props} />
      {alike === 0 ? null : (
        <>
          <p>
            <strong>{t('import_opens_alike', { name, n: n(alike) })}</strong>
          </p>
          <OpenRows
            {...props}
            part="alike"
            label={t('import_opens_alike', { name, n: n(alike) })}
          />
        </>
      )}
      <Folded title={t('import_opens_whole', { n: n(count) })}>
        <OpenRows {...props} part="all" label={name} />
      </Folded>
    </div>
  )
}

/** What has to be known of a type before it is opened, and what is asked for all of it. */
function Notes(props: TypeProps): ReactElement {
  const { t, locale, one } = props
  const { canOpen, roles, isInNumber, lostRows, alike, differs, failed, asks } = one
  const name = labelText(one.label, locale, one.type)
  const n = (count: number): string => countText(count, locale)
  const names = (roles ?? [])
    .map((role) => labelText(role, locale, ''))
    .filter((role) => role !== '')
  return (
    <>
      {canOpen ? null : (
        <p className="import-open">
          {names.length === 0
            ? t('import_opens_no_right')
            : t('import_opens_closed', { roles: names.join(', ') })}
        </p>
      )}
      {lostRows === 0 ? null : (
        <p className="paste-help">
          {t(isInNumber ? 'import_opens_in_number' : 'import_opens_beside', {
            ...{ name, n: n(lostRows) },
          })}
        </p>
      )}
      {alike === 0 ? null : <p className="paste-help">{t('import_opens_alike_help')}</p>}
      {differs.map(({ name: field, count }) => {
        const said = labelText(field, locale, '')
        return (
          <p key={said} className="paste-help">
            {t('import_opens_differs', { n: n(count), name: said })}
          </p>
        )
      })}
      {failed.map(({ code, count }) => (
        <p key={code} className="paste-help">
          {t('import_opens_failed', { n: n(count), why: codeText(code, t) })}
        </p>
      ))}
      {asks.map((asked) => (
        <Asked key={asked.field} {...{ ...props, asked }} />
      ))}
    </>
  )
}

/** The type may be opened, and this one not: a right to a field of it is missing. */
const NO_RIGHT: ReadonlySet<string> = new Set(['field_read_only', 'forbidden', 'no_create'])

function codeText(code: string, t: Translate): string {
  if (NO_RIGHT.has(code)) return t('import_opens_no_right')
  const known = IMPORT_ROW_CODES.find((one) => one === code)
  return t(known === undefined ? 'import_row_validation_failed' : `import_row_${known}`)
}

/** One value for all that are opened of a type. */
function Asked({
  asked,
  ...props
}: TypeProps & { readonly asked: OpenTypeView['asks'][number] }): ReactElement {
  const { t, locale, session, one, askCompanies, isPressed } = props
  const { field, isCompany, count, given } = asked
  const id = useId()
  const [text, setText] = useState(given ?? '')
  const [companies, setCompanies] = useState<ReadonlyMap<string, string>>(new Map())
  useEffect(() => {
    if (!isCompany) return undefined
    let isWanted = true
    void askCompanies(one.type, field).then((found) => {
      if (isWanted) setCompanies(found)
    })
    return () => {
      isWanted = false
    }
  }, [askCompanies, isCompany, one.type, field])
  const change = (value: string): void => {
    setText(value)
    void session.fillOpens(one.type, field, value)
  }
  const isBad = isPressed && text.trim() === ''
  const box = { id, value: text, 'aria-invalid': isBad } as const
  return (
    <div className={isBad ? 'import-asked is-open' : 'import-asked'}>
      <label htmlFor={id}>
        <strong>
          {t('import_opens_required', {
            ...{ n: countText(count, locale), type: labelText(one.label, locale, one.type) },
            name: labelText(asked.name, locale, field),
          })}
        </strong>
      </label>
      <div className="import-answer">
        {isCompany ? (
          <select
            {...box}
            onChange={(event) => {
              change(event.target.value)
            }}
          >
            <option value="" disabled>
              {t('import_pick')}
            </option>
            {[...companies].map(([company, name]) => (
              <option key={company} value={company}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...box}
            type="text"
            autoComplete="off"
            onChange={(event) => {
              change(event.target.value)
            }}
          />
        )}
      </div>
    </div>
  )
}

function OpenRows(
  props: TypeProps & { readonly part: OpenPart; readonly label: string },
): ReactElement {
  const { t, locale, session, opens, one, part, label, isPressed } = props
  const { path, count, alike, tickable, ticked, canOpen } = one
  const n = (number: number): string => countText(number, locale)
  const factsOf = ({ rows, days }: OpenRowView): string => {
    if (days === null) return t('import_opens_rows', { n: n(rows) })
    const [first, last] = days.map((day) => dayText(day, locale)) as [string, string]
    return first === last
      ? t('import_opens_day', { n: n(rows), day: first })
      : t('import_opens_days', { n: n(rows), first, last })
  }
  return (
    <WindowTable<OpenRowView>
      {...{ label }}
      count={part === 'all' ? count : alike}
      version={opens}
      load={(from, most) => session.openRows(path, part, from, most)}
      rowKey={({ id }) => id}
      head={[
        {
          id: 'tick',
          name:
            part === 'alike' ? (
              <span className="visually-hidden">{t('import_opens_open')}</span>
            ) : (
              <TickAll
                label={t('import_opens_all')}
                {...{ count: tickable, ticked }}
                isClosed={!canOpen || tickable === 0}
                onTick={(isTicked) => {
                  void session.tickOpens(path, isTicked)
                }}
              />
            ),
        },
        { id: 'number', name: t('import_number') },
        { id: 'facts', name: t('import_opens_in_file') },
        { id: 'company', name: labelText(one.ownerName ?? {}, locale, '') },
        { id: 'note', name: t('import_note') },
      ]}
      cells={(row) => [
        <input
          key="tick"
          type="checkbox"
          checked={row.isTicked}
          disabled={!canOpen || row.code !== null}
          aria-label={t('import_opens_one', { number: row.text })}
          onChange={(event) => {
            void session.sayOpen(row.id, event.target.checked ? 'open' : 'leave')
          }}
        />,
        <span key="number">
          <strong>{row.text}</strong> <span className="import-under">{row.under}</span>
        </span>,
        factsOf(row),
        row.asksCompany && canOpen ? (
          <select
            key="company"
            value={row.company ?? ''}
            aria-label={t('import_opens_whose', { number: row.text })}
            aria-invalid={isPressed && row.isOpen}
            onChange={(event) => {
              void session.chooseOpenCompany(row.id, event.target.value)
            }}
          >
            <option value="" disabled>
              {t('import_pick')}
            </option>
            {row.companies.map(({ id, text }) => (
              <option key={id} value={id}>
                {text}
              </option>
            ))}
          </select>
        ) : (
          row.companies.map(({ text }) => text).join(', ')
        ),
        <Note key="note" {...{ t, session, row, canOpen }} />,
      ]}
    />
  )
}

interface NoteProps {
  readonly t: Translate
  readonly session: ImportSession
  readonly row: OpenRowView
}
function Note({ canOpen, ...props }: NoteProps & { readonly canOpen: boolean }): ReactElement {
  const { t, row } = props
  if (!canOpen) return <></>
  if (row.code !== null) return <>{codeText(row.code, t)}</>
  return (
    <>
      {row.isSeveral ? <span className="import-open">{t('import_opens_several')}</span> : null}
      {row.isAlike ? <SameOrNot {...props} /> : null}
    </>
  )
}

/** One that is written almost like another: is it that one? Unanswered it is not opened. */
function SameOrNot({ t, session, row }: NoteProps): ReactElement {
  const { id, text, said, similar, like } = row
  const value = said === null ? '' : typeof said === 'string' ? said : said.same
  return (
    <select
      value={value}
      aria-label={t('import_opens_same_or_not', { number: text })}
      onChange={({ target }) => {
        const chosen = target.value
        const isSame = chosen !== 'open' && chosen !== 'leave'
        void session.sayOpen(id, isSame ? { same: chosen } : chosen)
      }}
    >
      <option value="" disabled>
        {t('import_opens_ask')}
      </option>
      {similar.map(({ id: other, key }) => (
        <option key={other} value={other}>
          {t('import_opens_same', { number: key })}
        </option>
      ))}
      {like.map((other) => (
        <option key={other.id} value={other.id}>
          {t('import_opens_same_file', { number: other.text })}
        </option>
      ))}
      <option value="open">{t('import_opens_apart')}</option>
      <option value="leave">{t('import_opens_leave')}</option>
    </select>
  )
}
