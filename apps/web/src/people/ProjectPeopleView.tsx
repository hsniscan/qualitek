import { useEffect, useMemo, useRef, type ReactElement } from 'react'
import type { AuthUser } from '../api/auth-client.ts'
import type { CreatedInvitation } from '../api/project-people-client.ts'
import { AlertBox, FormAlert } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { markPeopleLoaded } from '../perf.ts'
import { lostPerson, PAGE_BLOCKED } from './editor.ts'
import { InvitationsSection } from './InvitationsSection.tsx'
import { InviteForm } from './InviteForm.tsx'
import { InviteLink } from './InviteLink.tsx'
import { INVITE_WORDING } from './labels.ts'
import { MembersSection } from './MembersSection.tsx'
import { projectNames } from './names.ts'
import { PartiesSection } from './PartiesSection.tsx'
import type { ProjectSectionProps } from './project-section.ts'
import { ProjectQuestions } from './ProjectQuestions.tsx'
import type { ProjectPeopleActions } from './use-project-people-actions.ts'
import type { ProjectPeopleData } from './use-project-people.ts'

/** Why nobody can be let in or changed now; null when the project is in use. */
export function blockedKey({
  status,
  setupPending,
}: ProjectPeopleData['project']): 'people_project_archived' | 'error_setup_pending' | null {
  if (status === 'archived') return 'people_project_archived'
  return setupPending ? 'error_setup_pending' : null
}

/** The link that was just made, for as long as it works: not once the list says it is over. */
export function shownLink(
  { people }: Pick<ProjectPeopleData, 'people'>,
  { created }: Pick<ProjectPeopleActions, 'created'>,
): CreatedInvitation | null {
  const now = people.invitations.find(({ id }) => id === created?.invitation.id)
  return now === undefined || now.state === 'open' ? created : null
}

export interface ProjectPeopleViewProps {
  readonly t: Translate
  readonly user: AuthUser
  readonly data: ProjectPeopleData
  readonly actions: ProjectPeopleActions
}

/** Under the heading, once everything has been read. */
export function ProjectPeopleView(props: ProjectPeopleViewProps): ReactElement {
  const { t, user, data, actions } = props
  const { people, project } = data
  const { locale } = user
  const { action, editor } = actions
  const lost = lostPerson(editor, people.members)
  const lostId = lost?.id ?? null
  const lostRef = useRef<HTMLDivElement>(null)
  // The form took the cursor with it: whoever was in it goes on from the message, not from the top.
  // Somebody who is elsewhere on the page stays there; an alert is read out by itself.
  useEffect(() => {
    if (lostId !== null && document.activeElement === document.body) lostRef.current?.focus()
  }, [lostId])
  const created = shownLink(data, actions)
  const { roles, parties, invitations } = people
  const names = useMemo(
    () => projectNames({ roles, parties }, t, locale),
    [roles, parties, t, locale],
  )
  const blocked = blockedKey(project)
  const first = parties.length === 0 && invitations.length === 0
  useEffect(() => {
    markPeopleLoaded()
  }, [project.id])

  const section: ProjectSectionProps = {
    ...props,
    locale,
    names,
    blocked: blocked !== null,
  }
  return (
    <>
      {blocked === null ? null : (
        <p id={PAGE_BLOCKED} className="people-blocked">
          {t(blocked)}
        </p>
      )}
      <FormAlert
        t={t}
        error={action.error}
        field={action.error?.fields[0] ?? null}
        alertRef={action.alertRef}
        wording={INVITE_WORDING}
      />
      <AlertBox
        lines={lost === null ? [] : [t('people_form_lost', { name: lost.displayName })]}
        alertRef={lostRef}
      />
      {created === null ? null : (
        <InviteLink
          t={t}
          created={created}
          renewing={actions.renewing === created.invitation.id}
          onRenew={() => {
            actions.renew(created.invitation)
          }}
          onClose={actions.forgetLink}
        />
      )}
      {editor === 'invite' ? (
        <InviteForm
          t={t}
          locale={locale}
          people={people}
          first={first}
          focusOn={actions.voice.focusOn}
          onSend={actions.invite}
          onAddParty={actions.addPartyInside}
          onCancel={() => {
            actions.close('invite')
          }}
        />
      ) : null}
      <MembersSection {...section} />
      <InvitationsSection {...section} />
      <PartiesSection {...section} first={first} />
      <ProjectQuestions {...section} />
    </>
  )
}
