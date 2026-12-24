import { useId, useState, type ReactElement } from 'react'
import { ChevronDownIcon } from '../../ui/icons.tsx'
import { FullPanel } from '../FullPanel.tsx'
import type { FilterBarParts } from './FilterBar.tsx'
import { FilterEditor } from './FilterEditor.tsx'
import { SavedChoices } from './SavedChoices.tsx'

const SAVED = ' saved'

/**
 * Every filter of the table on the whole of a small screen, one of them open at a time (decision 0021,
 * section 2). What is chosen holds at once: the rows are there when the panel is closed.
 */
export function FilterPanel({
  parts,
  onClose,
}: {
  readonly parts: FilterBarParts
  readonly onClose: () => void
}): ReactElement {
  const { context, saved, savedId, onSaved, filters, onClear, isNarrowed } = parts
  const { t } = context
  const panelId = useId()
  const [open, setOpen] = useState<string | null>(null)

  const section = (id: string, name: string, said: string, body: ReactElement): ReactElement => {
    const isOpen = open === id
    const bodyId = `${panelId}-${id.trim()}`
    return (
      <section key={id} className="filter-section">
        <h3>
          <button
            type="button"
            className="filter-section-button"
            aria-expanded={isOpen}
            aria-controls={isOpen ? bodyId : undefined}
            onClick={() => {
              setOpen(isOpen ? null : id)
            }}
          >
            <span className="filter-section-name">{name}</span>{' '}
            <span className="filter-section-value">{said}</span>
            <ChevronDownIcon />
          </button>
        </h3>
        {isOpen ? (
          <div id={bodyId} role="group" aria-label={name} className="filter-section-body">
            {body}
          </div>
        ) : null}
      </section>
    )
  }
  const chosen = saved.find(({ id }) => id === savedId)
  return (
    <FullPanel
      title={t('filter_all')}
      closeLabel={t('filter_done')}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="button-primary" onClick={onClose}>
            {t('filter_done')}
          </button>
          {isNarrowed ? (
            <button type="button" className="button-secondary" onClick={onClear}>
              {t('filter_clear')}
            </button>
          ) : null}
        </>
      }
    >
      {saved.length === 0
        ? null
        : section(
            SAVED,
            t('filter_saved'),
            chosen?.text ?? '',
            <SavedChoices context={context} saved={saved} chosen={savedId} onChoose={onSaved} />,
          )}
      {filters.map(({ editor, name, said }) =>
        section(editor.field.path, name, said ?? '', <FilterEditor {...editor} />),
      )}
    </FullPanel>
  )
}
