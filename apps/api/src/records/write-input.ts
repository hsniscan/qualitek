// What a request that writes records sends (decision 0019 §1). Only its frame is checked here: the
// values are the engine's, which knows the fields and says what is wrong with each.
import { parseId } from '../projects/ids.ts'
import type { Validated } from '../projects/project-route.ts'

/** Columns of one view, and the characters of one path; as in a list. */
const COLUMNS = { count: 200, length: 200 }

export interface NewRecordInput {
  readonly id: string
  readonly values: unknown
}

export interface CreateInput {
  readonly requestId: string
  /** On whose behalf the page sends it. */
  readonly person: string
  readonly records: readonly NewRecordInput[]
  /** What the answer shows of the records; null: every field. */
  readonly columns: readonly string[] | null
}

const invalid = (...fields: readonly string[]): Validated<never> => ({
  ok: false,
  fields: fields.map((field) => ({ field, rule: 'invalid' })),
})

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Undefined: they are not a list of paths. */
function columnsOf(raw: unknown): readonly string[] | null | undefined {
  if (raw === undefined || raw === null) return null
  if (!Array.isArray(raw) || raw.length > COLUMNS.count) return undefined
  const isPath = (one: unknown): one is string =>
    typeof one === 'string' && one.length <= COLUMNS.length
  return raw.every(isPath) ? raw : undefined
}

/** Null: a name nobody knows is in it, or something is missing. */
function recordOf(raw: unknown, names: readonly string[]): NewRecordInput | null {
  if (!isObject(raw) || !Object.keys(raw).every((name) => names.includes(name))) return null
  const id = parseId(raw['id'])
  return id !== null && isObject(raw['values']) ? { id, values: raw['values'] } : null
}

const FRAME = ['requestId', 'person', 'columns']

function frameOf(
  body: Readonly<Record<string, unknown>>,
  own: readonly string[],
  read: () => readonly (NewRecordInput | null)[] | null,
): Validated<CreateInput> {
  const [requestId, person] = [parseId(body['requestId']), parseId(body['person'])]
  const columns = columnsOf(body['columns'])
  // a name nobody knows is told as such; it may be anything, so it is not repeated
  const spare = Object.keys(body).some((name) => ![...FRAME, ...own].includes(name))
  const records = read()
  const good = records?.filter((record) => record !== null) ?? []
  const isWhole = records !== null && records.length > 0 && good.length === records.length
  if (requestId !== null && person !== null && columns !== undefined && isWhole && !spare)
    return { ok: true, value: { requestId, person, columns, records: good } }
  return invalid(
    ...(requestId === null ? ['requestId'] : []),
    ...(person === null ? ['person'] : []),
    ...(columns === undefined ? ['columns'] : []),
    ...(isWhole ? [] : [own[0] ?? '']),
    ...(spare ? ['?'] : []),
  )
}

/** `{ requestId, person, id, values, columns? }` */
export const validateCreate = (body: Readonly<Record<string, unknown>>): Validated<CreateInput> =>
  frameOf(body, ['values', 'id'], () => [
    recordOf({ id: body['id'], values: body['values'] }, ['id', 'values']),
  ])

/** `{ requestId, person, items: [{ op: 'create', id, values }], columns? }`; changing and deleting come with 5-4b. */
export const validateBatch = (body: Readonly<Record<string, unknown>>): Validated<CreateInput> =>
  frameOf(body, ['items'], () => {
    const items = body['items']
    if (!Array.isArray(items)) return null
    return items.map((item: unknown) =>
      isObject(item) && item['op'] === 'create' ? recordOf(item, ['op', 'id', 'values']) : null,
    )
  })
