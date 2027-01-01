/**
 * Before a text that fits no record is linked on many records at once (decision 0034 §4a, the third way): which records
 * it may mean, and on which records it stands. Only reads; who links is bind-texts.ts. A field or a record that is
 * closed to the person has the answer of one that is not there.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { Writer } from '../../access/cell-write.ts'
import type { Described } from '../../access/describe.ts'
import { opensForText } from '../../access/opening.ts'
import type { OpensForText } from '../../access/opening.ts'
import { MOST_UNDONE } from '../../access/operation-list.ts'
import type { RowValues } from '../../access/project.ts'
import { queryPath } from '../../access/query.ts'
import { rowFilter } from '../../access/row-filter.ts'
import { ALWAYS, both, NEVER } from '../../access/sql-parts.ts'
import type { Condition } from '../../access/sql-parts.ts'
import type { Named } from '../../access/told.ts'
import { joinedParts, listedParts, maySayMore } from '../model/cell-parts.ts'
import { LIMITS } from '../model/limits.ts'
import { ownField } from '../model/paths.ts'
import { isOpenList, textPlace } from '../model/texts.ts'
import type { LinkField } from '../model/types.ts'
import { recordsCalled } from './called.ts'
import { recordOptions } from './field-options.ts'
import type { OptionsRefused } from './field-options.ts'
import { listFields } from './list-fields.ts'
import type { RecordReader } from './load.ts'
import { partiesBy } from './parties.ts'
import { partsLeft } from './text-left.ts'
import { askedPaths, isFirmShown } from './texts.ts'
import { described, writtenField } from './write-options.ts'

/** How many records are linked as one operation: one that wrote more could not be undone. */
export const MOST_BOUND = MOST_UNDONE
/** How many candidates are given. */
export const CANDIDATES = 20

/** A group of texts.ts, as the page sends it back. */
export interface TextAskedAbout {
  readonly type: string
  /** As `$text` has it: `crew[1]` is one place of `crew`. */
  readonly path: string
  readonly text: string
  /** Whose the records are; null: nobody's. Of a person who does not see that it says nothing. */
  readonly party: string | null
}

export interface BindAsked extends TextAskedAbout {
  /** A record the person has looked for, in the place of those that are called so. */
  readonly target?: string | undefined
}

export interface BindCandidate {
  readonly id: string
  readonly version: number
  readonly label: string
  /** Null: it is nobody's, or the person does not see whose it is. */
  readonly party: Named | null
  /** It belongs to another company than the records do, and the person sees both. It may be linked all the same. */
  readonly otherParty: boolean
  /**
   * What the text says besides this record, and would be gone with the link: it is linked only once the person has agreed
   * to that (`TextsToBind.drops`). Not there: nothing.
   */
  readonly leaves?: readonly string[]
  /** As in FieldOption. */
  readonly values?: RowValues
}

export interface RecordToBind {
  readonly id: string
  readonly version: number
}

export interface BindChecked {
  readonly ok: true
  /** Those of the company of the records first, then by their numbers. */
  readonly candidates: readonly BindCandidate[]
  readonly more: boolean
  /** What `values` of the candidates holds. */
  readonly describe?: Described
  /** On how many records the person sees the text. */
  readonly seen: number
  /** On how many of them they may write the field. */
  readonly total: number
  /** Those, at most MOST_BOUND. */
  readonly items: readonly RecordToBind[]
  /**
   * The record the text names can be opened by this person, with this. Left out when it cannot. It follows from their
   * rights alone and says nothing of what is there.
   */
  readonly opens?: OpensForText
}

/** Where a text stands that may be linked. */
export interface BindPlace {
  readonly ok: true
  readonly writer: Writer
  readonly field: LinkField
  /** Null: the field holds one link, or is a list without places. */
  readonly slot: number | null
  /** As in the question; null as well where the person does not see whose the records are. */
  readonly party: string | null
  /** The records with the text, among those of the person. */
  readonly holds: (row: 'r') => Condition
}

