// The records behind a link, wherever it stands in the record: the card opens each of them, where a cell of the table
// only writes their numbers.

type Values = Readonly<Record<string, unknown>>
const isValues = (value: unknown): value is Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const own = (values: unknown, name: string): unknown =>
  isValues(values) && Object.hasOwn(values, name) ? values[name] : undefined

export interface LinkedHere {
  readonly id: string
  /** Null: records of its type have no number. */
  readonly name: string | null
  readonly through: Values
}
export interface LinksHere {
  /** Each record once. */
  readonly found: readonly LinkedHere[]
  /** There are others this person may not see. */
  readonly hasHidden: boolean
}

/** Where the value of a path stands when it is the cell of a group: 'k1.report'. */
export interface GroupCell {
  readonly group: string
  readonly item: string
  readonly path: string
}

/** A path names the item of a group and not the group; which it is the values say. */
export function groupCell(values: Values, path: string): GroupCell | null {
  const [item = '', ...rest] = path.split('.')
  if (rest.length === 0 || Object.hasOwn(values, item)) return null
  const group = Object.keys(values).find((name) => {
    const items = values[name]
    return !Array.isArray(own(items, 'items')) && isValues(own(items, item))
  })
  return group === undefined ? null : { group, item, path: rest.join('.') }
}

/** "name" or "name[2]". */
const STEP = /^([^[\]]+)(?:\[(\d+)\])?$/

function cellsAt(values: unknown, [step = '', ...rest]: readonly string[]): readonly Values[] {
  const [, name = step, place] = STEP.exec(step) ?? []
  const cell = own(values, name)
  if (!isValues(cell) || !Array.isArray(cell['items'])) return []
  const items = cell['items'] as readonly unknown[]
  const hidden = cell['hiddenSlots']
  const here =
    place === undefined
      ? cell
      : {
          items: items.filter((item) => own(item, 'slot') === Number(place)),
          hasHidden: Array.isArray(hidden) && hidden.includes(Number(place)),
        }
  if (rest.length === 0) return [here]
  const inside = here['items'] as readonly unknown[]
  const further = inside.flatMap((item) => cellsAt(own(item, 'values'), rest))
  return here['hasHidden'] === true ? [...further, { items: [], hasHidden: true }] : further
}

const textOf = (value: unknown): string | null => (typeof value === 'string' ? value : null)

export function linksOf({ values }: { readonly values: Values }, path: string): LinksHere {
  const cell = groupCell(values, path)
  const from = cell === null ? values : own(own(values, cell.group), cell.item)
  const cells = cellsAt(from, (cell?.path ?? path).split('.'))
  const found = new Map<string, LinkedHere>()
  for (const item of cells.flatMap((one) => one['items'] as readonly unknown[])) {
    const id = textOf(own(item, 'id'))
    if (id === null || found.has(id)) continue
    const through = own(item, 'through')
    const name = textOf(own(item, 'label')) ?? textOf(own(item, 'key'))
    found.set(id, { id, name, through: isValues(through) ? through : {} })
  }
  return {
    found: [...found.values()],
    hasHidden: cells.some((one) => one['hasHidden'] === true),
  }
}
