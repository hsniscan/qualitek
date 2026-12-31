/**
 * What a person is told of a mapping that is kept (decision 0034 §6). A row about a field that is closed to them is left
 * out of every answer and stays where it is when they save; so is one that says a record or a company they are not told
 * of. A field the definition does not have any more is no secret to who sees every field of the type: the column is
 * told, so that the page asks where it goes now. To anybody else it is as one that is closed: the answers would tell
 * them apart. What was said of the values of such a field is told to nobody, as nobody can say whose it was to see.
 */
import type { JsonValue } from '@qualitek/definition'
import type { ScopedDb } from '@qualitek/db/query'
import { fieldAt } from '../../access/fields.ts'
import type { RecordGrant } from '../../access/grant.ts'
import { isShown } from '../../access/query.ts'
import type { Access } from '../../access/types.ts'
import { writtenField } from '../read/write-options.ts'
import { readFacts } from '../write/facts.ts'
import type { RecordWriter } from '../write/writer.ts'
import { isPartyTold } from './compare-called.ts'
import type { MappingDocument } from './contract.ts'

/** Whose mappings the person reads and writes; `partyId` null: of whoever may import records of every company. */
export interface MappingSide {
  readonly partyId: string | null
  /** A role for one company alone shows no field of a mapping that is of all. */
  readonly read: RecordGrant<'read'>
}

/** Who may import for every company by one role and for their own by another is on the side of all, and on no other. */
export function mappingSide(access: Access, type: string): MappingSide | null {
  const [read, upload] = [access.record(type, 'read'), access.record(type, 'import')]
  if (read === null || upload === null) return null
  if (upload.permits.some(({ reach }) => reach === 'all')) {
    const wide = read.only(({ reach }) => reach === 'all')
    return wide && { partyId: null, read: wide }
  }
  const partyId = upload.permits.find((permit) => permit.partyId !== null)?.partyId ?? null
  return partyId === null ? null : { partyId, read }
}

type Column = MappingDocument['columns'][number]
type Fix = MappingDocument['fixes'][number]

export interface Told {
  readonly column: (row: Column) => boolean
  readonly value: (row: MappingDocument['values'][number]) => boolean
  readonly answer: (row: MappingDocument['answers'][number]) => boolean
  readonly fix: (row: Fix) => boolean
}

const ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu
const idsIn = (value: JsonValue): readonly string[] =>
  (Array.isArray(value) ? (value as readonly JsonValue[]) : [value]).flatMap((one) =>
    typeof one === 'string' && ID.test(one) ? [one.toLowerCase()] : [],
  )

/** Wherever they stand in it: what was seen when an answer was given is a text of the page. */
const idsWithin = (text: string): readonly string[] =>
  (text.match(/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/giu) ?? []).map((id) => id.toLowerCase())

const pathsOf = ({ moves, choices, answer }: Fix): readonly string[] => [
  ...moves.flatMap(({ from, to }) => [from, to]),
  ...(choices ?? []),
  ...(answer === 'move' || answer === 'leave' ? [] : [answer]),
]

/** The field at the end of a path when it holds records or companies. */
function pointing({ compiled }: Access, type: string, path: string): { to: string | null } | null {
  const last = compiled.steps(type, path)?.at(-1)
  if (last === undefined) return null
  const kind = compiled.typeAt(type, path)
  if (kind === 'party') return { to: null }
  const to = fieldAt(compiled.types.get(last.type), last.path)?.to
  return kind === 'link' && to !== undefined ? { to } : null
}

