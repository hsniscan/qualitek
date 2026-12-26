/**
 * How a row is added under a table (decision 0024 §5, §7 S1 `create`): what it begins with, and what it needs that the
 * view does not list, which is a column of whoever adds one. Only of what the person sees and may write in a new
 * record: any other name is left out, and nothing says that it is.
 */
import type { JsonValue } from '@qualitek/definition'
import { cellRights, isSeen, saysMore } from './cell-write.ts'
import type { Writer } from './cell-write.ts'
import { opensOnlyOwn } from './create.ts'
import { isNeeded, modelField } from './field-rules.ts'
import type { FoundInModel } from './field-rules.ts'
import { givenBy } from './given.ts'
import type { Given } from './given.ts'
import type { Access } from './types.ts'
import type { CompiledTable, TableColumn } from './view-compile.ts'

/** All paths are those of columns. */
export interface TableCreate {
  /**
   * What comes along from the row before; `with`: emptied when another record is linked at `path`. `gives`: of those the
   * ones that begin with what the linked record has, where it has something.
   */
  readonly carry: readonly {
    readonly path: string
    readonly with?: readonly string[]
    readonly gives?: readonly Given[]
  }[]
  /** Its number is one more than in the row before. */
  readonly next?: string
  /** What the engine writes when nothing is said; `locked`: and the person cannot say anything else. */
  readonly preset: readonly {
    readonly path: string
    readonly value: JsonValue
    readonly locked?: true
  }[]
  /**
   * What a rule fills in: said in a request it is the person's, and no rule touches it again (decision 0030 §2). So it
   * neither comes along nor is taken from a filter; left out when there is none.
   */
  readonly byRule?: readonly string[]
}

type OpeningWriter = Writer & { readonly create: NonNullable<Writer['create']> }

const fieldOf = ({ model }: Writer, { steps }: TableColumn): FoundInModel | undefined =>
  steps[0] === undefined || steps.length > 1 ? undefined : modelField(model, steps[0])

function presetOf(writer: OpeningWriter, column: TableColumn): readonly JsonValue[] {
  const { type, create } = writer
  if (column.steps.length === 1 && column.steps[0]?.path === type.partyField) {
    const own = create.permits.find(opensOnlyOwn)?.partyId ?? null
    if (own !== null) return [own]
  }
  const { field, active = false } = fieldOf(writer, column) ?? {}
  return active && field !== undefined && 'preset' in field && field.preset !== null
    ? [field.preset]
    : []
}

const isList = (writer: Writer, column: TableColumn): boolean => {
  const field = fieldOf(writer, column)?.field
  return field?.type === 'link' && field.many
}

/** One field of the record: the numbered places of a link are columns of the same one. */
const placeOf = ({ steps: [step] }: TableColumn): string =>
  `${step?.path ?? ''} ${step?.item ?? ''}`

/**
 * By `placeOf`: the values the rules of the type write, of items in use. Only where the person sees the number of the
 * rule beside it: nothing else may tell them that there is one.
 */
const ruledIn = (writer: Writer): ReadonlySet<string> =>
  new Set(
    (writer.models.fills.get(writer.model.id) ?? []).flatMap(({ pairs }) =>
      pairs.flatMap(({ active, parts: [{ place, field }, ...beside] }) => {
        const item = place.at === 'group' ? place.groupItem : ''
        const isTold = beside.every((one) => isSeen(writer, one.field.path))
        return active && isTold ? [`${field.path} ${item}`] : []
      }),
    ),
  )

export interface NewRow {
  readonly create: TableCreate
  /** Of the fields the view does not list those a new record cannot do without. */
  readonly needed: readonly TableColumn[]
}

/** `isShown`: of this person. Null: no row is added to the table by them. */
export function newRowOf(
  access: Access,
  writer: Writer,
  table: CompiledTable,
  isShown: (column: TableColumn) => boolean,
): NewRow | null {
  const { create, model } = writer
  if (create === null || table.isFiltered || table.edit !== 'inline') return null
  const opening: OpeningWriter = { ...writer, create }
  const columns = table.columns.filter(isShown)
  const isGiven = (column: TableColumn): boolean => cellRights(writer, column.steps).create
  const given = new Set(columns.filter(isGiven).map(({ path }) => path))
  const isWanted = (column: TableColumn): boolean => {
    const found = fieldOf(writer, column)
    return found?.active === true && isNeeded(model, create, found.field)
  }
  const needed = table.needed.filter((column) => isShown(column) && isWanted(column))
  const isFilled = (column: TableColumn): boolean => {
    const field = fieldOf(writer, column)?.field
    return isGiven(column) && field !== undefined && !saysMore(writer, field)
  }
  // nobody gets a record saved that lacks what they see and cannot say in the row
  const wanted = columns.filter(isWanted)
  const filled = new Set(wanted.filter(isFilled).map(placeOf))
  if (given.size === 0 || wanted.some((column) => !filled.has(placeOf(column)))) return null
  // a list of records is not asked for in a row (İş 7)
  if (needed.some((column) => !isFilled(column) || isList(writer, column))) return null
  const ruled = ruledIn(writer)
  const byRule = columns
    .filter((column) => given.has(column.path) && ruled.has(placeOf(column)))
    .map(({ path }) => path)
  const comes = (path: string): boolean => given.has(path) && !byRule.includes(path)
  const carry = table.newRow.carry.flatMap(({ path, with: also }) => {
    if (!comes(path)) return []
    const others = also.filter(comes)
    const gives = givenBy(access, writer, path).filter((one) => others.includes(one.path))
    return [
      {
        path,
        ...(others.length === 0 ? {} : { with: others }),
        ...(gives.length === 0 ? {} : { gives }),
      },
    ]
  })
  const { next } = table.newRow
  const preset = columns.flatMap((column) =>
    presetOf(opening, column).map((value) => ({
      ...{ path: column.path, value },
      ...(given.has(column.path) ? {} : { locked: true as const }),
    })),
  )
  return {
    create: {
      carry,
      ...(next !== null && given.has(next) ? { next } : {}),
      preset,
      ...(byRule.length === 0 ? {} : { byRule }),
    },
    needed,
  }
}
