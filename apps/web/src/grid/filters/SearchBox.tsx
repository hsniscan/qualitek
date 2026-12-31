import { useId, useRef, type ReactElement } from 'react'
import { LIMITS } from '@qualitek/engine/records'
import type { Translate } from '../../messages.ts'
import { CloseIcon } from '../../ui/icons.tsx'
import { searchLeast } from './fitting.ts'
import { useTyped } from './use-typed.ts'

/** Looks for a part of the number alone, and its name says so (decision 0021, section 3). */
export function SearchBox({
  t,
  value,
  onSearch,
  clearings,
}: {
  readonly t: Translate
  readonly value: string
  readonly onSearch: (text: string) => void
  readonly clearings: number
}): ReactElement {
  const { text, onType, finish } = useTyped(value, onSearch, clearings)
  const inputRef = useRef<HTMLInputElement>(null)
  const hintId = useId()
  return (
    <div
      role="search"
      className="filter-search input-row has-trailing"
      style={{ minWidth: searchLeast(t('filter_search')) }}
    >
      <input
        ref={inputRef}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        aria-label={t('filter_search')}
        aria-describedby={hintId}
        title={t('filter_search_hint')}
        placeholder={t('filter_search')}
        autoComplete="off"
        spellCheck={false}
        maxLength={LIMITS.text}
        value={text}
        onChange={(event) => {
          onType(event.target.value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') finish()
          if (event.key === 'Escape' && text !== '') {
            onType('')
            finish()
          }
        }}
      />
      <span id={hintId} className="visually-hidden">
        {t('filter_search_hint')}
      </span>
      {text === '' ? null : (
        <button
          type="button"
          className="filter-search-clear"
          aria-label={t('filter_search_clear')}
          title={t('filter_search_clear')}
          onClick={() => {
            onType('')
            finish()
            inputRef.current?.focus()
          }}
        >
          <CloseIcon />
        </button>
      )}
    </div>
  )
}
