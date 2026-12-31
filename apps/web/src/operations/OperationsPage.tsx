import { useId, useRef, type ReactElement, type ReactNode } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { OperationsClient, RecentOperation, RecentRun } from '../api/operations-client.ts'
import type { ProjectView } from '../api/projects-client.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { Translate } from '../messages.ts'
import { ActionButton, Announcement } from '../people/parts.tsx'
import { UndoIcon } from '../ui/icons.tsx'
import { LoadError, PageHeader, Placeholder, StatusTag } from '../ui/parts.tsx'
import { RowList } from '../ui/rows.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'
import { formatMoment } from '../ui/show.ts'
import { actorName, countsText, operationName, operationStatus } from './operation-text.ts'
import { UndoDialog } from './UndoDialog.tsx'
import { useOperations } from './use-operations.ts'
import { LIST_HEADING, useUndo } from './use-undo.ts'

export interface OperationsPageProps {
  readonly t: Translate
  readonly user: AuthUser
  readonly project: ProjectView['project']
  readonly clients: {
    readonly projects: OperationsClient
    readonly records: Pick<RecordsClient, 'revertOperation'>
  }
  readonly onOtherPerson: () => Promise<void>
  /** What can be done with an upload: going on, leaving it, undoing it. It comes with the page that uploads. */
  readonly importActs?: (run: RecentRun, renew: () => void) => ReactNode
}

/** "Son işlemler": what was done with many records at once, as far as the person is told of it. */
export function OperationsPage(props: OperationsPageProps): ReactElement {
  const { t, user, project, clients, onOtherPerson, importActs } = props
  const store = useOperations(clients.projects, project.id)
  const undo = useUndo({
    t,
    user,
    projectId: project.id,
    records: clients.records,
    store,
    onOtherPerson,
  })
  const { loaded } = store
  const heading = useRef<HTMLHeadingElement>(null)
  const renew = (): void => {
    void store.refresh({ keep: true })
  }

  let body: ReactElement
  if (loaded.kind === 'loading') body = <Placeholder t={t} className="page-placeholder" />
  else if (loaded.kind === 'error')
    body = (
      <div className="card-note">
        <LoadError t={t} error={loaded.error} onRetry={store.retry} />
      </div>
    )
  else if (loaded.data.operations.length === 0)
    body = <p className="card-note">{t('operations_none')}</p>
  else
    body = (
      <>
        <RowList className="operation-list">
          {loaded.data.operations.map((operation) => (
            <OperationRow
              key={operation.id}
              t={t}
              user={user}
              timeZone={project.timezone}
              operation={operation}
              onUndo={undo.ask}
              acts={operation.import && importActs?.(operation.import, renew)}
            />
          ))}
        </RowList>
        {loaded.data.next === null ? null : (
          <div className="card-note">
            <ActionButton
              kind="secondary"
              pending={store.isReadingOlder}
              onPress={() => {
                void store.older()
              }}
            >
              {t(store.isReadingOlder ? 'operations_older_pending' : 'operations_older')}
            </ActionButton>
          </div>
        )}
      </>
    )

  return (
    <>
      <PageHeader title={t('operations_heading')} />
      <Announcement said={undo.voice.said} />
      <SectionCard
        header="strip"
        headingId={LIST_HEADING}
        headingRef={heading}
        title={t('operations_list_heading')}
      >
        {body}
        <p className="card-note">{t('operations_intro')}</p>
      </SectionCard>
      {undo.asked === null ? null : <UndoDialog t={t} undo={undo} asked={undo.asked} />}
    </>
  )
}

interface RowProps {
  readonly t: Translate
  readonly user: AuthUser
  readonly timeZone: string
  readonly operation: RecentOperation
  readonly onUndo: (operation: RecentOperation) => void
  readonly acts: ReactNode
}

function OperationRow({ t, user, timeZone, operation, onUndo, acts }: RowProps): ReactElement {
  const nameId = useId()
  const { locale } = user
  const status = operationStatus(operation, t)
  const facts = [
    actorName(operation, t),
    formatMoment(operation.at, locale, timeZone),
    countsText(operation, { t, locale }),
  ]
  // An upload is undone part by part, with buttons of its own.
  const canUndo = operation.canRevert && operation.import === null
  return (
    <li className="item-row operation-row">
      <span id={nameId} className="item-row-text">
        <span className="item-row-name">{operationName(operation, t)}</span>{' '}
        <span className="item-row-detail">{facts.join(t('list_separator'))}</span>
      </span>{' '}
      {status === null ? null : <StatusTag tone={status.tone}>{status.text}</StatusTag>}
      {acts}
      {canUndo ? (
        <ActionButton
          kind="quiet"
          icon={<UndoIcon />}
          about={nameId}
          onPress={() => {
            onUndo(operation)
          }}
        >
          {t('operation_undo')}
        </ActionButton>
      ) : null}
    </li>
  )
}
