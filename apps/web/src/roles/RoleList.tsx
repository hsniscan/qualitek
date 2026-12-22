import type { ReactElement } from 'react'
import type { RoleDetails } from '../api/roles-client.ts'
import { StatusTag } from '../ui/parts.tsx'
import type { RolesViewProps } from './RolesView.tsx'
import { listItemId, NEW } from './use-roles-page.ts'

interface RoleListProps extends RolesViewProps {
  /** The role that is open, or NEW. */
  readonly open: string | null
}

/** The roles of the project with how many people have each; the one that is open is marked. */
export function RoleList(props: RoleListProps): ReactElement {
  const { t, data, names, page } = props
  const counts = ({ people }: RoleDetails): string | null =>
    people === null
      ? null
      : [
          t('roles_count_people', { n: people.active }),
          ...(people.invitations === 0
            ? []
            : [t('roles_count_invitations', { n: people.invitations })]),
        ].join(t('list_separator'))
  const isLocked = ({ refusal }: RoleDetails): boolean =>
    refusal === 'restricted_role' || refusal === 'own_role'
  const unsaved = <StatusTag tone="pending">{t('roles_tag_unsaved')}</StatusTag>
  return (
    <ul className="card role-items" aria-label={t('roles_list_label')}>
      {page.draft === null ? null : (
        <Item {...props} id={NEW} name={t('roles_new')} detail={null} tag={unsaved} />
      )}
      {data.roles.roles.map((role) => (
        <Item
          key={role.id}
          {...props}
          id={role.id}
          name={names.role(role.id)}
          detail={counts(role)}
          tag={
            page.hasEdit(role.id) ? (
              unsaved
            ) : isLocked(role) ? (
              <StatusTag tone="neutral">{t('roles_tag_locked')}</StatusTag>
            ) : null
          }
        />
      ))}
    </ul>
  )
}

interface ItemProps extends RoleListProps {
  readonly id: string
  readonly name: string
  readonly detail: string | null
  readonly tag: ReactElement | null
}

function Item({ page, open, id, name, detail, tag }: ItemProps): ReactElement {
  return (
    <li>
      <button
        type="button"
        id={listItemId(id)}
        className="role-item"
        aria-current={open === id ? 'true' : undefined}
        onClick={() => {
          page.select(id)
        }}
      >
        <span className="role-item-name">{name}</span>{' '}
        {detail === null ? null : <span className="role-item-detail">{detail}</span>} {tag}
      </button>
    </li>
  )
}
