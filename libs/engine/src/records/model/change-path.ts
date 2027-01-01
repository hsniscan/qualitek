/**
 * Where a change happened, as a row of record_change says it (decision 0019 §5). A row never changes, so this form is
 * for ever; this is the only code that writes or reads `path`, `item` and `link_id`.
 *
 * | what changed           | path              | item                 | link_id     |
 * | ---------------------- | ----------------- | -------------------- | ----------- |
 * | field                  | `field`           |                      |             |
 * | field of a group       | `group.part`      | item of the group    |             |
 * | link, its place        | `field`           |                      | record_link |
 * | extra field of a link  | `field.part`      |                      | record_link |
 * | link of a group        | `group.part`      | item of the group    | record_link |
 * | table row              | `field`           | record_row.id        |             |
 * | cell of a table        | `field.part`      | record_row.id        |             |
 * | opened, deleted        | `@created`, `@deleted` |                 |             |
 * | assignment             | `@assigned_party` | record_assignment.id |             |
 * | text in a field        | `@text.field`     |                      |             |
 * | text in a group        | `@text.group.part` | item of the group   |             |
 * | text in a slot         | `@text.field`     | the slot, from 0     |             |
 * | approval of a value    | `@ok.rule`        |                      |             |
 * | of a day to come       | `@ok.$ahead.field`, `@ok.$ahead.item.part` |    |             |
 *
 * A text is one that does not fit its field (decision 0034 §4a): `$text` in the data of the record.
 *
 * An approval says that a doubtful value is right (decision 0034 §4c): `$ok` in the data of the record, by the key of the
 * doubt, which stands in `path`: who is told of a change is asked with its type and its path, and never with its item.
 *
 * A table row is named by the id of its row, never by its key: a row taken out and added again has the same key, and
 * undoing could not tell which of the two went. The key is read from record_row. The item of a group is an id of the
 * definition and has no hyphen, a row id always has: the three columns alone say what a row is about.
 *
 * The values of a link and of a table row that is added, goes or is moved are `{ id, position }`: the id of the linked
 * record, or that of the table row, which is its `item` once more.
 *
 * `path` is a path as in a role's field list, so the access layer is asked with it as it stands.
 */
export type ChangePlace =
  | { readonly at: 'created' }
  | { readonly at: 'deleted' }
  | { readonly at: 'assignment'; readonly assignmentId: string }
  | { readonly at: 'field'; readonly field: string }
  | {
      readonly at: 'group'
      readonly field: string
      readonly groupItem: string
      readonly part: string
    }
  | { readonly at: 'link'; readonly field: string; readonly linkId: string }
  | {
      readonly at: 'linkPart'
      readonly field: string
      readonly linkId: string
      readonly part: string
    }
  | {
      readonly at: 'groupLink'
      readonly field: string
      readonly groupItem: string
      readonly part: string
      readonly linkId: string
    }
  /** `rowId` is record_row.id. */
  | { readonly at: 'row'; readonly field: string; readonly rowId: string }
  | { readonly at: 'cell'; readonly field: string; readonly rowId: string; readonly part: string }
  | TextChange
  | ApprovalChange

/** `key`: of a doubt (doubts.ts). */
export interface ApprovalChange {
  readonly at: 'ok'
  readonly key: string
}

/** A text that does not fit its field: of a field or of a link, of a field of a group, of a slot of a link. */
export type TextChange =
  | { readonly at: 'text'; readonly field: string }
  | {
      readonly at: 'textPart'
      readonly field: string
      readonly groupItem: string
      readonly part: string
    }
  | { readonly at: 'textSlot'; readonly field: string; readonly slot: string }

/** The three columns of record_change that say where. */
export interface ChangeColumns {
  readonly path: string
  readonly item: string | null
  readonly linkId: string | null
}

const CREATED = '@created'
const DELETED = '@deleted'
const ASSIGNED = '@assigned_party'

const ID = /^[a-z][a-z0-9_]*$/u
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u

/** Before the path of a text that does not fit its field. */
const TEXT = '@text.'
/** Before the key of an approval. */
const OK = '@ok.'
/** Of the approvals alone, for `like`. */
export const APPROVALS = `${OK}%`
const OK_KEY = /^(?:[a-z][a-z0-9_]*|\$ahead\.[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)?)$/u
const SLOT = /^(?:0|[1-9]\d{0,3})$/u

const isId = (text: string): boolean => text.match(ID) !== null
/** Of a row of the database, in small letters as PostgreSQL writes it. */
const isRowId = (text: string): boolean => text.match(UUID) !== null

const columnsOf = (
  path: string,
  { item = null, linkId = null }: Partial<ChangeColumns> = {},
): ChangeColumns => ({ path, item, linkId })

/** The path of a change of the text at a path of a role's field list; `rolePathOf` is the way back. */
export const textPath = (path: string): string => `${TEXT}${path}`

/** The path of a change of the approval of a doubt. */
export const approvalPath = (key: string): string => `${OK}${key}`

