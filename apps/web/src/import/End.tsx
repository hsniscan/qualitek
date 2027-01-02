import type { ReactElement, ReactNode } from 'react'
import type { ImportRunView } from '../api/imports-schema.ts'
import type { Locale, Translate } from '../messages.ts'
import { askedSoFar } from './words.ts'
import { WaitsNow } from './AskedText.tsx'
import { CountChips } from './ComparedStep.tsx'
import type { ImportState } from './session.ts'
import { Called, type SecondNames } from './ThenPart.tsx'

// The last page of an upload: what came of it, of the records of the table and of those that are linked to them.

type Count = (count: number) => string

export const reached = (
  { opened, changed, planned, asked }: ImportRunView,
  n: Count,
): { readonly n: string; readonly m: string } => ({
  n: n((opened ?? 0) + (changed ?? 0) + (asked?.records ?? 0)),
  m: n(planned ?? 0),
})

interface EndProps {
  readonly t: Translate
  readonly locale: Locale
  readonly n: Count
  readonly state: ImportState
  /** What is written second; null: nothing. */
  readonly names: SecondNames | null
}

interface Parts {
  /** Filters of the table that find what came with the file. */
  readonly checks: ReactNode
  /** Of both: the file of what is not written. */
  readonly download: ReactNode
  readonly lists: ReactNode
  /** Of what is written second; null: nothing. */
  readonly secondLists: ReactNode
}

/** What came of it. */
export function End(props: EndProps & Parts): ReactElement {
  const { checks, download, lists, secondLists, names } = props
  const { phase, compared, then } = props.state
  if (names !== null && phase === 'done' && compared !== null && then?.compared != null)
    return (
      <>
        {isHalfUndone(then.run) ? <Said {...props} /> : <p>{props.t('import_undo_help')}</p>}
        <Asked {...props} />
        {download}
        <Called name={names.host}>
          <FirstDone {...props} />
          {checks}
          {lists}
        </Called>
        <Called name={names.label}>
          <SecondDone {...props} />
          {secondLists}
        </Called>
      </>
    )
  return (
    <>
      <Said {...props} />
      {checks}
      {download}
      {lists}
      {names === null || secondLists === null ? null : (
        <Called name={names.label}>{secondLists}</Called>
      )}
    </>
  )
}

/** The undoing ended between the two, or within the first of them. */
const isHalfUndone = (run: ImportRunView | null): run is ImportRunView =>
  run?.status === 'undone' || run?.status === 'undoing'

/** Of both: what was asked for, and what was taken back. */
function Asked({ t, locale, n, state }: EndProps): ReactElement {
  const { proposed, withdrawn } = askedSoFar(state, state.then)
  return (
    <>
      <WaitsNow {...{ t, locale }} count={proposed} />
      {withdrawn === 0 ? null : <p>{t('import_taken_back', { n: n(withdrawn) })}</p>}
    </>
  )
}

function Said(props: EndProps): ReactElement {
  const { t, n, state, names } = props
  const { phase, run, undo, compared, then } = state
  const ofSecond = then?.run ?? null
  if (phase === 'undone') {
    const kept = undo?.skipped.length ?? 0
    return (
      <>
        <p>{t('import_undone')}</p>
        {kept === 0 ? null : <p>{t('import_undone_kept', { n: n(kept) })}</p>}
        {(undo?.partiesLeft ?? 0) === 0 ? null : (
          <p>{t('import_undone_companies', { n: n(undo?.partiesLeft ?? 0) })}</p>
        )}
      </>
    )
  }
  if (names !== null && isHalfUndone(ofSecond))
    return (
      <p>
        {t(ofSecond.status === 'undone' ? 'import_then_undone' : 'import_then_undoing', {
          ...names,
        })}
      </p>
    )
  if (phase === 'interrupted')
    return (
      <>
        <Interrupted {...props} />
        <Asked {...props} />
        <p className="paste-help">{t('import_leave_help')}</p>
      </>
    )
  if (phase === 'done' && compared !== null)
    return (
      <>
        <FirstDone {...props} />
        <Asked {...props} />
        <p>{t('import_undo_help')}</p>
      </>
    )
  return (
    <>
      <p>{phase === 'left' ? t('import_left_so') : null}</p>
      {run === null ? null : <p>{t('import_stopped', reached(run, n))}</p>}
      {names === null || ofSecond === null ? null : (
        <p>{t('import_then_stopped', { ...names, ...reached(ofSecond, n) })}</p>
      )}
      <Asked {...props} />
    </>
  )
}

