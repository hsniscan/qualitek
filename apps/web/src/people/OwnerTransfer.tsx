import { useState, type ReactElement } from 'react'
import type { AccountPerson } from '../api/account-people-client.ts'
import type { Translate } from '../messages.ts'
import { SectionCard } from '../ui/SectionCard.tsx'
import type { PeopleGroups } from './account-facts.ts'
import { ACCOUNT_BLOCKED, TRANSFER_CHOICE, TRANSFER_REMOVE } from './account-ids.ts'
import { ActionButton } from './parts.tsx'
import type { AccountPeopleActions } from './use-account-people-actions.ts'

export interface OwnerTransferProps {
  readonly t: Translate
  readonly groups: PeopleGroups
  /** The person signed in, as one of the owners. */
  readonly own: AccountPerson
  readonly blocked: boolean
  readonly actions: AccountPeopleActions
}

const ERROR_ID = `${TRANSFER_CHOICE}-error`
const ALONE_ID = `${TRANSFER_REMOVE}-alone`

/**
 * Handing the company account over: first the new owner, then one's own ownership (decision 0013,
 * section 8). Between the two there are two owners, never none.
 */
export function OwnerTransfer(props: OwnerTransferProps): ReactElement {
  const { t, groups, own, blocked, actions } = props
  const [chosen, setChosen] = useState('')
  const [missing, setMissing] = useState(false)
  const candidate = groups.members.find(({ userId }) => userId === chosen)
  const others = groups.owners.filter(({ userId }) => userId !== own.userId)
  return (
    <SectionCard headingId="owner-transfer-heading" title={t('account_owner_transfer_heading')}>
      <p className="muted">{t('account_owner_transfer_hint')}</p>
      <div className="transfer-step">
        {groups.members.length === 0 ? (
          <p>{t('account_owner_transfer_step_add')}</p>
        ) : (
          <label htmlFor={TRANSFER_CHOICE}>{t('account_owner_transfer_step_add')}</label>
        )}
        {others.length === 0 ? null : (
          <p className="muted">
            {t('account_people_owners_heading')}:{' '}
            {others.map(({ displayName }) => displayName).join(t('list_separator'))}
          </p>
        )}
        {groups.members.length === 0 ? (
          <p className="muted">{t('account_owner_add_hint')}</p>
        ) : (
          <div className="transfer-choice">
            <div className="input-row">
              <select
                id={TRANSFER_CHOICE}
                value={candidate === undefined ? '' : chosen}
                aria-invalid={missing}
                aria-describedby={missing ? ERROR_ID : undefined}
                onChange={(event) => {
                  setChosen(event.target.value)
                  setMissing(false)
                }}
              >
                <option value="">{t('account_owner_transfer_choose')}</option>
                {groups.members.map(({ userId, displayName, email }) => (
                  <option key={userId} value={userId}>
                    {`${displayName} (${email})`}
                  </option>
                ))}
              </select>
            </div>
            <ActionButton
              kind="secondary"
              closedBy={blocked ? ACCOUNT_BLOCKED : null}
              onPress={() => {
                if (candidate === undefined) {
                  setMissing(true)
                  actions.voice.focusOn(TRANSFER_CHOICE)
                } else actions.ask({ kind: 'addOwner', person: candidate, transfer: true })
              }}
            >
              {t('account_owner_add_open')}
            </ActionButton>
            {missing ? (
              <p id={ERROR_ID} className="field-error">
                {t('account_owner_transfer_choose')}
              </p>
            ) : null}
          </div>
        )}
      </div>
      <div className="transfer-step">
        <p id="transfer-step-remove">{t('account_owner_transfer_step_remove')}</p>
        <ActionButton
          kind="secondary"
          id={TRANSFER_REMOVE}
          about="transfer-step-remove"
          closedBy={others.length === 0 ? ALONE_ID : null}
          onPress={() => {
            actions.ask({ kind: 'removeOwner', person: own })
          }}
        >
          {t('account_owner_remove_open')}
        </ActionButton>
        {others.length === 0 ? (
          <p id={ALONE_ID} className="transfer-note">
            {t('error_last_owner')}
          </p>
        ) : null}
      </div>
    </SectionCard>
  )
}
