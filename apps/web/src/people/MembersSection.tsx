import { useRef, type ReactElement } from 'react'
import type { Member } from '../api/project-people-client.ts'
import { Collapsed } from '../ui/Collapsed.tsx'
import { RowList } from '../ui/rows.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'
import { formatDay } from '../ui/show.ts'
import { idleRoles, leavesNoManager, NO_CHOICE } from './choice.ts'
import { formIdOf, memberEditor, MEMBERS_HEADING, openerId, PAGE_BLOCKED } from './editor.ts'
import { MemberRow } from './MemberRow.tsx'
import { ActionButton, Count } from './parts.tsx'
import type { ProjectSectionProps } from './project-section.ts'
import { RoleForm } from './RoleForm.tsx'

/** Everyone in the project; those who left stay behind a heading (decision 0013, section 13). */
export function MembersSection(props: ProjectSectionProps): ReactElement {
  const { t, data } = props
  const { members } = data.people
  const headingRef = useRef<HTMLHeadingElement>(null)
  const active = members.filter((member) => member.active)
  const inactive = members.filter((member) => !member.active)
  return (
    <SectionCard
      header="strip"
      headingId={MEMBERS_HEADING}
      headingRef={headingRef}
      title={t('people_members_heading')}
      aside={<Count of={active} />}
    >
      <OwnRole {...props} />
      {active.length === 0 ? (
        <p className="card-note">{t('people_members_empty')}</p>
      ) : (
        <Rows {...props} members={active} />
      )}
      {inactive.length === 0 ? null : (
        <Collapsed title={t('people_inactive_heading', { n: inactive.length })}>
          <Rows {...props} members={inactive} />
        </Collapsed>
      )}
    </SectionCard>
  )
}

function Rows({
  members,
  ...props
}: ProjectSectionProps & { readonly members: readonly Member[] }): ReactElement {
  const { t, locale, user, data, names, blocked, actions } = props
  const partyText = (member: Member): string => {
    const idle = idleRoles(data.people, member)
    return idle.length === 0
      ? names.party(member.partyId)
      : t('people_no_party_idle', { roles: names.roles(idle) })
  }
  return (
    <RowList>
      {members.map((member) => (
        <MemberRow
          key={member.id}
          t={t}
          member={member}
          own={member.userId === user.id}
          level={data.people.level}
          roles={names.roles(member.roleKeys)}
          party={partyText(member)}
          since={formatDay(member.activatedAt, locale, data.project.timezone)}
          blocked={blocked}
          onOpen={actions.open}
          onAsk={actions.ask}
          saved={actions.voice.said?.at === member.id}
        >
          {actions.editor === memberEditor(member) ? (
            <MemberForm {...props} member={member} />
          ) : null}
        </MemberRow>
      ))}
    </RowList>
  )
}

/** Changing role and party; on someone who left, the same makes them a member again. */
function MemberForm({
  t,
  locale,
  data,
  actions,
  member,
}: ProjectSectionProps & { readonly member: Member }): ReactElement {
  const { people } = data
  const { active } = member
  const editor = memberEditor(member)
  return (
    <RoleForm
      t={t}
      locale={locale}
      formId={formIdOf(editor)}
      people={people}
      initial={member}
      partyOptional={member.isAccountOwner}
      {...(active ? {} : { hint: 'people_reactivate_hint' as const })}
      submit={active ? 'people_save' : 'people_reactivate_open'}
      submitting={active ? 'people_save_pending' : 'people_reactivate_pending'}
      person={member}
      leavesNoManager={(choice) => leavesNoManager(people, member, choice)}
      onSend={(choice) => actions.changeMember(member, choice)}
      onCancel={() => {
        actions.close(editor)
      }}
    />
  )
}

/** An account owner without a role here can take one; nobody else is added this way (section 7). */
function OwnRole({
  t,
  locale,
  user,
  data,
  blocked,
  actions,
}: ProjectSectionProps): ReactElement | null {
  const { people } = data
  const inside = people.members.some((member) => member.userId === user.id && member.active)
  if (people.level !== 'owner' || inside) return null
  return (
    <div className="own-role">
      <p>{t('people_join_hint')}</p>
      {actions.editor === 'join' ? (
        <RoleForm
          t={t}
          locale={locale}
          formId={formIdOf('join')}
          people={people}
          initial={NO_CHOICE}
          partyOptional
          submit="people_join_open"
          submitting="people_join_pending"
          onSend={(choice) => actions.join(user.id, choice)}
          onCancel={() => {
            actions.close('join')
          }}
        />
      ) : (
        <ActionButton
          kind="secondary"
          id={openerId('join')}
          closedBy={blocked ? PAGE_BLOCKED : null}
          onPress={() => {
            actions.open('join')
          }}
        >
          {t('people_join_open')}
        </ActionButton>
      )}
    </div>
  )
}