/** Asks once for all these documents. */
export async function toldOf(
  tx: ScopedDb,
  writer: RecordWriter,
  type: string,
  { read }: MappingSide,
  documents: readonly MappingDocument[],
): Promise<Told> {
  const { access } = writer
  const compiled = access.compiled.types.get(type)
  const seesAll = [...(compiled?.allPaths ?? [])].every((path) =>
    read.permits.some(({ visible }) => visible.has(path)),
  )
  const sees = (path: string): boolean => isShown(access, read, path)
  const isGone = (path: string): boolean => {
    if (access.compiled.steps(type, path) !== undefined) return false
    // through a link it would be a field of another type
    const [head = '', ...rest] = path.split('.')
    const name = head.replace(/\[\d+\]$/u, '')
    return rest.length === 0 || compiled?.fields.get(name)?.kind !== 'link'
  }

  const said = documents.flatMap(({ values, answers }) => [
    ...values.map(({ path, to }) => ({ path, to })),
    ...answers.map(({ path, answer }) => ({ path, to: answer })),
  ])
  const records: string[] = []
  const parties: string[] = []
  for (const { path, to } of said) {
    const field = pointing(access, type, path)
    if (field !== null) (field.to === null ? parties : records).push(...idsIn(to))
  }
  const shown = documents.flatMap(({ answers }) => answers.flatMap(({ seen }) => idsWithin(seen)))
  records.push(...shown)
  parties.push(...shown)
  const facts = await readFacts(tx, writer, { records, parties, people: [] })
  const isTarget = (path: string, value: JsonValue): boolean => {
    const field = pointing(access, type, path)
    if (field === null) return true
    return idsIn(value).every((id) => {
      if (field.to !== null) {
        const there = facts.records.get(id)
        return there?.isSeen === true && there.type === field.to
      }
      const mayWrite = writtenField(writer, read, path).ok
      return facts.parties.has(id) && isPartyTold(writer, { type, mayWrite }, id)
    })
  }
  const owner = compiled?.partyField
  const mayWriteOwner = owner !== undefined && writtenField(writer, read, owner).ok
  // which of the two an id is of, the text does not say: one that is of neither is told to nobody
  const isTold = (id: string): boolean =>
    facts.records.get(id)?.isSeen === true ||
    (facts.parties.has(id) && isPartyTold(writer, { type, mayWrite: mayWriteOwner }, id))
  return {
    column: ({ path }) => path === null || sees(path) || (seesAll && isGone(path)),
    value: ({ path, to }) => sees(path) && isTarget(path, to),
    answer: ({ path, answer, seen }) =>
      sees(path) && isTarget(path, answer) && idsWithin(seen).every(isTold),
    fix: (row) => pathsOf(row).every(sees),
  }
}

/**
 * Who does not see a row may have answered the same question beside it. Whoever sees both is told of neither, and is
 * asked again; only "this column goes nowhere" gives way to a place.
 */
function once<T>(
  rows: readonly T[],
  key: (row: T) => unknown,
  isNone: (row: T) => boolean = () => false,
): T[] {
  const same = Map.groupBy(rows, (row) => JSON.stringify(key(row)))
  return [...same.values()].flatMap((all) => {
    const [first] = all
    const said = all.filter((row) => !isNone(row))
    if (said.length > 1) return []
    return said.length === 1 ? said : first === undefined ? [] : [first]
  })
}

export const columnKey = ({ group, name, nth }: Column): unknown => [group, name, nth]

const only = (document: MappingDocument, told: Told, is: boolean): MappingDocument => ({
  ...document,
  columns: document.columns.filter((row) => told.column(row) === is),
  values: document.values.filter((row) => told.value(row) === is),
  answers: document.answers.filter((row) => told.answer(row) === is),
  fixes: document.fixes.filter((row) => told.fix(row) === is),
})

export function toldPart(document: MappingDocument, told: Told): MappingDocument {
  const { columns, values, answers, fixes, ...rest } = only(document, told, true)
  return {
    ...rest,
    columns: once(columns, columnKey, ({ path }) => path === null),
    values: once(values, ({ path, text }) => [path, text]),
    answers: once(answers, ({ path, question, seen }) => [path, question, seen]),
    fixes: once(fixes, ({ moves, choices }) => [moves, choices]),
  }
}

/**
 * What is kept when the person saves `sent`: theirs, and after it every row they were not told of. A row of `sent` they
 * would not be told of is not kept; the answer does not say why.
 */
export function mergedWith(
  stored: MappingDocument | null,
  sent: MappingDocument,
  told: Told,
): MappingDocument {
  const own = only(sent, told, true)
  if (stored === null) return own
  const hidden = only(stored, told, false)
  return {
    ...own,
    columns: [...own.columns, ...hidden.columns],
    values: [...own.values, ...hidden.values],
    answers: [...own.answers, ...hidden.answers],
    fixes: [...own.fixes, ...hidden.fixes],
  }
}
