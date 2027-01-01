/**
 * What a file names and is not there, before it is opened (decision 0034 §4): which types the person may open, which
 * records each is written almost like, and what it still lacks. Only reads, and binds the write to nothing. A record,
 * a company or a link the person does not see is answered as one that is not there.
 */
import type { JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import type { ScopedDb } from '@qualitek/db/query'
import { checkCreate } from '../../access/create.ts'
import type { RecordGrant } from '../../access/grant.ts'
import { importingAccess } from '../../access/import-rights.ts'
import { mayReplace } from '../../access/replace.ts'
import { sameNumber } from '../model/alike.ts'
import { clockAt } from '../model/clock.ts'
import type { Clock } from '../model/clock.ts'
import { ownField } from '../model/paths.ts'
import type { RecordModel } from '../model/types.ts'
import { clockOf } from '../read/clock.ts'
import { readFacts } from '../write/facts.ts'
import type { RecordWriter } from '../write/writer.ts'
import { numberOf } from './compare-numbers.ts'
import { choose, fileRow, isId, openedOf } from './compare-rows.ts'
import type { FileRow, Found } from './compare-rows.ts'
import { findSimilar, textOf } from './compare-similar.ts'
import { checkNew } from './compare.ts'
import type { OpensRequest, OpensResponse } from './contract.ts'
import { entryOf, mayOpenType, rolesThatOpen, typesToOpen } from './entry.ts'

/** Named of each at most. */
const NAMED = 5

export type OpensChecked =
  | ({ readonly ok: true } & OpensResponse)
  | { readonly ok: false; readonly code: 'not_found' | 'forbidden' | 'invalid_request' }

type Asked = OpensRequest['opens'][number]
type Answer = OpensResponse['opens'][number]
type Lacks = Pick<Answer, 'required' | 'code'>

/** Of the list those that are the same number on the same record or company, only written in another way. */
function alikeInList(
  { models }: RecordWriter,
  opens: readonly Asked[],
): ReadonlyMap<string, readonly string[]> {
  const nameOf = ({ type, id, key }: Asked): string => {
    const parts = (models.types.get(type)?.key ?? []).map(({ field, as }) => {
      const value = key[field] ?? null
      return as === 'value' ? { own: sameNumber(textOf(value)) } : value
    })
    // without a number it is like nothing
    const isNamed = parts.some((part) => isObject(part) && part['own'] !== '')
    return JSON.stringify(isNamed ? [type, parts] : [type, id])
  }
  return new Map(
    [...Map.groupBy(opens, nameOf).values()].flatMap((all) => {
      const some = all.slice(0, NAMED + 1).map(({ id }) => id)
      return all.map(({ id }) => [id, some.filter((one) => one !== id).slice(0, NAMED)] as const)
    }),
  )
}

/** By the checks of the write: what is empty and has to be filled in, and the first of whatever else is wrong. */
function lacksOf(writer: RecordWriter, model: RecordModel, row: FileRow, clock: Clock): Lacks {
  const { code, fields } = checkNew(writer, model, row, clock)
  const required = fields.filter((one) => one.code === 'required').map(({ path }) => path)
  const other = fields.find((one) => one.code !== 'required')?.code
  if (other !== undefined) return { required, code: other }
  if (code !== 'required') return { required, code }
  // what is empty is said before the rights are asked, and filling it in would not give them
  const values = [...row.cells].flatMap(([path, cell]) =>
    'value' in cell && cell.value !== null
      ? [[ownField(model, path)?.field.path ?? path, cell.value] as const]
      : [],
  )
  const rights = checkCreate(writer.access, model.id, Object.fromEntries(values), {
    loads: true,
  })
  if (rights.ok) return { required, code: null }
  return { required, code: 'fields' in rights ? (rights.fields[0]?.code ?? null) : 'no_create' }
}

interface OfType {
  readonly model: RecordModel
  readonly grant: RecordGrant<'read'>
  readonly mayOpen: boolean
  readonly clock: Clock
  readonly found: Pick<Found, 'facts' | 'opened'>
}

async function answersOf(
  tx: ScopedDb,
  writer: RecordWriter,
  { model, grant, mayOpen, clock, found }: OfType,
  opens: readonly Asked[],
): Promise<ReadonlyMap<string, Omit<Answer, 'id' | 'like'>>> {
  const cellsOf = ({ key, values }: Asked): Record<string, { readonly value: JsonValue }> =>
    Object.fromEntries(
      Object.entries({ ...values, ...key }).map(([path, value]) => [path, { value }]),
    )
  const rows = opens.map((one, n) => fileRow({ row: n + 1, as: null, cells: cellsOf(one) }, {}))
  choose(writer, grant, model, { rows, ...found })
  const numbers = rows.map((row) => ({ row, number: numberOf(writer, model, row, found) }))
  const similar = await findSimilar(
    tx,
    writer,
    { model, standIn: {}, mayReplace, found, operation: null },
    numbers.flatMap(({ row, number }) => ('key' in number ? [{ row, number }] : [])),
  )
  return new Map(
    numbers.map(({ row, number }, n) => {
      const lacks: Lacks = mayOpen
        ? lacksOf(writer, model, row, clock)
        : { required: [], code: 'no_create' }
      // a number that cannot be put together, where nothing else says why
      const isFine = lacks.code === null && lacks.required.length === 0
      const code = isFine && 'code' in number ? (number.fields[0]?.code ?? number.code) : lacks.code
      const near = (similar.get(row) ?? []).slice(0, NAMED).map(({ id, key }) => ({ id, key }))
      return [opens[n]?.id ?? '', { similar: near, required: lacks.required, code }]
    }),
  )
}

export async function checkOpens(
  tx: ScopedDb,
  whole: RecordWriter,
  type: string,
  { importId, opens }: OpensRequest,
): Promise<OpensChecked> {
  const writer = { ...whole, access: importingAccess(whole.access, type) }
  const { access, models } = writer
  if (access.record(type, 'read') === null || !models.types.has(type))
    return { ok: false, code: 'not_found' }
  if (access.record(type, 'import') === null) return { ok: false, code: 'forbidden' }
  const entry = await entryOf(tx, writer, type, importId)
  if (entry === null) return { ok: false, code: 'invalid_request' }
  const order = typesToOpen(writer, type, entry)
  const isOnce = new Set(opens.map(({ id }) => id)).size === opens.length
  if (!isOnce || opens.some((one) => !order.includes(one.type)))
    return { ok: false, code: 'invalid_request' }

  const types: OpensResponse['types'][number][] = []
  for (const one of order) {
    const canOpen = mayOpenType(access, entry, one)
    const roles = canOpen || entry.isUpdate ? null : await rolesThatOpen(tx, writer, one)
    types.push({ type: one, canOpen, roles })
  }
  const ids = opens.flatMap(({ key, values }) =>
    [...Object.values(key), ...Object.values(values)].flat().filter(isId),
  )
  const facts = await readFacts(tx, writer, { records: ids, parties: ids, people: [] })
  const found = { facts, opened: await openedOf(tx, writer, opens) }
  const clock = (await clockOf(tx, writer)) ?? clockAt(new Date(), 'UTC')
  const answers = new Map<string, Omit<Answer, 'id' | 'like'>>()
  for (const { type: one, canOpen: mayOpen } of types) {
    const [model, grant] = [models.types.get(one), access.record(one, 'read')]
    const own = opens.filter((open) => open.type === one)
    // of a type that is closed to the person nothing more is said
    if (own.length === 0 || model === undefined || !model.ready || grant === null) continue
    const said = await answersOf(tx, writer, { model, grant, mayOpen, clock, found }, own)
    for (const [id, answer] of said) answers.set(id, answer)
  }
  const like = alikeInList(writer, opens)
  return {
    ...{ ok: true, types },
    opens: opens.map(({ id }) => ({
      ...{ id, like: like.get(id) ?? [] },
      ...(answers.get(id) ?? { similar: [], required: [], code: 'no_create' }),
    })),
  }
}
