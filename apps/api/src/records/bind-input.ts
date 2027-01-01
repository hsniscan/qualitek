// What is sent to link the texts of a group on many records at once (decision 0034 §4a). Only the form is checked here;
// whether the field is there, and may be written, the engine says.
import { isPlaceText, LIMITS } from '@qualitek/engine'
import type { BindAsked, RecordToBind, TextsToBind } from '@qualitek/engine'
import { parseId } from '../projects/ids.ts'
import type { Validated } from '../projects/project-route.ts'
import { versionOf } from './write-input.ts'

type Body = Readonly<Record<string, unknown>>
export type CheckInput = Omit<BindAsked, 'type'>
export type BindInput = Omit<TextsToBind, 'type'>

/** Of one part; the page sends the records part by part. */
export const BIND_ITEMS = LIMITS.batch.records

const isShort = (raw: unknown, most: number): raw is string =>
  // the database takes no text with a zero in it
  typeof raw === 'string' && raw.length > 0 && raw.length <= most && !raw.includes('\0')

/** The fields that say which group is meant; `party` is never left out. */
function groupOf(body: Body): {
  readonly group: Pick<BindAsked, 'path' | 'text' | 'party'> | null
  readonly wrong: readonly string[]
} {
  const { path, text } = body
  const party = body['party'] === null ? null : (parseId(body['party']) ?? undefined)
  const isPath = isShort(path, LIMITS.path)
  const isText = isShort(text, LIMITS.unfit)
  const wrong = [
    ...(isPath ? [] : ['path']),
    ...(isText ? [] : ['text']),
    ...(party === undefined ? ['party'] : []),
  ]
  return { group: isPath && isText && party !== undefined ? { path, text, party } : null, wrong }
}

const invalid = (
  body: Body,
  known: readonly string[],
  wrong: readonly string[],
): Validated<never> => ({
  ok: false,
  fields: [
    ...wrong,
    // a name nobody knows may be anything, so it is not repeated
    ...(hasOnly(body, known) ? [] : ['?']),
  ].map((field) => ({ field, rule: 'invalid' })),
})
const hasOnly = (body: object, known: readonly string[]): boolean =>
  Object.keys(body).every((name) => known.includes(name))

const GROUP = ['path', 'text', 'party']

/** `{ path, text, party, target? }` */
export function validateBindCheck(body: Body): Validated<CheckInput> {
  const known = [...GROUP, 'target']
  const { group, wrong } = groupOf(body)
  const isAsked = Object.hasOwn(body, 'target')
  const target = parseId(body['target'])
  const isWrong = isAsked && target === null
  if (group === null || isWrong || !hasOnly(body, known))
    return invalid(body, known, [...wrong, ...(isWrong ? ['target'] : [])])
  return { ok: true, value: { ...group, ...(target === null ? {} : { target }) } }
}

function recordOf(raw: unknown): RecordToBind | null {
  if (typeof raw !== 'object' || raw === null || !hasOnly(raw, ['id', 'version'])) return null
  const { id, version } = raw as Body
  const [known, seen] = [parseId(id), versionOf(version)]
  return known === null || seen === null ? null : { id: known, version: seen }
}

/** Null: one of them is none, there are too many or none, or one is there twice. */
function itemsOf(raw: unknown): readonly RecordToBind[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > BIND_ITEMS) return null
  const items = raw.map(recordOf).filter((item) => item !== null)
  return new Set(items.map(({ id }) => id)).size === raw.length ? items : null
}

/** A numbered place says what it was called when the person agreed: another name would be another place. */
const isNumbered = (path: unknown): boolean => typeof path === 'string' && path.endsWith(']')

/** `{ requestId, person, path, text, party, name?, drops?, target: { id, version }, items: [{ id, version }] }` */
export function validateBind(body: Body): Validated<BindInput> {
  const known = [...GROUP, 'requestId', 'person', 'name', 'drops', 'target', 'items']
  const { group, wrong } = groupOf(body)
  const [requestId, person] = [parseId(body['requestId']), parseId(body['person'])]
  const [target, items, { name }] = [recordOf(body['target']), itemsOf(body['items']), body]
  const { drops } = body
  const isAgreed = drops === undefined || isShort(drops, LIMITS.unfit)
  const isNamed = isNumbered(body['path']) ? isPlaceText(name) : !Object.hasOwn(body, 'name')
  if (group !== null && requestId !== null && person !== null && target !== null && items !== null)
    if (isNamed && isAgreed && hasOnly(body, known))
      return {
        ok: true,
        value: {
          ...{ ...group, requestId, person, target, items },
          ...(isPlaceText(name) ? { name } : {}),
          ...(drops === undefined ? {} : { drops }),
        },
      }
  return invalid(body, known, [
    ...(requestId === null ? ['requestId'] : []),
    ...(person === null ? ['person'] : []),
    ...wrong,
    ...(isNamed ? [] : ['name']),
    ...(isAgreed ? [] : ['drops']),
    ...(target === null ? ['target'] : []),
    ...(items === null ? ['items'] : []),
  ])
}
