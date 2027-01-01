/**
 * What a request writes into one record, checked and in the form it is stored in (decision 0019 §2). Pure: the caller
 * gives the record as it is, read under its lock. The rights of the person on this record come after it and are asked
 * with `asked` (checkCreate, checkUpdate): nothing says that a value is the one that stands there already. What comes
 * out is open (`OpenWrite`): a value to write only comes from `settleWrite`, with every question answered.
 */
import type { JsonObject } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import type { Changes } from '../../access/changes.ts'
import type { Clock } from './clock.ts'
import { dataAfter } from './data.ts'
import { errorAt, refusal } from './errors.ts'
import type { Problem, WriteRefused } from './errors.ts'
import { rowId } from './ids.ts'
import { checkLinks } from './links.ts'
import type { CheckedLinks, VisibleLinks } from './links.ts'
import { missingField } from './parts.ts'
import type { Missing } from './parts.ts'
import type { Question } from './questions.ts'
import { namedFields, readSections } from './sections.ts'
import type { Json, Section } from './sections.ts'
import { OpenWrite, writtenPlaces } from './settle.ts'
import { sizeOf } from './size.ts'
import { checkTable, tablePaths } from './tables.ts'
import type { AllRows, CheckedTable } from './tables.ts'
import { hasTextAt, readTexts, settleTexts } from './text-plan.ts'
import type { Texts } from './text-plan.ts'
import { textsOf } from './texts.ts'
import type { LinkField, RecordModel, TableField } from './types.ts'

/** A record as it stands. Of each link and table field the request names there must be an entry, also an empty one. */
export interface RecordNow {
  readonly data: JsonObject
  /** By field, only the links the person sees: another one is answered like one that is not there. */
  readonly visibleLinks: Readonly<Record<string, VisibleLinks>>
  /** By field, every row: a row that is left out here would be taken for a new one. */
  readonly allRows: Readonly<Record<string, AllRows>>
}

export interface WriteRequest {
  readonly model: RecordModel
  readonly id: string
  /** `values` of a new record, `changes` of one that is there; from outside. */
  readonly raw: unknown
  /**
   * Texts that do not fit their fields, by path (decision 0034 §4a). Only an import has any: whatever else reads a
   * request does not take them from it, and in `raw` they are a field nobody knows.
   */
  readonly texts?: Readonly<Record<string, string>> | undefined
  /** An upload writes: PartsPlace.loads. Nobody else says so. */
  readonly loads?: boolean
  /**
   * Fields whose number this upload brings although the program gives it (decision 0034 §3); of a new record only, which
   * is not written without it.
   */
  readonly gives?: ReadonlySet<string> | undefined
  /** Null: the record is new. */
  readonly now: RecordNow | null
  /** Whether the person sees a field, by its path; one that is not seen is answered like one that is not there. */
  readonly sees: (path: string) => boolean
  /** What a condition calls today, in the zone of the project. */
  readonly clock: Clock
}

export type CheckedWrite = { readonly ok: true; readonly open: OpenWrite } | WriteRefused

interface Containers {
  readonly links: readonly (readonly [string, LinkField, CheckedLinks])[]
  readonly tables: readonly (readonly [string, TableField, CheckedTable])[]
}

/** What stands in a field; that it was not read is a mistake of the server and must not look like "nothing there". */
function standing<T>(
  from: Readonly<Record<string, T>> | undefined,
  name: string,
  model: RecordModel,
): T | null {
  if (from === undefined) return null
  const own = Object.hasOwn(from, name) ? from[name] : undefined
  if (own === undefined)
    throw new Error(`records: '${model.id}.${name}' of the record is not given`)
  return own
}

function readContainers(request: WriteRequest, raw: Json): Containers {
  const { model, sees, now } = request
  const self = rowId(request.id) ?? request.id
  return {
    links: namedFields(request, raw, 'link').map(([name, field, value]) => {
      const there = standing(now?.visibleLinks, name, model)
      return [name, field, checkLinks({ field, self, sees, now: there }, value)] as const
    }),
    tables: namedFields(request, raw, 'table').map(([name, field, value]) => {
      const there = standing(now?.allRows, name, model)
      return [name, field, checkTable({ field, sees, now: there }, value)] as const
    }),
  }
}

