import { useId, useLayoutEffect, useRef, type ReactElement, type ReactNode } from 'react'
import type { TextGroup } from '../api/texts-schema.ts'
import type { TableView } from '../api/views-client.ts'
import type { Locale, Translate } from '../messages.ts'
import type { BindOffer } from '../modules/use-binding.tsx'
import '../styles/texts.css'
import { nameOfOwner, isOfSeveral, nameOfPath, sumOf, type Leftovers } from './leftovers.ts'

export interface LeftPanelProps {
  readonly t: Translate
  readonly locale: Locale
  readonly view: TableView
  /** Null: it is not known yet. */
  readonly left: Leftovers | null
  /** It could not be read. */
  readonly hasFailed: boolean
  readonly onRetry: () => void
  readonly binding: BindOffer
  /** The table shows the records of the group. */
  readonly onShow: (group: TextGroup) => void
  readonly onShowDoubtful: () => void
  readonly onClose: () => void
}

/** "Yüklemeden kalanlar": what is still to be put right, each with the way to its records (decision 0034 §9). */
export function LeftPanel(props: LeftPanelProps): ReactElement {
  const { t, locale, left, hasFailed, onRetry, onShowDoubtful, onClose } = props
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    titleRef.current?.focus()
    return () => {
      dialog?.close()
    }
  }, [])
  const sum = sumOf(left)
  const n = (count: number): string => count.toLocaleString(locale)
  const of = (kind: TextGroup['kind']): readonly TextGroup[] =>
    (left?.groups ?? []).filter((one) => one.kind === kind)
  const doubtful = sum?.doubtful ?? 0
  return (
    <dialog
      ref={dialogRef}
      className="dialog texts-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <header>
        <h2 id={titleId} ref={titleRef} tabIndex={-1}>
          {t('texts_title')}
        </h2>
      </header>
      <div className="texts-body">
        {props.binding.hasFailed ? <p role="alert">{t('texts_bind_failed')}</p> : null}
        {hasFailed ? (
          <div className="load-error">
            <div role="alert" className="alert">
              {t('texts_failed')}
            </div>
            <button
              type="button"
              className="button-secondary"
              onClick={() => {
                // The button goes away with the press.
                titleRef.current?.focus()
                onRetry()
              }}
            >
              {t('retry')}
            </button>
          </div>
        ) : sum === null ? (
          <p role="status">{t(left === null ? 'texts_reading' : 'texts_none')}</p>
        ) : null}
        <Groups
          {...props}
          title={t('texts_undefined', { n: n(sum?.undefined ?? 0) })}
          groups={of('undefined')}
        />
        <Groups
          {...props}
          title={t('texts_unfit', { n: n(sum?.unfit ?? 0) })}
          groups={of('unfit')}
        />
        {sum?.more === true ? <p>{t('texts_more', { n: n(left?.groups.length ?? 0) })}</p> : null}
        {doubtful === 0 ? null : (
          <Part title={t('texts_doubtful', { n: n(doubtful) })} help={t('texts_doubtful_help')}>
            <button
              type="button"
              className="button-secondary"
              aria-label={t('texts_show_doubtful')}
              onClick={onShowDoubtful}
            >
              {t('texts_show')}
            </button>
          </Part>
        )}
      </div>
      <footer className="dialog-actions">
        <button type="button" className="button-primary" onClick={onClose}>
          {t('import_to_table')}
        </button>
      </footer>
    </dialog>
  )
}

function Part({
  title,
  help,
  children,
}: {
  readonly title: string
  readonly help: string
  readonly children: ReactNode
}): ReactElement {
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <p className="texts-help">{help}</p>
      {children}
    </section>
  )
}

function Groups({
  t,
  locale,
  view,
  title,
  groups,
  binding,
  onShow,
}: LeftPanelProps & {
  readonly title: string
  readonly groups: readonly TextGroup[]
}): ReactElement | null {
  if (groups.length === 0) return null
  // Nobody's records, or the person may not ask whose they are: a column without a word says nothing.
  const hasFirm = groups.some(({ party }) => party !== null)
  return (
    <Part title={title} help={t('texts_red_help')}>
      <table className="texts-table">
        <thead>
          <tr>
            <th scope="col">{t('texts_column')}</th>
            <th scope="col">{t('texts_text')}</th>
            {hasFirm ? <th scope="col">{nameOfOwner(view, locale) ?? t('texts_party')}</th> : null}
            <th scope="col">{t('texts_count')}</th>
            <th scope="col">
              <span className="visually-hidden">{t('texts_show')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => {
            const { path, text, party, count } = group
            const name = nameOfPath(view, path, locale) ?? t('texts_other_column')
            const offered = binding.of(group)
            const isSeveral = offered !== null && isOfSeveral(view, group)
            const bind = isSeveral ? null : offered
            return (
              <tr key={JSON.stringify([path, text, party?.id])}>
                <td>{name}</td>
                <td>
                  <span className="texts-red">{text}</span>
                  {isSeveral ? <p className="texts-help">{t('texts_several')}</p> : null}
                </td>
                {hasFirm ? <td>{party?.name}</td> : null}
                <td data-label={t('texts_count')}>{count.toLocaleString(locale)}</td>
                <td className="texts-acts">
                  {bind === null ? null : (
                    <button
                      type="button"
                      className="button-secondary"
                      aria-label={[t('texts_bind_of', { name, text }), party?.name]
                        .filter((part) => part !== undefined)
                        .join(', ')}
                      onClick={bind}
                    >
                      {t('texts_bind')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="button-secondary"
                    aria-label={t('texts_show_of', { name, text })}
                    onClick={() => {
                      onShow(group)
                    }}
                  >
                    {t('texts_show')}
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Part>
  )
}
