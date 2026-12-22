// Places on the people page of a company account that focus goes to.

export const OWNERS_HEADING = 'owners-heading'
export const MEMBERS_HEADING = 'account-members-heading'
export const TRANSFER_CHOICE = 'owner-transfer-person'
export const TRANSFER_REMOVE = 'owner-transfer-remove'
/** Why nobody can be made an owner now: the company account is not active. */
export const ACCOUNT_BLOCKED = 'account-blocked'
/** Why the only owner cannot be taken away; under that owner's row. */
export const LAST_OWNER = 'last-owner'

/** The first button of a person's row. */
export const personButtonId = (userId: string): string => `person-${userId}-first`
