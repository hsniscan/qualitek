// Names of what can be opened on the people page of a project, and of the places focus goes to.
// One form is open at a time; closing it gives focus back to the button that opened it.

/** "back-": the form of someone who left; not the one of the same person as a member. */
export type Editor =
  'invite' | 'join' | 'party-new' | `party-${string}` | `member-${string}` | `back-${string}`

/** The form of a member, by whether they are active: two different forms. */
export const memberEditor = ({
  id,
  active,
}: {
  readonly id: string
  readonly active: boolean
}): Editor => (active ? `member-${id}` : `back-${id}`)

/**
 * The person whose form has gone from the page: the list was read again for something else, and
 * they have left the project, or come back, since the form was opened. Null while nothing is lost.
 */
export function lostPerson<Person extends { readonly id: string; readonly active: boolean }>(
  editor: Editor | null,
  members: readonly Person[],
): Person | null {
  return members.find(({ id, active }) => memberEditor({ id, active: !active }) === editor) ?? null
}

/** The id of the button that opens it. */
export const openerId = (editor: Editor): string => `open-${editor}`

/** What the ids inside its form start with; the row has ids of its own. */
export const formIdOf = (editor: Editor): string => `form-${editor}`

export const MEMBERS_HEADING = 'members-heading'
export const INVITATIONS_HEADING = 'invitations-heading'
export const PARTIES_HEADING = 'parties-heading'
export const INVITE_LINK_HEADING = 'invite-link-heading'
/** Why this project cannot be changed now: archived, or waiting for its packages. */
export const PAGE_BLOCKED = 'people-blocked'
