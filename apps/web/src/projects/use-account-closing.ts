import { useCallback, useEffect, useRef, useState } from 'react'
import type { Account, ClosedAccount, ProjectsClient } from '../api/projects-client.ts'
import type { Locale, Translate } from '../messages.ts'
import type { PageAction } from '../people/use-page-action.ts'
import type { PageVoice } from '../people/use-page-voice.ts'
import { navigate, PATHS } from '../routing/routing.ts'
import { formatMoment } from '../ui/show.ts'
import { browserTimeZone } from './TimeZoneField.tsx'
import type { AccountsStore } from './use-accounts.ts'

// Closing a company account on its own page, and opening it again from "Projelerim" (decision 0026, section 6). Both
// speak with the voice of the page they are on: one message at a time, whatever was done there.

export type CloseClient = Pick<ProjectsClient, 'closeAccount'>
export type ReopenClient = Pick<ProjectsClient, 'reopenAccount'>

export const CLOSED_HEADING = 'closed-accounts-heading'
/** Of the card of one company account on "Projelerim". */
export const accountHeadingId = (accountId: string): string => `account-${accountId}`

/** An account has no time zone of its own. */
export const reopenMoment = (until: string, locale: Locale): string =>
  formatMoment(until, locale, browserTimeZone())

/** What was closed, for the page the person is brought to. */
export type AccountClosed = Pick<ClosedAccount, 'name' | 'reopenUntil'>

interface PageParts {
  readonly voice: PageVoice
  readonly action: PageAction
}

export interface AccountClosing {
  readonly isAsked: boolean
  readonly ask: (isAsked: boolean) => void
  /** `written`: the name as the person wrote it. */
  readonly close: (account: Account, written: string) => void
}

export interface AccountClosingOptions extends PageParts {
  readonly client: CloseClient
  readonly store: Pick<AccountsStore, 'refresh' | 'renew' | 'invalidate'>
  readonly onClosed: (account: AccountClosed) => void
}

export function useAccountClosing(options: AccountClosingOptions): AccountClosing {
  const { client, store, voice, action, onClosed } = options
  const [isAsked, ask] = useState(false)
  const isHere = useRef(true)
  useEffect(() => {
    isHere.current = true
    return () => {
      isHere.current = false
    }
  }, [])
  const { say } = voice
  const { run } = action
  const { refresh, renew, invalidate } = store
  const close = useCallback<AccountClosing['close']>(
    ({ id, name }, written) => {
      say(null)
      void run(async () => {
        const result = await client.closeAccount(id, written)
        // Somebody has opened a project meanwhile: the page is to show it.
        if (!result.ok && result.error.code === 'account_projects_left') await refresh()
        // Before the answer is shown: an open dialog would keep focus away from it.
        ask(false)
        if (!result.ok) {
          // The answer may be all that was lost: then the list knows that the account is closed.
          if (result.error.code !== 'account_projects_left') renew()
          return result
        }
        onClosed({ name, reopenUntil: result.data.reopenUntil })
        invalidate()
        if (isHere.current) navigate(PATHS.home)
        return result
      })
    },
    [client, refresh, renew, invalidate, run, say, onClosed],
  )
  return { isAsked, ask, close }
}

export interface AccountReopeningOptions extends PageParts {
  readonly t: Translate
  readonly locale: Locale
  readonly client: ReopenClient
  readonly store: Pick<AccountsStore, 'state' | 'refresh' | 'renew'>
  /** Closed on the page the person comes from: said here once the list has been read. */
  readonly closed: AccountClosed | null
  readonly onClosedSaid: () => void
}

export function useAccountReopening(
  options: AccountReopeningOptions,
): (account: ClosedAccount) => void {
  const { t, locale, client, store, voice, action, closed, onClosedSaid } = options
  const { say, focusOn } = voice
  const { run } = action
  const { state, refresh, renew } = store
  // Also when the list cannot be read: it was done all the same.
  const isRead = state.kind === 'ready' || state.kind === 'error'
  useEffect(() => {
    if (closed === null || !isRead) return
    const { name, reopenUntil } = closed
    say({
      text: t('account_close_done', { name, when: reopenMoment(reopenUntil, locale) }),
      shown: true,
    })
    focusOn(CLOSED_HEADING)
    onClosedSaid()
  }, [closed, isRead, t, locale, say, focusOn, onClosedSaid])

  return useCallback(
    ({ id, name }) => {
      say(null)
      void run(async () => {
        const result = await client.reopenAccount(id)
        if (!result.ok) {
          // What stands in the way (a new account, the time that has passed) may not be on the page yet.
          renew()
          return result
        }
        await refresh()
        say({ text: t('account_reopen_done', { name }), shown: true })
        focusOn(accountHeadingId(id))
        return result
      })
    },
    [client, refresh, renew, run, say, focusOn, t],
  )
}
