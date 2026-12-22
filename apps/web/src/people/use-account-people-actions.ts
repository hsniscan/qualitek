import { useMemo, useState } from 'react'
import type {
  AccountPeople,
  AccountPeopleClient,
  AccountPerson,
} from '../api/account-people-client.ts'
import type { ApiResult } from '../api/contract.ts'
import type { Translate } from '../messages.ts'
import { MEMBERS_HEADING, OWNERS_HEADING, personButtonId, TRANSFER_REMOVE } from './account-ids.ts'
import { accountPeopleCommands, type RemovalOutcome } from './account-people-commands.ts'
import type { Refresh } from './use-loaded.ts'
import { usePageAction, type PageAction } from './use-page-action.ts'
import { usePageVoice, type PageVoice, type Said } from './use-page-voice.ts'

/** What is asked before it is done. */
export interface AccountQuestion {
  readonly kind: 'addOwner' | 'removeOwner' | 'removePerson'
  readonly person: AccountPerson
  /** From "Sahipliği devret": the next step gets the focus. */
  readonly transfer?: boolean
}

export interface AccountPeopleActions {
  readonly voice: PageVoice
  readonly question: AccountQuestion | null
  readonly ask: (question: AccountQuestion | null) => void
  readonly answer: (question: AccountQuestion) => void
  readonly action: PageAction
}

export interface AccountActionOptions {
  readonly t: Translate
  readonly client: AccountPeopleClient
  readonly accountId: string
  /** The person signed in. */
  readonly self: string
  readonly refresh: Refresh<AccountPeople>
  /** They gave up their own place here: this page is not theirs any more. */
  readonly onLeft: () => void
  /** The page is closed to them, but not surely because they are out of the company account. */
  readonly onNotOwner: () => void
}

/** Where to look after it went through: the person's own row if it is still there. */
const focusAfter = ({ kind, person, transfer }: AccountQuestion): readonly string[] => {
  const row = personButtonId(person.userId)
  if (kind === 'addOwner') return transfer === true ? [TRANSFER_REMOVE] : [row, OWNERS_HEADING]
  return kind === 'removeOwner' ? [row, OWNERS_HEADING] : [MEMBERS_HEADING]
}

export function useAccountPeopleActions(options: AccountActionOptions): AccountPeopleActions {
  const { t, client, accountId, self, refresh, onLeft, onNotOwner } = options
  const voice = usePageVoice()
  const { say, focusOn } = voice
  const [question, ask] = useState<AccountQuestion | null>(null)
  const action = usePageAction()
  const commands = useMemo(
    () => accountPeopleCommands(client, accountId, self, refresh),
    [client, accountId, self, refresh],
  )

  /** What to say afterwards; null when the page is not theirs any more. */
  const saidAfter = ({ kind, person }: AccountQuestion, outcome: RemovalOutcome): Said | null => {
    if (kind !== 'addOwner' && person.userId === self) {
      if (outcome === 'notOwner') onNotOwner()
      else onLeft()
      return null
    }
    if (typeof outcome === 'string') return { text: t('people_saved'), shown: false }
    const { projects, invitations } = outcome
    return { text: t('account_person_remove_done', { projects, invitations }), shown: true }
  }

  const run = async ({ kind, person }: AccountQuestion): Promise<ApiResult<RemovalOutcome>> => {
    if (kind === 'removePerson') return commands.removePerson(person)
    const result =
      kind === 'addOwner' ? await commands.addOwner(person) : await commands.removeOwner(person)
    return result.ok ? { ok: true, data: 'before' } : result
  }

  const answer = (asked: AccountQuestion): void => {
    say(null)
    void action.run(async () => {
      const result = await run(asked)
      // Before the answer is shown: an open dialog would keep focus away from it.
      ask(null)
      if (!result.ok) return result
      const said = saidAfter(asked, result.data)
      if (said !== null) {
        say(said)
        focusOn(...focusAfter(asked))
      }
      return result
    })
  }

  return { voice, question, ask, answer, action }
}
