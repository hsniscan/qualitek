import { useCallback, useState, type ReactElement } from 'react'
import type { ApiError } from '../api/contract.ts'
import type { KnownProjects } from '../grid/write/UnsavedStrip.tsx'
import { lostText } from '../grid/use-writing.tsx'
import type { TypedEarly } from '../grid/writing.ts'
import { translator, type Locale } from '../messages.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import type { WriteDesk } from './write-desk.ts'
import { othersWrite } from './writing-tabs.ts'

/** What came of signing out: null when it went through; 'stayed' when the person thought better of it. */
export type SignOutAnswer = ApiError | 'stayed' | null

interface Question {
  readonly cells: number
  readonly elsewhere: number
  /** Beside the cells: records that are still to come back from the bin. */
  readonly returning: number
  readonly projects: ReadonlyMap<string, number>
  /** One of the cells: it was never open, and only the table knows what was typed for it. */
  readonly loose: TypedEarly | null
  readonly answer: (isLeaving: boolean) => void
}

const NO_PROJECTS: ReadonlyMap<string, number> = new Map()

/**
 * Signing out takes what is not saved from this computer, so it asks first (decision 0024, section 4). Only
 * when the server has ended the session is anything taken away: until then it would still be saved.
 */
export function useSigningOut(
  desk: WriteDesk,
  signOut: () => Promise<ApiError | null>,
  locale: Locale,
  known: KnownProjects,
): { readonly signOut: () => Promise<SignOutAnswer>; readonly question: ReactElement | null } {
  const [question, setQuestion] = useState<Question | null>(null)

  const leave = useCallback(async (): Promise<SignOutAnswer> => {
    const ask = (asked: Omit<Question, 'answer'>): Promise<boolean> =>
      new Promise((resolve) => {
        setQuestion({
          ...asked,
          answer: (isLeaving) => {
            setQuestion(null)
            resolve(isLeaving)
          },
        })
      })
    // Another tab may have something, also when nothing was ever typed in this one. Where there is none the
    // session ends at once: at a computer that others use nobody is to walk away from one that has not.
    const hasOthers = await othersWrite(desk.seen().stores !== null)
    if (hasOthers || desk.mayHaveSome()) await desk.open()
    const { stores } = desk.seen()
    let agreed = 0
    for (;;) {
      // First the others: what is just being saved here is saved while they answer.
      const elsewhere = hasOthers ? ((await stores?.unsavedElsewhere()) ?? 0) : 0
      const projects = stores?.unsavedIn() ?? NO_PROJECTS
      const loose = desk.loose()
      const cells = (stores?.unsaved() ?? 0) + elsewhere + (loose === null ? 0 : 1)
      const returning = stores?.returning() ?? 0
      if (cells + returning <= agreed) break
      if (!(await ask({ cells, elsewhere, returning, projects, loose }))) return 'stayed'
      agreed = cells + returning
    }
    const failure = await signOut()
    if (failure === null) desk.signedOut()
    return failure
  }, [desk, signOut])

  return {
    signOut: leave,
    question: question === null ? null : <Asked {...{ question, desk, locale, known }} />,
  }
}

function Asked({
  question,
  desk,
  locale,
  known,
}: {
  readonly question: Question
  readonly desk: WriteDesk
  readonly locale: Locale
  readonly known: KnownProjects
}): ReactElement | null {
  const { kit, shown } = desk.seen()
  const t = translator(locale)
  const onStay = (): void => {
    question.answer(false)
  }
  const onLeave = (): void => {
    question.answer(true)
  }
  const { cells, returning, loose } = question
  const lost = loose === null ? null : lostText({ t, locale }, { ...loose, isClosed: false })
  // Also before what writing takes is there: with the words of the table alone.
  if (cells === 1 && returning === 0 && lost !== null) {
    return (
      <ConfirmDialog
        title={t('table_leaving_title')}
        confirmLabel={t('table_signing_out_leave')}
        cancelLabel={t('table_leaving_stay')}
        pending={false}
        onConfirm={onLeave}
        onCancel={onStay}
      >
        <p>{lost}</p>
        <p>{t('table_signing_out_text')}</p>
      </ConfirmDialog>
    )
  }
  if (kit === null) return null
  return (
    <kit.SigningOut
      {...{ locale, known, shown }}
      {...question}
      loose={lost}
      onStay={onStay}
      onLeave={onLeave}
    />
  )
}
