import { useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import type { Translate } from '../../messages.ts'
import { labelText } from '../../ui/show.ts'
import type { CellContext } from '../cell-value.ts'
import { FullPanel } from '../FullPanel.tsx'
import { Popup } from '../filters/Popup.tsx'
import { useSmallScreen } from '../filters/use-small-screen.ts'
import type { GridColumn } from '../types.ts'
import { AS_DEFINED, frozenColumns, type Arrangement } from './arrangement.ts'
import { ColumnList } from './ColumnList.tsx'

export interface ColumnsPanelProps {
  readonly context: CellContext
  /** All of the table, in the order of the definition. */
  readonly columns: readonly GridColumn[]
  readonly arrangement: Arrangement
  readonly onArrange: (arrangement: Arrangement) => void
  /** Low rows can be had on this screen. */
  readonly canBeDense: boolean
  /** Says that it could not be saved; where the panel is over the whole table it is said in it. */
  readonly unsaved: ReactElement | null
}

/** That the last change could not be saved. */
export function UnsavedNote(props: {
  readonly t: Translate
  readonly onKeepAgain: () => void
}): ReactElement {
  const { t, onKeepAgain } = props
  const noteRef = useRef<HTMLDivElement>(null)
  // It goes once the change is kept, and with it the button somebody may have pressed: they go on
  // at "Sütunlar", or inside the panel where that is over the whole table.
  useLayoutEffect(() => {
    const note = noteRef.current
    return () => {
      if (note?.contains(document.activeElement) !== true) return
      const next =
        note.closest('dialog')?.querySelector<HTMLElement>('.button-primary') ??
        note.closest('.grid-panel')?.querySelector<HTMLElement>('.grid-columns button')
      next?.focus()
    }
  }, [])
  return (
    <div ref={noteRef} role="alert" className="columns-unsaved">
      <p>{t('columns_not_saved')}</p>
      <button type="button" className="button-quiet" onClick={onKeepAgain}>
        {t('retry')}
      </button>
    </div>
  )
}

/**
 * "Sütunlar": a person hides, shows and moves the columns of a table on their own screen (decision 0021,
 * section 2). What is changed holds at once; under the panel the table shows it.
 */
export function ColumnsPanel(props: ColumnsPanelProps): ReactElement {
  const { context, columns, arrangement, onArrange, canBeDense, unsaved } = props
  const { t, locale } = context
  const [isOpen, setIsOpen] = useState(false)
  /** Read out: what is on the screen says it to whoever sees it. */
  const [said, setSaid] = useState('')
  const isSmall = useSmallScreen()
  const fixed = useMemo(
    () => frozenColumns(columns).map(({ name, path }) => labelText(name, locale, path)),
    [columns, locale],
  )
  const onOpen = (open: boolean): void => {
    setSaid('')
    setIsOpen(open)
  }

  const list = (
    <>
      <p role="status" className="visually-hidden">
        {said}
      </p>
      {fixed.length === 0 ? null : (
        <p className="columns-fixed">
          {t('columns_fixed', { names: fixed.join(t('list_separator')) })}
        </p>
      )}
      <ColumnList {...{ context, columns, arrangement, onArrange }} onSay={setSaid} />
    </>
  )
  const foot = (
    <>
      {canBeDense ? (
        <label className="choice-option columns-dense">
          <input
            type="checkbox"
            checked={arrangement.dense}
            onChange={() => {
              onArrange({ ...arrangement, dense: !arrangement.dense })
            }}
          />
          <span>{t('columns_dense')}</span>
        </label>
      ) : null}
      <button
        type="button"
        className={isSmall ? 'button-secondary' : 'button-quiet'}
        onClick={() => {
          onArrange(AS_DEFINED)
          setSaid(t('columns_was_reset'))
        }}
      >
        {t('columns_reset')}
      </button>
    </>
  )
  if (!isSmall) {
    return (
      <Popup
        className="grid-columns"
        buttonClass="button-secondary"
        button={t('columns')}
        name={t('columns')}
        open={isOpen}
        onOpen={onOpen}
      >
        {list}
        <div className="columns-foot">{foot}</div>
      </Popup>
    )
  }
  const close = (): void => {
    onOpen(false)
  }
  return (
    <div className="grid-columns">
      <button
        type="button"
        className="button-secondary"
        aria-haspopup="dialog"
        onClick={() => {
          onOpen(true)
        }}
      >
        {t('columns')}
      </button>
      {isOpen ? (
        <FullPanel
          title={t('columns')}
          closeLabel={t('columns_done')}
          onClose={close}
          foot={
            <>
              {unsaved}
              <button type="button" className="button-primary" onClick={close}>
                {t('columns_done')}
              </button>
              {foot}
            </>
          }
        >
          {list}
        </FullPanel>
      ) : null}
    </div>
  )
}