/** Where it is, and whether this person may link it there, whatever the text names (`placeToBind`). */
export function bindPlace(
  reader: RecordReader,
  { type, path, text, party }: TextAskedAbout,
): BindPlace | OptionsRefused {
  const unknown = { ok: false, code: 'unknown_field' } as const
  const [read, model] = [reader.access.record(type, 'read'), reader.models.types.get(type)]
  if (read === null || model === undefined || path.length > LIMITS.path) return unknown
  const fields = listFields(reader, read)
  const paths = askedPaths(model, fields)
  const [field = ''] = path.split('[')
  const isAsked = paths.includes(path) || paths.includes(field)
  if (!isAsked || textPlace(model, path) === null) return unknown
  const written = writtenField(reader, read, path)
  if (!written.ok) return written
  if (written.field.type !== 'link') return unknown
  const isDivided = isFirmShown(model, fields)
  const isTheirs = (row: 'r'): Condition =>
    isDivided
      ? sql<boolean>`${sql.ref(`${row}.party_id`)} is not distinct from ${party}::uuid`
      : ALWAYS
  return {
    ...{ ok: true, writer: written.writer, field: written.field },
    slot: ownField(model, path)?.index ?? null,
    party: isDivided ? party : null,
    holds: (row) =>
      both(
        isTheirs(row),
        sql<boolean>`coalesce(${sql.ref(`${row}.data`)} -> '$text' ->> ${path} = ${text}, false)`,
      ),
  }
}

/**
 * Whether one record is no answer to the text. At `;`, `,` and the end of a line there are always several; `/`, `+` and
 * `&` may stand in one number ("T-1/2026"), so there it names several only when two of its parts are called so by records
 * the person sees. One that they do not see counts as one that is not there.
 */
async function isOfSeveral(
  tx: ScopedDb,
  reader: RecordReader,
  field: LinkField,
  text: string,
): Promise<boolean> {
  if (listedParts(text).length > 1) return true
  const parts = joinedParts(text)
  if (parts.length < 2) return false
  const asked = [text, ...parts].map((one) => ({ text: one, ground: null }))
  const [whole = [], ...found] = await recordsCalled(tx, reader, field, asked, 'all')
  return whole.length === 0 && found.filter((ids) => ids.length > 0).length > 1
}

/** Asked by whoever looks and by whoever writes: what one of them is not told, the other is not either. */
export async function placeToBind(
  tx: ScopedDb,
  reader: RecordReader,
  asked: TextAskedAbout,
): Promise<BindPlace | OptionsRefused> {
  const place = bindPlace(reader, asked)
  // the cell links them, or the file once more
  return place.ok &&
    isOpenList(place.field) &&
    (await isOfSeveral(tx, reader, place.field, asked.text))
    ? { ok: false, code: 'names_several', path: place.field.path }
    : place
}

/** The record as the person sees it in a link, with whose it is when that is shown to them. */
interface Target extends RecordToBind {
  readonly party: string | null
}

/** Those of the records that may be linked there by this person. */
export async function bindTargets(
  tx: ScopedDb,
  { access, models, at }: RecordReader,
  type: string,
  { field }: Pick<BindPlace, 'field'>,
  ids: readonly string[],
): Promise<readonly Target[]> {
  const seen = access.reference(field.to)
  const read = access.record(type, 'read')
  if (seen === null || read === null || ids.length === 0) return []
  const owner = models.types.get(field.to)?.partyField ?? null
  const steps = owner === null ? null : queryPath(access, read, `${field.path}.${owner}`)
  // the last one: the link may be called as the field behind it
  const told = steps?.findLast(({ path }) => path === owner)?.grant ?? null
  const isTold = told === null ? NEVER : rowFilter(told, at).covers('r')
  const { rows } = await sql<Target>`
    select r.id, r.version, case when ${isTold} then r.party_id end as party from record r
     where ${both(sql<boolean>`r.id = any (${ids}::uuid[])`, rowFilter(seen, at).covers('r'))}`.execute(
    tx,
  )
  const found = new Map(rows.map((row) => [row.id, row]))
  return ids.flatMap((id) => found.get(id) ?? [])
}

