import { useCallback, useState, type ReactElement } from 'react'
import type { TableView } from '../api/views-client.ts'
import { AlertBox } from '../auth/FormAlert.tsx'
import { GridPanel } from '../grid/GridPanel.tsx'
import type { Locale, Translate } from '../messages.ts'
import { ClockIcon } from '../ui/icons.tsx'
import { LoadError, Placeholder } from '../ui/parts.tsx'
import { labelText } from '../ui/show.ts'
import { useAddRecord } from './use-add-record.tsx'
import { useTable, type LoadedTable, type TableClients } from './use-table.ts'

export interface TableScreenProps {
  readonly t: Translate
  readonly locale: Locale
  readonly clients: TableClients
  readonly projectId: string
  /** Who is signed in here. */
  readonly person: string
  readonly viewId: string
  /** What the section is for; null when its package does not say. */
  readonly description: string | null
}

/**
 * The records of a project in a table: what it is drawn from and its rows both come from the server
 * (decision 0021, section 4). Which records they are, this page does not know.
 */
export function TableScreen(props: TableScreenProps): ReactElement {
  const { t, clients, projectId, viewId, description } = props
  const { loaded, retry } = useTable(clients, projectId, viewId)
  if (loaded.kind === 'loading') return <Placeholder t={t} className="table-placeholder" />
  if (loaded.kind === 'error') {
    // Closed meanwhile, or gone: the same answer as for a section that never was.
    return loaded.error.code === 'not_found' ? (
      <AlertBox lines={[t('module_not_found')]} />
    ) : (
      <LoadError t={t} error={loaded.error} onRetry={retry} />
    )
  }
  return <ReadyTable {...props} about={description} loaded={loaded} />
}

interface ReadyTableProps extends TableScreenProps {
  readonly about: string | null
  readonly loaded: Extract<LoadedTable, { readonly kind: 'ready' }>
}

function ReadyTable(props: ReadyTableProps): ReactElement {
  const { t, locale, clients, projectId, person, about, loaded } = props
  const { view, source } = loaded
  const [added, setAdded] = useState(0)
  const onAdded = useCallback(() => {
    setAdded((times) => times + 1)
  }, [])
  const { records } = clients
  const adding = useAddRecord({ t, locale, records, projectId, person, view }, onAdded)
  return (
    <>
      <WaitsNote {...{ t, locale, view }} />
      <GridPanel
        {...{ t, locale, view, source, about, added }}
        {...(adding === null ? {} : { actions: adding.action, start: adding.start })}
      />
      {adding?.window}
    </>
  )
}

/**
 * Why the rows are not yet what the table is for. Over it whether it has rows or not: a list that is
 * not sorted out would be taken for one that is.
 */
function WaitsNote({
  t,
  locale,
  view: { waits, appliesTo = [] },
}: Pick<TableScreenProps, 't' | 'locale'> & { readonly view: TableView }): ReactElement | null {
  if (waits === null) return null
  const names = appliesTo.map((label) => labelText(label, locale, '')).filter((name) => name !== '')
  return (
    <div role="note" className="table-note">
      <ClockIcon />
      <div>
        <p>{t(waits === 'steps' ? 'table_waits_steps' : 'table_waits_rules')}</p>
        {names.length === 0 ? null : (
          <p>{t('table_applies_to', { names: names.join(t('list_separator')) })}</p>
        )}
      </div>
    </div>
  )
}
