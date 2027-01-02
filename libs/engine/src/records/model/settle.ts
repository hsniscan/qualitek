/**
 * From a checked request to values that may be written (decision 0019 §2, "Yazıcıya kalan"). An `OpenWrite` shows what
 * the rights, the database and the plan of the links need to know; it has no `data`. A `SettledWrite` is made only here,
 * so a writer that takes one cannot be given a request with a question left.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get, obj } from '@qualitek/definition/json'
import type { Changes } from '../../access/changes.ts'
import type { CreateCheck } from '../../access/create.ts'
import type { WriteCheck } from '../../access/write.ts'
import type { Clock } from './clock.ts'
import { changedKeys } from './data.ts'
import { errorAt, refusal } from './errors.ts'
import type { Place, Problem, WriteRefused } from './errors.ts'
import { evaluate } from './evaluate.ts'
import type { LinkChange } from './links.ts'
import type { Missing } from './parts.ts'
import type { Question } from './questions.ts'
import { recordReader } from './reader.ts'
import type { Section } from './sections.ts'
import type { TableChange } from './tables.ts'
import { linksGiven, settleTexts } from './text-plan.ts'
import type { HoldsLink, Texts } from './text-plan.ts'
import type { RecordModel } from './types.ts'
import { sameValue } from './values.ts'

interface Checked {
  readonly model: RecordModel
  readonly clock: Clock
  readonly isNew: boolean
  readonly before: JsonObject
  /** `data` as the request and the defaults leave it. */
  readonly after: JsonObject
  readonly sections: readonly Section[]
  readonly links: ReadonlyMap<string, LinkChange>
  readonly tables: ReadonlyMap<string, TableChange>
  readonly asked: Changes
  /** Texts that do not fit their fields, which an import leaves there. */
  readonly wanted: Texts
  readonly questions: readonly Question[]
  readonly missing: readonly Missing[]
  readonly count: number
  readonly wrong: readonly Problem[]
  readonly brokenLinks: readonly string[]
}

type Data = Readonly<Record<string, JsonValue | null>>

const placesIn = ({ fields, item }: Section, values: Data): readonly Place[] =>
  Object.keys(values).map((name) => ({
    path: fields.get(name)?.path ?? name,
    ...(item === null ? {} : { item }),
  }))

export const writtenPlaces = (sections: readonly Section[]): readonly Place[] =>
  sections.flatMap((section) => placesIn(section, section.parts.written))

/** The party field when a new record has nothing in it: the rights may still fill it in. */
const awaitedOf = ({ model, isNew, after }: Checked): string | null =>
  isNew && model.partyField !== null && !Object.hasOwn(after, model.partyField)
    ? model.partyField
    : null

/** Which of the fields without a value are asked for on this record; not when that cannot be told. */
function askedFor(
  checked: Checked,
  missing: readonly Missing[],
  awaited: string | null,
): readonly Missing[] {
  const { model, clock, isNew, after, links, wrong, brokenLinks } = checked
  const broken = brokenLinks.map((name) => [name, null] as const)
  const all = new Map<string, LinkChange | null>([...links, ...broken])
  const reader = recordReader({ model, data: after, links: all, isNew, wrong, awaited })
  return missing.filter(
    ({ when, place }) =>
      when === null || evaluate(when, { read: reader(place.item ?? null), clock }) === true,
  )
}

const required = (missing: readonly Missing[]): readonly Problem[] =>
  missing.flatMap(({ place, isFile, unseen }) =>
    isFile ? [] : [{ ...errorAt(place, 'required'), ...(unseen ? { unseen } : {}) }],
  )

/** Nothing else is a yes: a promise of one, slipped past the types, would let everything through. */
const isYes = (answer: unknown): boolean => answer === true

/** Yes or no, by the kind of the question: one that is forgotten does not compile. The errors of a "no" are its own. */
export type Answers = {
  readonly [K in Question['of']]: (question: Extract<Question, { readonly of: K }>) => boolean
}

export interface WriteAnswers {
  /** What checkCreate or checkUpdate said, as it is: whoever was refused cannot go on. */
  readonly rights: Extract<CreateCheck | WriteCheck, { readonly ok: true }>
  readonly answers: Answers
  /** Of a record that is there: every link it will have, those the person does not see too. */
  readonly holdsLink?: HoldsLink
}

/** One plain value of a request. */
export interface GivenValue {
  /** As in a role's field list: `group.field`. */
  readonly path: string
  /** As the columns of an upload name it: `item.field`. */
  readonly place: string
  /** As it is kept; null: nothing. */
  readonly stands: JsonValue | null
  /** Null: the place is to be emptied. */
  readonly value: JsonValue | null
  /** Of an upload: the person deleted it in the file. Without it an empty one says nothing (decision 0035 §6). */
  readonly isCleared?: true
}

export class OpenWrite {
  readonly #checked: Checked
  /** What the request names, by path, for the rights: a default is not among them. */
  readonly asked: Changes
  /** What must be answered before anything is written. */
  readonly questions: readonly Question[]
  readonly links: ReadonlyMap<string, LinkChange>
  readonly tables: ReadonlyMap<string, TableChange>
  /** Values the request carries, for the limit of a request with many records. */
  readonly count: number

