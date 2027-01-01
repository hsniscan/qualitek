import { z } from 'zod/mini'
import { labelSchema } from './install-client.ts'
import { recordSchema } from './record-schemas.ts'
import { marksSchema, optionSchema, writeSchema } from './views-client.ts'

// The card of a record (decision 0032): how the records of a type are laid out for this person, one of them, and the
// records that point to it. What is closed to them is in none of the three, and nothing says so.

/** Of the person's rights, as in the definition of the table. */
const stamped = { stamp: z.string() }
const lists = z.record(z.string(), z.array(optionSchema))

const plainField = {
  /** As a view writes it: 'note', 'crew[0]', 'iso.revision'. */
  path: z.string(),
  label: labelSchema,
  type: z.string(),
  /** The heading over this place of a link and its neighbours of the same id. */
  top: z.optional(z.object({ id: z.string(), label: labelSchema, short: z.optional(labelSchema) })),
  unit: z.optional(z.string()),
  /** One of `lists`. */
  list: z.optional(z.string()),
  emptyLabel: z.optional(labelSchema),
  /** Of a link: the type whose card it opens; left out where this person cannot open one. */
  opens: z.optional(z.string()),
}
const through = z.optional(z.array(z.object(plainField)))
const fieldSchema = z.object({ ...plainField, through })
/**
 * In the box of its own field: what is taken there, as in a table; left out where this person writes nothing. Of a
 * column of a group it names no item: the row is one.
 */
const write = z.optional(writeSchema)
const ownFieldSchema = z.object({ ...plainField, through, write })
export type CardField = z.infer<typeof ownFieldSchema>

/** `label` null: a box of the card itself, which the page has the words for. */
const box = { id: z.string(), label: z.nullable(labelSchema) }
const boxSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('facts'), ...box, fields: z.array(ownFieldSchema) }),
  /** The numbered places of a link, the empty ones too. */
  z.object({
    ...{ kind: z.literal('places'), ...box, field: z.string() },
    ...{ fields: z.array(ownFieldSchema), through },
  }),
  /** A row for each item; the cell of one is `<item>.<path>`. */
  z.object({
    ...{ kind: z.literal('group'), ...box, group: z.string() },
    /** `aside`: the program writes it beside another value. */
    columns: z.array(z.object({ ...plainField, write, aside: z.optional(z.literal(true)) })),
    rows: z.array(
      z.object({
        ...{ item: z.string(), label: labelSchema, short: z.optional(labelSchema) },
        /** Columns that are not there for this item. */
        without: z.optional(z.array(z.string())),
      }),
    ),
    /** Only the rows with something in them are drawn. */
    onlyFilled: z.optional(z.literal(true)),
  }),
  /** A table inside the record; `list`: each row is an option of it. */
  z.object({
    ...{ kind: z.literal('rows'), ...box, field: z.string() },
    ...{ columns: z.array(fieldSchema), list: z.optional(z.string()) },
  }),
  z.object({ kind: z.literal('links'), ...box, fields: z.array(ownFieldSchema) }),
  /** The records of `type` whose `field` points to this one: one of the groups of the linked ones. */
  z.object({ kind: z.literal('linked'), ...box, type: z.string(), field: z.string() }),
  z.object({ kind: z.literal('history'), ...box }),
])
export type CardBox = z.infer<typeof boxSchema>

const tabSchema = z.object({ ...box, boxes: z.array(boxSchema) })
export type CardTab = z.infer<typeof tabSchema>

export const cardSchema = z.object({
  type: z.string(),
  label: labelSchema,
  header: z.object({
    fields: z.array(fieldSchema),
    /** Only of a type without a number: its links, the first of which that is there names the record. */
    namedBy: z.optional(z.array(z.string())),
  }),
  tabs: z.array(tabSchema),
  lists,
  ...marksSchema,
  ...stamped,
  /** Whose rights they are: not always those of the person the page was opened by. */
  person: z.string(),
  /** This person can arrange the card for everybody; left out: they cannot. */
  design: z.optional(z.literal(true)),
})
export type CardLayout = z.infer<typeof cardSchema>

export const cardRecordSchema = z.extend(recordSchema, {
  /** Fields whose condition does not hold on it ('reason', 'k1.reason', 'crew.hours'): they are not drawn. */
  unmet: z.array(z.string()),
  ...stamped,
})
export type CardRecord = z.infer<typeof cardRecordSchema>

const linkedGroupSchema = z.object({
  type: z.string(),
  field: z.string(),
  label: labelSchema,
  columns: z.array(fieldSchema),
  lists,
  /** Left out in a further page. */
  count: z.optional(z.number()),
  /** There are more than `count` says. */
  isMore: z.optional(z.literal(true)),
  hasMore: z.boolean(),
  records: z.array(
    z.object({
      ...{ id: z.string(), key: z.nullable(z.string()) },
      ...{ values: z.record(z.string(), z.unknown()), closed: z.array(z.string()) },
    }),
  ),
})
export type LinkedGroup = z.infer<typeof linkedGroupSchema>

/** Only the groups with a record in them. */
export const linkedSchema = z.object({ groups: z.array(linkedGroupSchema), ...stamped })
export type LinkedRecords = z.infer<typeof linkedSchema>

/** What comes after a record in one of the groups. */
export interface LinkedAsked {
  /** `<type>.<field>` */
  readonly group: string
  readonly after: string
}
