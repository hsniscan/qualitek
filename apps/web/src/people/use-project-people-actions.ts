import { useCallback, useMemo, useRef, useState } from 'react'
import type { ApiResult } from '../api/contract.ts'
import type {
  CreatedInvitation,
  Invitation,
  Member,
  Party,
  ProjectPeopleClient,
  RoleChoice,
} from '../api/project-people-client.ts'
import type { Translate } from '../messages.ts'
import { useRequestId } from '../projects/form-support.ts'
import {
  INVITATIONS_HEADING,
  INVITE_LINK_HEADING,
  lostPerson,
  memberEditor,
  MEMBERS_HEADING,
  openerId,
  PARTIES_HEADING,
  type Editor,
} from './editor.ts'
import {
  projectPeopleCommands,
  type InvitationValues,
  type PartyValues,
} from './project-people-commands.ts'
import { usePageAction, type PageAction } from './use-page-action.ts'
import type { LoadedStore } from './use-loaded.ts'
import type { ProjectPeopleRead } from './use-project-people.ts'
import { usePageVoice, type PageVoice } from './use-page-voice.ts'

/** What is asked before it is done. */
export type ProjectQuestion =
  | { readonly kind: 'deactivate'; readonly member: Member }
  | { readonly kind: 'revoke'; readonly invitation: Invitation }

export interface ProjectPeopleActions {
  readonly voice: PageVoice
  /** The form that is open, if any. */
  readonly editor: Editor | null
  readonly open: (editor: Editor) => void
  readonly close: (editor: Editor) => void
  readonly question: ProjectQuestion | null
  readonly ask: (question: ProjectQuestion | null) => void
  readonly answer: (question: ProjectQuestion) => void
  /** Of everything done without a form of its own: the questions, and a new link. */
  readonly action: PageAction
  /** The link that was just made; only here, in memory. */
  readonly created: CreatedInvitation | null
  readonly forgetLink: () => void
  /** The invitation a new link is being made for. */
  readonly renewing: string | null
  readonly renew: (invitation: Invitation) => void
  readonly invite: (id: string, values: InvitationValues) => Promise<ApiResult<CreatedInvitation>>
  readonly addParty: (id: string, values: PartyValues) => Promise<ApiResult<Party>>
  /** From inside the invitation form, which stays open. */
  readonly addPartyInside: (id: string, values: PartyValues) => Promise<ApiResult<Party>>
  readonly changeParty: (partyId: string, values: PartyValues) => Promise<ApiResult<Party>>
  readonly changeMember: (member: Member, choice: RoleChoice) => Promise<ApiResult<Member>>
  readonly join: (userId: string, choice: RoleChoice) => Promise<ApiResult<Member>>
}

/** What follows an action that went through. */
interface After<T> {
  /** The form it was sent from. Any other form stays open, with what was typed into it. */
  readonly from?: Editor
  /** Whether that form is about something that is not so any more, by the latest reading. */
  readonly isOver?: () => boolean
  /** The first of these places that is there: the button that was pressed is often gone. */
  readonly focus: readonly string[]
  /** The member or party whose row shows that it is saved. */
  readonly at?: (data: T) => string
}