function written(place: ChangePlace): ChangeColumns {
  switch (place.at) {
    case 'created':
      return columnsOf(CREATED)
    case 'deleted':
      return columnsOf(DELETED)
    case 'assignment':
      return columnsOf(ASSIGNED, { item: place.assignmentId })
    case 'field':
      return columnsOf(place.field)
    case 'group':
      return columnsOf(`${place.field}.${place.part}`, { item: place.groupItem })
    case 'link':
      return columnsOf(place.field, { linkId: place.linkId })
    case 'linkPart':
      return columnsOf(`${place.field}.${place.part}`, { linkId: place.linkId })
    case 'groupLink': {
      const { groupItem: item, linkId } = place
      return columnsOf(`${place.field}.${place.part}`, { item, linkId })
    }
    case 'row':
      return columnsOf(place.field, { item: place.rowId })
    case 'cell':
      return columnsOf(`${place.field}.${place.part}`, { item: place.rowId })
    case 'text':
      return columnsOf(textPath(place.field))
    case 'textPart':
      return columnsOf(textPath(`${place.field}.${place.part}`), { item: place.groupItem })
    case 'textSlot':
      return columnsOf(textPath(place.field), { item: place.slot })
    case 'ok':
      return columnsOf(approvalPath(place.key))
  }
}

function readMark({ path, item, linkId }: ChangeColumns): ChangePlace | null {
  if (linkId !== null) return null
  if (path === ASSIGNED)
    return item !== null && isRowId(item) ? { at: 'assignment', assignmentId: item } : null
  if (item !== null) return null
  if (path === CREATED) return { at: 'created' }
  return path === DELETED ? { at: 'deleted' } : null
}

function readInField(field: string, { item, linkId }: ChangeColumns): ChangePlace | null {
  if (linkId !== null) return item === null ? { at: 'link', field, linkId } : null
  if (item === null) return { at: 'field', field }
  return isRowId(item) ? { at: 'row', field, rowId: item } : null
}

function readInPart(
  field: string,
  part: string,
  { item, linkId }: ChangeColumns,
): ChangePlace | null {
  if (item === null) return linkId === null ? null : { at: 'linkPart', field, linkId, part }
  if (isId(item)) {
    const place = { field, groupItem: item, part }
    return linkId === null ? { at: 'group', ...place } : { at: 'groupLink', ...place, linkId }
  }
  return linkId === null && isRowId(item) ? { at: 'cell', field, rowId: item, part } : null
}

function readText({ path, item, linkId }: ChangeColumns): TextChange | null {
  const [field = '', part, ...more] = path.slice(TEXT.length).split('.')
  if (linkId !== null || more.length > 0 || !isId(field)) return null
  if (part !== undefined)
    return isId(part) && item !== null && isId(item)
      ? { at: 'textPart', field, groupItem: item, part }
      : null
  if (item === null) return { at: 'text', field }
  return item.match(SLOT) === null ? null : { at: 'textSlot', field, slot: item }
}

function readApproval({ path, item, linkId }: ChangeColumns): ApprovalChange | null {
  const key = path.slice(OK.length)
  return item === null && linkId === null && OK_KEY.test(key) ? { at: 'ok', key } : null
}

/** Null for a row that has none of the forms above: nobody is shown it and nothing of it is undone. */
export function readChange(columns: ChangeColumns): ChangePlace | null {
  const { path, linkId } = columns
  if (linkId !== null && !isRowId(linkId)) return null
  if (path.startsWith(TEXT)) return readText(columns)
  if (path.startsWith(OK)) return readApproval(columns)
  if (path.startsWith('@')) return readMark(columns)
  const [field = '', part, ...more] = path.split('.')
  if (more.length > 0 || !isId(field)) return null
  if (part === undefined) return readInField(field, columns)
  return isId(part) ? readInPart(field, part, columns) : null
}

/** The path a role's field list has for the change: whoever does not see the field does not see its texts either. */
export const rolePathOf = ({ path }: Pick<ChangeColumns, 'path'>): string =>
  path.startsWith(TEXT) ? path.slice(TEXT.length) : path

/** Asked for every row of the history: a write of ten thousand records has nearly two hundred thousand. */
function same(a: ChangePlace, b: ChangePlace | null): boolean {
  if (b === null) return false
  const [own, others] = [Object.entries(a), new Map<string, string>(Object.entries(b))]
  return own.length === others.size && own.every(([name, value]) => others.get(name) === value)
}

export const isTextChange = (place: ChangePlace): place is TextChange =>
  place.at === 'text' || place.at === 'textPart' || place.at === 'textSlot'

/** Throws for a place that would not be read as it was meant: once written it could never be put right. */
export function writeChange(place: ChangePlace): ChangeColumns {
  const columns = written(place)
  if (!same(place, readChange(columns)))
    throw new Error(`change path: not a place in a record (${place.at})`)
  return columns
}
