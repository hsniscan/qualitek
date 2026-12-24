/**
 * From the cells of a pasted row to the number they make (decision 0027 §2, §11). A link among them is looked up as
 * the text of a cell is (resolve.ts), but only with the right to read: whoever pastes changes no number.
 */
import type { JsonValue } from '@qualitek/definition'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { isSpelledLike } from '../model/alike.ts'
import type { AskedPart } from '../model/alike.ts'
import { foldKey } from '../model/fold.ts'
import { narrowedBy } from '../model/ground.ts'
import { BETWEEN, buildKey, escapedPart, keyPartsOf } from '../model/key.ts'
import type { KeySource } from '../model/key.ts'
import { cleanText } from '../model/text.ts'
import type { KeyPart, LinkField, RecordModel } from '../model/types.ts'
import type { RecordReader } from './load.ts'
import { partiesBy } from './parties.ts'
import { namedRecords } from './resolve.ts'
import type { NamedRecord } from './resolve.ts'
import { lookedFor } from './search-sql.ts'
import { partyOptions } from './write-options.ts'

/** Field of the key -> what stands in the cell; nothing for an empty one. */
export type Cells = ReadonlyMap<string, string>
export type Links = ReadonlyMap<string, NamedRecord>

export interface Matching {
  readonly tx: ScopedDb
  readonly reader: RecordReader
  readonly grant: RecordGrant<'read'>
  readonly model: RecordModel
}

/** As a text is written into a number (text.ts, checkText). */
export const cellText = (text: string): string => cleanText(text).replace(/ {2,}/gu, ' ')

/** The engine numbers a record itself, so such a number is never left out. */
export function isRequired({ fields }: RecordModel, { field }: KeyPart): boolean {
  const def = fields.get(field)
  return def?.required === true || def?.type === 'closed'
}

const linksOf = ({ model }: Matching): readonly LinkField[] =>
  model.key.flatMap(({ field }) => {
    const def = model.fields.get(field)
    return def?.type === 'link' ? [def] : []
  })

/** Rounds of the links of a key: what a link stands on is known before it is looked for. */
function inRounds(matching: Matching): readonly (readonly LinkField[])[] {
  const { reader, model } = matching
  const all = linksOf(matching)
  const waitsFor = new Map(
    all.map(({ path }) => {
      const by = narrowedBy(reader.models, model, path)?.by ?? []
      return [path, by.filter((name) => all.some((other) => other.path === name))]
    }),
  )
  const rounds: (readonly LinkField[])[] = []
  let left = all
  while (left.length > 0) {
    const open = left
    const next = open.filter(
      ({ path }) => !waitsFor.get(path)?.some((name) => open.some((one) => one.path === name)),
    )
    // two that wait for one another are looked for together
    const round = next.length > 0 ? next : open
    rounds.push(round)
    left = open.filter((one) => !round.includes(one))
  }
  return rounds
}

/** What each row says in the links of its number. */
export async function linksIn(
  matching: Matching,
  rows: readonly Cells[],
): Promise<readonly Links[]> {
  const { tx, reader, model, grant } = matching
  let known: readonly Links[] = rows.map(() => new Map())
  for (const round of inRounds(matching)) {
    const before = known
    const found = new Map<string, ReadonlyMap<number, NamedRecord>>()
    // one after the other: they share a connection
    for (const field of round) {
      const asked = rows.flatMap((cells, n) => {
        const text = cells.get(field.path)
        const links = [...(before[n] ?? [])].flatMap(([name, one]) =>
          'id' in one ? [[name, one.id] as const] : [],
        )
        return text === undefined ? [] : [{ n, text, with: Object.fromEntries(links) }]
      })
      const named = await namedRecords({ tx, reader }, { model, read: grant }, field, asked)
      found.set(field.path, new Map(asked.map(({ n }, i) => [n, named[i] ?? { missing: true }])))
    }
    known = before.map((links, n) => {
      const more = [...found].flatMap(([path, by]) => {
        const one = by.get(n)
        return one === undefined ? [] : [[path, one] as const]
      })
      return new Map([...links, ...more])
    })
  }
  return known
}

