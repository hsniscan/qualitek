// The records of a project (decision 0019 §1). The gate asks for the right to read the type, the record
// functions leave out what of a record is closed to the person; nothing is decided here.
import type { Hono } from 'hono'
import type { AuthEnv } from '../auth/routes.ts'
import { createAtOnce } from '../projects/at-once.ts'
import { parseId } from '../projects/ids.ts'
import {
  projectRoute,
  replyNotFound,
  replyOk,
  type ProjectRouteDeps,
  type Validated,
} from '../projects/project-route.ts'
import type { RawParams } from '../projects/route-params.ts'
import { recordFunctions, type RecordFunctions } from './record-functions.ts'

/**
 * How many requests that read records one person has running at the same time. Six of each of four
 * people kept another company waiting for 700 ms, three of each for 135 (decision 0019 §1).
 */
export const READS_AT_ONCE = 3

interface OneRecord {
  readonly type: string
  readonly id: string
}

/** As the schema writes an id. What no definition can hold is no question about this one. */
const TYPE = /^[a-z][a-z0-9_]{0,63}$/

export function oneRecordParams({ path }: RawParams): Validated<OneRecord> {
  const [type, id] = [path['type'] ?? '', parseId(path['id'])]
  const isType = TYPE.test(type)
  if (isType && id !== null) return { ok: true, value: { type, id } }
  const wrong = [...(isType ? [] : ['type']), ...(id === null ? ['id'] : [])]
  return { ok: false, fields: wrong.map((field) => ({ field, rule: 'invalid' })) }
}

export function recordRoutes(app: Hono<AuthEnv>, scoped: ProjectRouteDeps): void {
  const deps = { ...scoped, records: recordFunctions }
  const reads = createAtOnce(READS_AT_ONCE)
  projectRoute<RecordFunctions, undefined, undefined, OneRecord, 'read'>(app, deps, {
    method: 'get',
    path: '/records/:type/:id',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: oneRecordParams,
    atOnce: reads,
    handler: async ({ records, grant, params }) => {
      const record = await records.one(grant, params.id)
      return record === null ? replyNotFound : replyOk(record)
    },
  })
}