type Candidates = Pick<BindChecked, 'candidates' | 'more' | 'describe'>

async function candidatesFor(
  tx: ScopedDb,
  reader: RecordReader,
  { type, path, text, target }: BindAsked,
  place: BindPlace,
): Promise<Candidates> {
  const { field, party } = place
  const [called = []] =
    target === undefined
      ? await recordsCalled(tx, reader, field, [{ text, ground: null }], 'all')
      : [[target]]
  const isOurs = (one: Target): number => (party !== null && one.party === party ? 0 : 1)
  const found = (await bindTargets(tx, reader, type, place, called)).toSorted(
    (a, b) => isOurs(a) - isOurs(b),
  )
  const given = new Map(found.slice(0, CANDIDATES).map((one) => [one.id, one]))
  const asks = { field: path, ids: [...given.keys()], limit: CANDIDATES }
  const seen = reader.access.reference(field.to)
  const options = await recordOptions({ tx, reader, asks }, seen)
  const { options: named, describe } = await described({ tx, reader }, field.to, options)
  const byId = new Map(named.map((option) => [option.id, option]))
  const ids = isOpenList(field) && maySayMore(text) ? [...given.keys()] : []
  const left = await partsLeft(
    tx,
    reader,
    ids.map((id) => ({ field, text, to: [id] })),
  )
  const leaves = new Map(ids.map((id, n) => [id, left[n] ?? []]))
  const firms = await partiesBy(
    tx,
    'id',
    [...given.values()].flatMap((one) => one.party ?? []),
    reader.at,
  )
  return {
    candidates: [...given.values()].flatMap((one): readonly BindCandidate[] => {
      const option = byId.get(one.id)
      if (option === undefined) return []
      const firm = one.party === null ? undefined : firms.get(one.party)
      const gone = leaves.get(one.id) ?? []
      return [
        {
          ...{ id: one.id, version: one.version, label: option.label },
          party: firm === undefined ? null : { id: firm.id, name: firm.name },
          otherParty: party !== null && one.party !== null && one.party !== party,
          ...(gone.length === 0 ? {} : { leaves: gone }),
          ...(option.values === undefined ? {} : { values: option.values }),
        },
      ]
    }),
    more: found.length > given.size,
    ...(describe === undefined ? {} : { describe }),
  }
}

/** The records with the text. Those a role lets the person see and another field of which they write are only seen. */
async function recordsWith(
  tx: ScopedDb,
  { at }: RecordReader,
  { writer: { read, update }, field, holds }: BindPlace,
): Promise<Pick<BindChecked, 'seen' | 'total' | 'items'>> {
  const writes = update?.only(({ writable }) => writable.has(field.path)) ?? null
  const mayWrite = writes === null ? NEVER : rowFilter(writes, at).covers('r')
  const { rows } = await sql<RecordToBind & { may: boolean; seen: number; total: number }>`
    select f.id, f.version, f.may, count(*) over ()::int as seen, (count(*) filter (where f.may) over ())::int as total
      from (select r.id, r.version, ${mayWrite} as may from record r
             where ${both(rowFilter(read, at).covers('r'), holds('r'))} offset 0) f
     order by f.may desc, f.id limit ${MOST_BOUND}`.execute(tx)
  return {
    ...{ seen: rows[0]?.seen ?? 0, total: rows[0]?.total ?? 0 },
    items: rows.flatMap(({ id, version, may }) => (may ? [{ id, version }] : [])),
  }
}

export async function checkBind(
  tx: ScopedDb,
  reader: RecordReader,
  asked: BindAsked,
): Promise<BindChecked | OptionsRefused> {
  const place = await placeToBind(tx, reader, asked)
  if (!place.ok) return place
  const opens = opensForText(reader.access, place.writer, place.field)
  return {
    ok: true,
    ...(opens === null ? {} : { opens }),
    ...(await candidatesFor(tx, reader, asked, place)),
    ...(await recordsWith(tx, reader, place)),
  }
}