/** A company nobody has. */
const NO_PARTY = '?'
/** Name, as it is compared -> the keys of the companies called so. */
export type PartyKeys = ReadonlyMap<string, readonly string[]>

/**
 * Of all companies: one the person is not told of is found by its name as in a number they see. That there is one is
 * said by nothing but a record they see.
 */
export async function partyKeys({ tx, reader, model }: Matching): Promise<PartyKeys> {
  if (!model.key.some(({ as }) => as === 'party')) return new Map()
  const asks = { field: '', limit: Number.MAX_SAFE_INTEGER }
  const { options } = await partyOptions({ tx, reader, asks }, [])
  const ids = options.map(({ id }) => id)
  const parties = await partiesBy(tx, 'id', ids, reader.at)
  const keys = options.map(
    ({ id, label }) => [lookedFor(label), parties.get(id)?.key ?? ''] as const,
  )
  return new Map(
    [...Map.groupBy(keys, ([name]) => name)].map(([name, all]) => [
      name,
      all.map(([, key]) => key),
    ]),
  )
}

/** A number as it would be stored, folded; null: no record can have it. */
export interface AskedNumber {
  readonly key: string | null
  readonly parts: readonly AskedPart[]
}

const NUMBER = /^-?[0-9]{1,15}(\.[0-9]{1,15})?$/u
function valueOf({ fields }: RecordModel, field: string, text: string): JsonValue {
  return fields.get(field)?.type === 'number' && NUMBER.test(text) ? Number(text) : text
}

/** A link that was not found, as its key would be if it were called what stands in the cell. */
const typedKey = (text: string): string => text.split(BETWEEN).map(escapedPart).join('|')

/**
 * What a link gives without the record it stands on, which another cell of the row names as well. A key leaves out only
 * what is the same letter by letter; here the two cells may be spelled in two ways, or neither was found.
 */
function withoutHead(
  texts: readonly string[],
  head: readonly string[] | undefined,
): readonly string[] {
  const isHead =
    head !== undefined &&
    texts.length > head.length &&
    head.every((text, n) => isSpelledLike(text, texts[n] ?? ''))
  return isHead ? texts.slice(head.length) : texts
}

/** The number of a row; several when more than one company is called what stands in it. */
export function numbersOf(
  { model }: Matching,
  cells: Cells,
  links: Links,
  parties: PartyKeys,
): readonly AskedNumber[] {
  const named = model.key.filter(({ field, as }) => as === 'party' && cells.has(field))
  // one of each company, for each field that names one
  const choices = named.reduce<readonly ReadonlyMap<string, string>[]>(
    (all, { field }) => {
      const keys = parties.get(lookedFor(cells.get(field) ?? '')) ?? [NO_PARTY]
      return all.flatMap((choice) => keys.map((key) => new Map([...choice, [field, key]])))
    },
    [new Map()],
  )
  return choices.map((choice) => {
    const source: KeySource = {
      value: (field) => {
        const text = cells.get(field)
        if (text === undefined) return undefined
        return choice.get(field) ?? valueOf(model, field, text)
      },
      // the value of a company is its key here already
      partyKey: (key) => key,
      targetKey: (field) => {
        const text = cells.get(field)
        if (text === undefined) return null
        const link = links.get(field)
        // folded already here: the record a link stands on is left out of its key when both are the same letters
        return foldKey(link !== undefined && 'id' in link ? link.key : typedKey(text))
      },
    }
    const built = buildKey(model, source)
    const texts = keyPartsOf(model, source).map((all) => all.map(foldKey))
    const headOf = ({ repeats }: KeyPart): readonly string[] | undefined =>
      repeats === null ? undefined : texts[repeats]
    return {
      key: 'key' in built ? foldKey(built.key) : null,
      parts: model.key.map((part, n) => ({
        ...{ part, required: isRequired(model, part) },
        texts: cells.has(part.field) ? withoutHead(texts[n] ?? [], headOf(part)) : null,
        isText: ['text', 'closed', 'link'].includes(model.fields.get(part.field)?.type ?? ''),
      })),
    }
  })
}