/** Which of the two it was that stopped. */
function Interrupted({ t, n, state: { run, then }, names }: EndProps): ReactElement {
  const isFirst = names === null || (run !== null && run.status !== 'done')
  const ofSecond = then?.run ?? null
  if (isFirst || then?.mapping?.status !== 'ready')
    return (
      <>
        <p>{t('import_interrupted', run === null ? { n: 0, m: 0 } : reached(run, n))}</p>
        {names === null || then?.mapping?.status !== 'ready' ? null : (
          <p>{t('import_then_to_come', { ...names })}</p>
        )}
      </>
    )
  return (
    <>
      {run === null ? null : <p>{t('import_then_host_done', { ...names })}</p>}
      <p>
        {ofSecond === null
          ? t('import_then_to_come', { ...names })
          : t('import_then_interrupted', { ...names, ...reached(ofSecond, n) })}
      </p>
    </>
  )
}

const UNTICKED = ['new', 'similar', 'binned'] as const

function FirstDone({ t, locale, n, state }: EndProps): ReactElement | null {
  const { run, compared, written, mapping } = state
  if (compared === null) return null
  const [opened, changed] = [run?.opened ?? 0, run?.changed ?? 0]
  const { groups } = compared
  // What was opened for the rows is no row itself.
  const besides = written?.besides ?? { opened: 0, refused: 0 }
  // Without the answer to the last part only their number is known.
  const refused =
    groups.refused.count + (written?.refused.length ?? run?.refused ?? 0) - besides.refused
  const unticked = UNTICKED.reduce(
    (sum, group) => sum + groups[group].count - groups[group].ticked,
    0,
  )
  const asked = run?.asked?.records ?? written?.onlyAsked ?? 0
  const rest = opened + changed + refused + unticked + groups.repeated.count + asked
  return (
    <>
      <CountChips
        locale={locale}
        chips={[
          { n: opened, text: t('import_n_opened') },
          { n: changed, text: t('import_n_changed') },
          {
            n: Math.max(0, (mapping?.dataRows ?? 0) + besides.opened - rest),
            text: t('import_n_kept'),
          },
          ...(asked === 0 ? [] : [{ n: asked, text: t('import_n_only_asked') }]),
          ...(unticked === 0 ? [] : [{ n: unticked, text: t('import_n_unticked') }]),
          { n: refused, text: t('import_n_not_written'), isWrong: true },
          ...(besides.refused === 0
            ? []
            : [{ n: besides.refused, text: t('import_n_not_opened'), isWrong: true }]),
        ]}
      />
      {(written?.cleared ?? 0) === 0 ? null : (
        <p>{t('import_cleared', { n: n(written?.cleared ?? 0) })}</p>
      )}
      {(run?.texts ?? 0) === 0 ? null : <p>{t('import_red_after', { n: n(run?.texts ?? 0) })}</p>}
    </>
  )
}

/** Not every row has one: they are counted by themselves, and not by the rows of the file. */
function SecondDone({ t, locale, n, state: { then } }: EndProps): ReactElement | null {
  const { run = null, compared = null, written = null } = then ?? {}
  if (compared === null) return null
  const { groups, waiting = 0 } = compared
  const [opened, changed] = [run?.opened ?? 0, run?.changed ?? 0]
  const late = written?.refused.length ?? run?.refused ?? 0
  const unticked = UNTICKED.reduce(
    (sum, group) => sum + groups[group].count - groups[group].ticked,
    0,
  )
  const asked = run?.asked?.records ?? written?.onlyAsked ?? 0
  const all = Object.values(groups).reduce((sum, { count }) => sum + count, 0)
  const rest =
    opened + changed + late + unticked + asked + groups.refused.count + groups.repeated.count
  return (
    <>
      <CountChips
        locale={locale}
        chips={[
          { n: opened, text: t('import_n_opened') },
          { n: changed, text: t('import_n_changed') },
          { n: Math.max(0, all - rest), text: t('import_n_kept') },
          ...(asked === 0 ? [] : [{ n: asked, text: t('import_n_only_asked') }]),
          ...(unticked === 0 ? [] : [{ n: unticked, text: t('import_n_unticked') }]),
          {
            n: groups.refused.count + late + waiting,
            text: t('import_n_not_written'),
            isWrong: true,
          },
        ]}
      />
      {(run?.texts ?? 0) === 0 ? null : <p>{t('import_red_after', { n: n(run?.texts ?? 0) })}</p>}
    </>
  )
}
