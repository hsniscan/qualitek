// What the record functions refuse and the answer it gets: the one table of it (decision 0019 §1, the
// pattern of decision 0013). A code that is not here does not compile. Those of writing come with 5-4a.
import type { ListRefused, OptionsRefused } from '@qualitek/engine'
import type { ProjectErrorReply } from '../projects/project-route.ts'

type Refused = ListRefused | OptionsRefused
export type RecordRefusal = Refused['code']

export const REFUSED: Readonly<Record<RecordRefusal, ProjectErrorReply['status']>> = {
  not_found: 404,
  unknown_field: 400,
  not_sortable: 400,
  not_filterable: 400,
  field_read_only: 403,
  forbidden: 403,
  names_several: 409,
  invalid_filter: 400,
  unknown_filter: 400,
  time_zone_unknown: 409,
}

/** The path only where the engine gave one: a field that is closed to the person has none. */
export const replyRefused = ({ code, path }: Refused): ProjectErrorReply => ({
  ok: false,
  status: REFUSED[code],
  code,
  ...(path === undefined ? {} : { details: { path } }),
})
