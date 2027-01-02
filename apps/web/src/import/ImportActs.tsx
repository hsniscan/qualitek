import { useState, type ReactElement, type ReactNode } from 'react'
import type { ImportRunView } from '../api/imports-schema.ts'
import type { UndoCheckResponse } from '../api/imports-client.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { ViewsClient } from '../api/views-client.ts'
import { useSmallScreen } from '../grid/filters/use-small-screen.ts'
import type { Locale, Translate } from '../messages.ts'
import { importSetup, loadImport } from '../modules/use-import.tsx'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { labelText } from '../ui/show.ts'
import { UndoTold } from './AskedText.tsx'
import { wait } from './repeat.ts'
import type { WorkSetup } from './sheet-work.ts'
import { checkUndo, undoRun } from './undo-run.ts'
import { countText, reasonText } from './words.ts'

// What "Son işlemler" can do with an upload (decision 0034 §2, §9): go on with it, leave it so, undo it. The page of the
// operations takes `createImportActs(...)` as its `importActs`.

/** As that page has it (RecentRun). */
export interface RunAtHand {
  readonly id: string
  readonly type: string | null
  readonly status: ImportRunView['status']
  readonly isStale: boolean
  readonly canResume: boolean
  readonly canUndo: boolean
}
export interface ImportActsOptions {
  readonly t: Translate
  readonly locale: Locale
  readonly records: RecordsClient
  readonly views: Pick<ViewsClient, 'view'>
  readonly projectId: string
  readonly person: string
  readonly timeZone: string
  /** The tables in the menu of this person: one of them has the records of the upload. */
  readonly tables: readonly string[]
}

export const createImportActs =
  (options: ImportActsOptions) =>
  (run: RunAtHand, renew: () => void): ReactNode => (
    <ImportActs key={run.id} {...{ ...options, run, renew }} />
  )

/** `page`: its records are uploaded with those of that table, and not by themselves. */
async function setupOf(
  { views, projectId, tables, locale, timeZone }: ImportActsOptions,
  type: string | null,
): Promise<WorkSetup | { readonly page: string } | null> {
  let page: string | null = null
  for (const id of tables) {
    const answer = await views.view(projectId, id)
    if (!answer.ok) continue
    const setup = importSetup(answer.data, locale, timeZone)
    if (setup === null) continue
    if (answer.data.recordType === type) return setup
    if (setup.then?.type === type) page ??= labelText(answer.data.label, locale, id)
  }
  return page === null ? null : { page }
}

type Asked =
  | { readonly what: 'leave' }
  | ({ readonly what: 'undo'; readonly run: ImportRunView } & Pick<
      UndoCheckResponse,
      'changedSince'
    > & { readonly proposals: UndoCheckResponse['proposals'] })
type Going = {
  readonly Window: Awaited<ReturnType<typeof loadImport>>
  readonly setup: WorkSetup
  readonly run: ImportRunView
}

