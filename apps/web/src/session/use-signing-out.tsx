import { useCallback, useState, type ReactElement } from 'react'
import type { ApiError } from '../api/contract.ts'
import type { KnownProjects } from '../grid/write/UnsavedStrip.tsx'
import type { Locale } from '../messages.ts'
import type { WriteDesk } from './write-desk.ts'
import { othersWrite } from './writing-tabs.ts'

/** What came of signing out: null when it went through; 'stayed' when the person thought better of it. */
export type SignOutAnswer = ApiError | 'stayed' | null

interface Question {
  readonly cells: number
  readonly elsewhere: number
  readonly projects: ReadonlyMap<string, number>
  readonly answer: (isLeaving: boolean) => void
}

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
    while (stores !== null) {
      // First the others: what is just being saved here is saved while they answer.
      const elsewhere = hasOthers ? await stores.unsavedElsewhere() : 0
      const projects = stores.unsavedIn()
      const cells = stores.unsaved() + elsewhere
      if (cells <= agreed) break
      if (!(await ask({ cells, elsewhere, projects }))) return 'stayed'
      agreed = cells
    }
    const failure = await signOut()
    if (failure === null) desk.signedOut()
    return failure
  }, [desk, signOut])

  const { kit, shown } = desk.seen()
  return {
    signOut: leave,
    question:
      question === null || kit === null ? null : (
        <kit.SigningOut
          {...{ locale, known, shown }}
          {...question}
          onStay={() => {
            question.answer(false)
          }}
          onLeave={() => {
            question.answer(true)
          }}
        />
      ),
  }
}