/** The state of the page around the lists: open form, question, link, what is said and focused. */
export function useProjectPeopleActions(
  t: Translate,
  client: ProjectPeopleClient,
  projectId: string,
  { refresh, newest }: LoadedStore<ProjectPeopleRead>,
): ProjectPeopleActions {
  const voice = usePageVoice()
  const { say, focusOn } = voice
  const [editor, setEditor] = useState<Editor | null>(null)
  // The same for an answer that arrives later: which form is open then.
  const openNow = useRef<Editor | null>(null)
  const [question, setQuestion] = useState<ProjectQuestion | null>(null)
  const [created, setCreated] = useState<CreatedInvitation | null>(null)
  const [renewing, setRenewing] = useState<string | null>(null)
  const action = usePageAction()
  const { show } = action
  const renewId = useRequestId()
  const commands = useMemo(
    () => projectPeopleCommands(client, projectId, refresh),
    [client, projectId, refresh],
  )

  const change = useCallback((next: Editor | null): void => {
    openNow.current = next
    setEditor(next)
  }, [])
  /** Closes this form and no other. */
  const leave = (from: Editor): void => {
    if (openNow.current === from) change(null)
  }

  /** The page has said that this form is gone; the next thing someone does ends that. */
  const forgetLost = useCallback((): void => {
    if (lostPerson(openNow.current, newest()?.people.members ?? []) !== null) change(null)
  }, [newest, change])

  const ask = useCallback(
    (next: ProjectQuestion | null) => {
      forgetLost()
      setQuestion(next)
    },
    [forgetLost],
  )

  const open = useCallback(
    (next: Editor) => {
      say(null)
      show(null)
      change(next)
    },
    [say, show, change],
  )

  /**
   * An error belongs in the form it is about. The page shows it when that form is gone: closed for
   * another one, or because the person it is about is not what the form took them for.
   */
  const report = <T>(result: ApiResult<T>, from: Editor, isOver = false): void => {
    if (result.ok) return
    if (isOver || result.error.code === 'state_changed') leave(from)
    if (openNow.current !== from) show(result.error)
  }

  const finish = async <T>(
    work: Promise<ApiResult<T>>,
    { from, isOver, focus, at }: After<T>,
  ): Promise<ApiResult<T>> => {
    say(null)
    const result = await work
    // Before the answer is shown: an open dialog would keep focus away from it.
    if (from === undefined) setQuestion(null)
    else report(result, from, isOver?.())
    if (result.ok) {
      if (from !== undefined) {
        leave(from)
        show(null)
      }
      const place = at === undefined ? {} : { at: at(result.data) }
      say({ text: t('people_saved'), shown: false, ...place })
      focusOn(...focus)
    }
    return result
  }

  const invite = async (
    id: string,
    values: InvitationValues,
  ): Promise<ApiResult<CreatedInvitation>> => {
    say(null)
    const result = await commands.invite(id, values)
    if (result.ok) {
      setCreated(result.data)
      say({ text: t('invite_link_created'), shown: false })
      focusOn(INVITE_LINK_HEADING)
    }
    return result
  }

  const inviteFromForm: ProjectPeopleActions['invite'] = async (id, values) => {
    const result = await invite(id, values)
    report(result, 'invite')
    if (result.ok) {
      leave('invite')
      show(null)
    }
    return result
  }

  const renew = ({ id, email, roleKeys, partyId }: Invitation): void => {
    if (email === null || action.pending) return
    forgetLost()
    setRenewing(id)
    void action
      .run(async () => {
        const result = await invite(renewId.current(id), { email, roleKeys, partyId })
        if (result.ok || result.error.code === 'conflict') renewId.renew()
        return result
      })
      .then(() => {
        setRenewing(null)
      })
  }

  const answer = (asked: ProjectQuestion): void => {
    void action.run(() =>
      asked.kind === 'deactivate'
        ? finish(commands.deactivate(asked.member.id), { focus: [MEMBERS_HEADING] })
        : finish(commands.revoke(asked.invitation.id), { focus: [INVITATIONS_HEADING] }),
    )
  }

  return {
    voice,
    editor,
    open,
    close: (from) => {
      leave(from)
      focusOn(openerId(from))
    },
    question,
    ask,
    answer,
    action,
    created,
    forgetLink: () => {
      setCreated(null)
      focusOn(openerId('invite'))
    },
    renewing,
    renew,
    invite: inviteFromForm,
    addParty: (id, values) =>
      finish(commands.addParty(id, values), {
        from: 'party-new',
        focus: [openerId('party-new'), PARTIES_HEADING],
        at: (party) => party.id,
      }),
    addPartyInside: async (id, values) => {
      const result = await commands.addParty(id, values)
      report(result, 'invite')
      return result
    },
    changeParty: (partyId, values) =>
      finish(commands.changeParty(partyId, values), {
        from: `party-${partyId}`,
        focus: [openerId(`party-${partyId}`), PARTIES_HEADING],
        at: () => partyId,
      }),
    changeMember: (member, choice) =>
      finish(commands.changeMember(member, choice), {
        from: memberEditor(member),
        // The row has moved to the other list, or is gone, and the form with it.
        isOver: () =>
          newest()?.people.members.some(
            ({ id, active }) => id === member.id && active === member.active,
          ) !== true,
        // Someone who comes back is in the other list by then.
        focus: [openerId(`member-${member.id}`), MEMBERS_HEADING],
        at: () => member.id,
      }),
    join: (userId, choice) =>
      finish(commands.join(userId, choice), {
        from: 'join',
        focus: [MEMBERS_HEADING],
        at: (member) => member.id,
      }),
  }
}