/** Required links and tables a new record is not given. One the person does not see counts as not named. */
function notNamed({ model, now, sees }: WriteRequest, raw: Json): readonly Missing[] {
  if (now !== null) return []
  return [...model.fields].flatMap(([name, field]) => {
    const isNamed = Object.hasOwn(raw, name) && sees(field.path)
    const isContainer = field.type === 'link' || field.type === 'table'
    return isContainer && field.required && !isNamed ? [missingField(field, {}, sees)] : []
  })
}

/** Path in a role's list -> what is written there; one value stands for a path several items write. */
function askedOf(
  sections: readonly Section[],
  { links, tables }: Containers,
  texts: readonly (readonly [string, string])[],
): Changes {
  const parts: readonly (readonly [string, unknown])[] = sections.flatMap(
    ({ fields, parts: { written } }) =>
      Object.entries(written).map(
        ([name, value]) => [fields.get(name)?.path ?? name, value] as const,
      ),
  )
  const linked = links.map(([name, , { change }]) => [name, change] as const)
  const cells = tables.flatMap(([, field, { change }]) =>
    change === null ? [] : tablePaths(field, change).map((path) => [path, change] as const),
  )
  return Object.fromEntries<unknown>([...texts, ...parts, ...linked, ...cells])
}

const changesOf = <T>(
  all: readonly (readonly [string, unknown, { readonly change: T | null }])[],
): ReadonlyMap<string, T> =>
  new Map(all.flatMap(([name, , { change }]) => (change === null ? [] : [[name, change] as const])))

/** No default where a text will stand: a rate that could not be read would count as the default. */
const withoutPresets = (sections: readonly Section[], texts: Texts): readonly Section[] =>
  sections.map((section) => {
    const { item, parts } = section
    const filled = Object.entries(parts.filled).filter(
      ([name]) => !Object.hasOwn(texts, item === null ? name : `${item}.${name}`),
    )
    return { ...section, parts: { ...parts, filled: Object.fromEntries(filled) } }
  })

/** Everything that is wrong before a question is answered: what is refused, and what is missing for sure. */
export function checkWrite(request: WriteRequest): CheckedWrite {
  const { model, now, raw, clock } = request
  if (!model.ready) throw new Error(`records: '${model.id}' cannot be written by this definition`)
  const count = sizeOf(raw)
  if (count === null) return refusal([errorAt({ path: '' }, 'too_many')])
  if (!isObject(raw)) return refusal([errorAt({ path: '' }, 'wrong_type')])
  const read = readSections(request, raw)
  const brought = readTexts(request)
  const sections = withoutPresets(read.sections, brought.texts)
  const problems = [...read.problems, ...brought.problems]
  const containers = readContainers(request, raw)
  const parts = [
    ...sections.map((section) => section.parts),
    ...[...containers.links, ...containers.tables].map(([, , part]) => part),
  ]
  const before = now?.data ?? {}
  const after = dataAfter(before, sections)
  const links = changesOf(containers.links)
  // whether a link the person does not see stands there is only known when the links are read (settleWrite)
  const texts = settleTexts({
    ...{ model, after, links, wanted: brought.texts, holdsLink: () => false },
    said: writtenPlaces(sections),
  })
  // as long as a text stands there, a required field is not empty
  const isEmpty = ({ place }: Missing): boolean => !hasTextAt(textsOf(texts.after), place)
  const questions: readonly Question[] = parts
    .flatMap((part) => part.questions)
    .map((question) => ({ ...question, missing: question.missing.filter(isEmpty) }))
  const open = new OpenWrite({
    ...{ model, clock, before, questions, sections, wanted: brought.texts },
    ...{ after, count: count + brought.paths.length },
    ...{ isNew: now === null, asked: askedOf(sections, containers, brought.paths) },
    ...{ links, tables: changesOf(containers.tables) },
    missing: [...parts.flatMap((part) => part.missing), ...notNamed(request, raw)].filter(isEmpty),
    wrong: problems,
    brokenLinks: containers.links.flatMap(([name, , { change }]) =>
      change === null ? [name] : [],
    ),
  })
  const all: readonly Problem[] = [
    ...problems,
    ...[...containers.links, ...containers.tables].flatMap(([, , part]) => part.problems),
    ...open.missingNow(),
  ]
  return all.length > 0 ? refusal(all) : { ok: true, open }
}