  constructor(checked: Checked) {
    this.#checked = checked
    this.asked = checked.asked
    this.questions = checked.questions
    this.links = checked.links
    this.tables = checked.tables
    this.count = checked.count
  }

  /** What the request says of plain fields and of those of groups, beside what stands there. */
  get given(): readonly GivenValue[] {
    const { sections, before } = this.#checked
    return sections.flatMap(({ group, item, fields, parts: { written } }) => {
      const now = group === null || item === null ? before : obj(get(obj(get(before, group)), item))
      return Object.entries(written).map(([name, value]) => ({
        path: fields.get(name)?.path ?? name,
        place: item === null ? name : `${item}.${name}`,
        ...{ stands: get(now, name) ?? null, value },
      }))
    })
  }

  /** The paths of plain fields and of groups where a value stands and the request says another one, or none. */
  get replaced(): readonly string[] {
    return this.given.flatMap(({ path, stands, value }) =>
      stands === null || sameValue(stands, value ?? undefined) ? [] : [path],
    )
  }

  /** Required fields that are missing whatever the answers are. */
  missingNow(): readonly Problem[] {
    const awaited = awaitedOf(this.#checked)
    const own = this.#checked.missing.filter(({ place }) => place.path !== awaited)
    return required(askedFor(this.#checked, own, awaited))
  }

  settled({ rights, answers, holdsLink }: WriteAnswers): Settled {
    const owner = 'owner' in rights ? rights.owner : null
    // the function of a kind takes the questions of that kind, which the compiler does not see through the name
    const holds = (question: Question): unknown =>
      (answers[question.of] as (question: Question) => unknown)(question)
    const awaited = awaitedOf(this.#checked)
    const party = owner === null || awaited === null ? {} : { [awaited]: owner }
    const checked = { ...this.#checked, after: { ...this.#checked.after, ...party } }
    const isThere = ({ place }: Missing): boolean => Object.hasOwn(party, place.path)
    const missing = checked.missing.filter((one) => !isThere(one))
    const no = checked.questions.filter((question) => !isYes(holds(question)))
    const problems = [
      ...no.flatMap(({ place, code }) => (code === null ? [] : [errorAt(place, code)])),
      ...required(askedFor(checked, [...missing, ...no.flatMap((q) => q.missing)], null)),
    ]
    if (problems.length > 0) return refusal(problems)
    const files = askedFor(checked, missing, null).filter(({ isFile }) => isFile)
    const { model, sections, links, wanted } = checked
    const texts = settleTexts({
      ...{ model, after: checked.after, links, wanted, said: writtenPlaces(sections) },
      holdsLink: holdsLink ?? linksGiven(links),
    })
    return {
      ok: true,
      write: new SettledWrite({
        data: changedKeys(checked.before, texts.after),
        keptFrom: texts.kept,
        filled: [
          ...checked.sections.flatMap((section) => placesIn(section, section.parts.filled)),
          ...Object.keys(party).map((path) => ({ path })),
        ],
        said: writtenPlaces(checked.sections),
        links: checked.links,
        tables: checked.tables,
        missingFiles: checked.isNew
          ? files.flatMap(({ place, unseen }) => (unseen ? [] : [place.path]))
          : [],
      }),
    }
  }
}

interface Written {
  /** The keys of `data` that change, a group as a whole; null: the key goes. */
  readonly data: Data
  /** Of the values in `data`, those the engine wrote: defaults, and the party of the person. */
  readonly filled: readonly Place[]
  /** The fields the request names, also those it leaves as they are or empty. */
  readonly said: readonly Place[]
  readonly links: ReadonlyMap<string, LinkChange>
  readonly tables: ReadonlyMap<string, TableChange>
  /** Required files a new record does not have: a warning, not an error, until files can be sent (5-7). */
  readonly missingFiles: readonly string[]
  /** Paths of texts that were not written: a value stands there, or a link the person may not see. */
  readonly keptFrom?: readonly string[]
}

export class SettledWrite implements Written {
  /** Private, so that an object that only looks like one is not taken for it. */
  readonly #data: Data
  readonly filled: readonly Place[]
  readonly said: readonly Place[]
  readonly links: ReadonlyMap<string, LinkChange>
  readonly tables: ReadonlyMap<string, TableChange>
  readonly missingFiles: readonly string[]
  readonly keptFrom: readonly string[]

  constructor({ data, filled, said, links, tables, missingFiles, keptFrom = [] }: Written) {
    this.#data = data
    this.filled = filled
    this.said = said
    this.links = links
    this.tables = tables
    this.missingFiles = missingFiles
    this.keptFrom = keptFrom
  }

  get data(): Data {
    return this.#data
  }

  /** The same write with what the engine adds to it (fill-records.ts): `after` as it leaves `data`, `places` of its own. */
  alsoFilled(before: JsonObject, after: JsonObject, places: readonly Place[]): SettledWrite {
    const { said, links, tables, missingFiles, keptFrom } = this
    const filled = [...this.filled, ...places]
    const data = changedKeys(before, after)
    return new SettledWrite({ data, filled, said, links, tables, missingFiles, keptFrom })
  }
}

export type Settled = { readonly ok: true; readonly write: SettledWrite } | WriteRefused

export const settleWrite = (open: OpenWrite, answers: WriteAnswers): Settled =>
  open.settled(answers)