function ImportActs(
  props: ImportActsOptions & { readonly run: RunAtHand; readonly renew: () => void },
): ReactElement {
  const { t, locale, records, projectId, person, run, renew } = props
  const { imports: client } = records
  const isSmall = useSmallScreen()
  const [isBusy, setIsBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [asked, setAsked] = useState<Asked | null>(null)
  const [going, setGoing] = useState<Going | null>(null)
  const [undone, setUndone] = useState<{ readonly n: number; readonly m: number } | null>(null)
  const tools = { client, projectId, person, wait }
  const say = (reason: Parameters<typeof reasonText>[0]): void => {
    setProblem(reasonText(reason, { t, locale }))
  }
  /** One at a time. */
  const act = async (work: () => Promise<void>): Promise<void> => {
    if (isBusy) return
    setIsBusy(true)
    setProblem(null)
    try {
      await work()
    } catch {
      setProblem(t('import_open_failed'))
    } finally {
      setIsBusy(false)
    }
  }
  const read = async (): Promise<ImportRunView | null> => {
    const answer = await client.run(projectId, run.id)
    if (answer.ok) return answer.data
    say(answer.error.code)
    return null
  }
  const goOn = (): Promise<void> =>
    act(async () => {
      const [Window, setup, now] = [
        await loadImport(),
        await setupOf(props, run.type),
        await read(),
      ]
      if (setup === null) setProblem(t('import_no_table'))
      else if ('page' in setup) setProblem(t('import_then_page', { name: setup.page }))
      else if (now !== null) setGoing({ Window, setup, run: now })
    })
  const askUndo = (): Promise<void> =>
    act(async () => {
      const now = await read()
      if (now === null) return
      const answer = await checkUndo(tools, run.id)
      if (!answer.ok) say(answer.error.code === 'forbidden' ? 'undo_refused' : answer.error.code)
      else if (!answer.data.ok) say('undo_refused')
      else {
        const { changedSince, proposals } = answer.data
        setAsked({ what: 'undo', run: now, changedSince, proposals })
      }
    })
  const confirm = (): Promise<void> =>
    act(async () => {
      if (asked === null) return
      if (asked.what === 'leave') {
        const answer = await client.stopRun(projectId, run.id, person)
        if (!answer.ok) say(answer.error.code)
      } else {
        const m = asked.run.lastPart ?? 0
        setUndone({ n: 0, m })
        const answer = await undoRun(tools, asked.run, ({ run: now }) => {
          setUndone({ n: m - (now.nextUndo ?? 0), m })
        })
        setUndone(null)
        if (!answer.ok) say(answer.error.code)
        else {
          const { partiesLeft, skipped } = answer.data
          const left = [
            ...(skipped.length === 0
              ? []
              : [t('import_undone_kept', { n: countText(skipped.length, locale) })]),
            ...(partiesLeft === 0
              ? []
              : [t('import_undone_companies', { n: countText(partiesLeft, locale) })]),
          ]
          if (left.length > 0) setProblem(left.join(' '))
        }
      }
      setAsked(null)
      renew()
    })
  const isOpen = run.status === 'writing' && run.canResume && run.isStale
  // While another tab writes or undoes it, it is that tab's.
  const isFree = run.status === 'done' || run.status === 'stopped' || run.isStale
  const button = (
    label: 'import_resume' | 'import_leave' | 'import_undo',
    onClick: () => void,
  ): ReactElement => (
    <button type="button" className="button-secondary" aria-disabled={isBusy} onClick={onClick}>
      {t(label)}
    </button>
  )
  const undoing =
    undone === null
      ? null
      : t('import_undoing', { n: countText(undone.n, locale), m: countText(undone.m, locale) })
  return (
    <span className="import-acts">
      {isOpen && !isSmall ? button('import_resume', () => void goOn()) : null}
      {isOpen
        ? button('import_leave', () => {
            if (!isBusy) setAsked({ what: 'leave' })
          })
        : null}
      {run.canUndo && run.status !== 'undone' && isFree
        ? button('import_undo', () => void askUndo())
        : null}
      {problem === null ? null : <span role="alert">{problem}</span>}
      {asked === null ? null : (
        <ConfirmDialog
          title={t(asked.what === 'leave' ? 'import_leave' : 'import_undo_title')}
          confirmLabel={undoing ?? t(asked.what === 'leave' ? 'import_leave' : 'import_undo')}
          cancelLabel={t('import_cancel')}
          pending={isBusy}
          onConfirm={() => void confirm()}
          onCancel={() => {
            setAsked(null)
          }}
        >
          {asked.what === 'leave' ? (
            <p>{t('import_leave_help')}</p>
          ) : (
            <UndoTold {...{ t, locale, ...asked }} />
          )}
        </ConfirmDialog>
      )}
      {going === null ? null : (
        <going.Window
          {...{ t, locale, records, projectId, person }}
          setup={going.setup}
          resume={going.run}
          title={labelText(going.setup.entry.label, locale, t('import_open'))}
          onClose={() => {
            setGoing(null)
            renew()
          }}
        />
      )}
    </span>
  )
}
