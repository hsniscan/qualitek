import { useRef, type ReactElement } from 'react'
import type { ApiResult } from '../api/contract.ts'
import type { Party } from '../api/project-people-client.ts'
import { useRequestId } from '../projects/form-support.ts'
import { PlusIcon } from '../ui/icons.tsx'
import { RowList } from '../ui/rows.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'
import { formIdOf, openerId, PAGE_BLOCKED, PARTIES_HEADING } from './editor.ts'
import { PARTY_KIND_KEY } from './labels.ts'
import { ActionButton, Count, PersonRow } from './parts.tsx'
import { PartyForm } from './PartyForm.tsx'
import type { PartyValues } from './project-people-commands.ts'
import type { ProjectSectionProps } from './project-section.ts'

export interface PartiesSectionProps extends ProjectSectionProps {
  /** Nothing yet that keeps the package installation from being undone. */
  readonly first: boolean
}

/** Main contractor, subcontractors, client and inspection bodies of the project. */
export function PartiesSection(props: PartiesSectionProps): ReactElement {
  const { t, data, blocked, actions } = props
  const { parties } = data.people
  const headingRef = useRef<HTMLHeadingElement>(null)
  const adding = actions.editor === 'party-new'
  return (
    <SectionCard
      header="strip"
      headingId={PARTIES_HEADING}
      headingRef={headingRef}
      title={t('party_list_heading')}
      aside={<Count of={parties} />}
      action={
        adding ? null : (
          <ActionButton
            kind="secondary"
            id={openerId('party-new')}
            icon={<PlusIcon />}
            closedBy={blocked ? PAGE_BLOCKED : null}
            onPress={() => {
              actions.open('party-new')
            }}
          >
            {t('party_add')}
          </ActionButton>
        )
      }
    >
      {adding ? <NewParty {...props} /> : null}
      {parties.length === 0 ? (
        <p className="card-note">
          {t('party_list_empty')} {t('party_hint')}
        </p>
      ) : (
        <RowList>
          {parties.map((party) => (
            <PartyRow key={party.id} {...props} party={party} />
          ))}
        </RowList>
      )}
    </SectionCard>
  )
}

function NewParty({ t, first, actions }: PartiesSectionProps): ReactElement {
  // One id for every attempt at the same party; a new one once the name or kind changes.
  const requestId = useRequestId()
  const send = async (values: PartyValues): Promise<ApiResult<Party>> => {
    const result = await actions.addParty(requestId.current(), values)
    if (!result.ok && result.error.code === 'conflict') requestId.renew()
    return result
  }
  return (
    <div className="card-form">
      <PartyForm
        t={t}
        formId={formIdOf('party-new')}
        party={null}
        first={first}
        onEdited={requestId.renew}
        onSend={send}
        onCancel={() => {
          actions.close('party-new')
        }}
      />
    </div>
  )
}

function PartyRow({
  t,
  blocked,
  actions,
  party,
}: PartiesSectionProps & { readonly party: Party }): ReactElement {
  const editor = `party-${party.id}` as const
  const editing = actions.editor === editor
  const nameId = `${editor}-name`
  return (
    <PersonRow
      nameId={nameId}
      name={party.name}
      saved={actions.voice.said?.at === party.id ? t('people_saved') : null}
      facts={<span>{t(PARTY_KIND_KEY[party.kind])}</span>}
      actions={
        editing ? undefined : (
          <ActionButton
            kind="quiet"
            id={openerId(editor)}
            about={nameId}
            closedBy={blocked ? PAGE_BLOCKED : null}
            onPress={() => {
              actions.open(editor)
            }}
          >
            {t('party_change_open')}
          </ActionButton>
        )
      }
    >
      {editing ? (
        <PartyForm
          t={t}
          formId={formIdOf(editor)}
          party={party}
          first={false}
          onSend={(values) => actions.changeParty(party.id, values)}
          onCancel={() => {
            actions.close(editor)
          }}
        />
      ) : null}
    </PersonRow>
  )
}
