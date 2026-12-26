import type { PageAsked } from '../api/records-client.ts'
import type { DeletedAsked } from './bin-list.ts'

/**
 * The question for a page of the bin of a record type, those that were deleted last first. Not as one of the table
 * (`view`): a filter of it that goes by a link finds none of them, whose links have ended with them.
 */
export const binQuery = ({ until, ...page }: DeletedAsked): PageAsked => ({
  ...{ ...page, deleted: true, sort: [{ field: 'updated_at', desc: true }] },
  ...(until === undefined ? {} : { filter: { field: 'updated_at', lte: until } }),
})
