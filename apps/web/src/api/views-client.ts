import { z } from 'zod/mini'
import type { FormDefinition, FormField } from '../form/types.ts'
import type { OwnArrangement } from '../grid/columns/arrangement.ts'
import type { ApiClient } from './api-client.ts'
import { createCardDesignClient, type CardDesignClient } from './card-design-client.ts'
import type { ApiResult } from './contract.ts'
import { labelSchema } from './install-client.ts'
import { keptBySchema } from './kept-by.ts'

// A table of a project as the server gives it to this person (decision 0021, section 4). What is
// closed to them is not in it, and nothing says so. The definition of the project is never sent.

export const LATER_PARTS = ['computed', 'steps', 'uploads'] as const
export const TABLE_WAITS = ['steps', 'computed', 'rules', 'standing'] as const
export const EDIT_MODES = ['inline', 'form', 'none'] as const

export const optionSchema = z.object({
  id: z.string(),
  label: labelSchema,
  /** Where there is little room. */
  short: z.optional(labelSchema),
  /** False: old records have it, and it cannot be chosen any more. */
  active: z.boolean(),
  color: z.optional(z.string()),
})

const saidFieldSchema = z.union([
  z.object({ type: z.literal('number'), inInches: z.boolean() }),
  z.object({
    type: z.literal('choice'),
    many: z.boolean(),
    names: z.array(z.object({ id: z.string(), texts: labelSchema })),
  }),
  z.object({ type: z.literal('text') }),
])
const saidSchema = z.object({
  texts: z.array(z.object({ names: z.array(z.string()), text: labelSchema })),
  fields: z.array(z.object({ name: z.string(), field: saidFieldSchema })),
  empty: z.nullable(labelSchema),
  group: z.nullable(
    z.object({
      id: z.string(),
      items: z.array(z.object({ id: z.string(), texts: labelSchema })),
    }),
  ),
})

const formFieldShape = z.object({
  path: z.string(),
  item: z.optional(z.string()),
  label: labelSchema,
  help: z.optional(labelSchema),
  emptyLabel: z.optional(labelSchema),
  rule: z.object({
    type: z.string(),
    required: z.boolean(),
    unit: z.optional(z.string()),
    many: z.optional(z.boolean()),
    decimals: z.optional(z.number()),
    min: z.optional(z.number()),
    max: z.optional(z.number()),
    pattern: z.optional(z.string()),
    inKey: z.optional(z.boolean()),
    options: z.optional(
      z.array(
        z.object({
          id: z.string(),
          label: labelSchema,
          short: z.optional(labelSchema),
          active: z.boolean(),
        }),
      ),
    ),
  }),
})
/** The window a record is added in (form/types.ts, where each part is explained). */
const formShape = z.object({
  recordType: z.string(),
  recordLabel: labelSchema,
  label: labelSchema,
  description: z.optional(labelSchema),
  sections: z.array(
    z.object({
      label: z.optional(labelSchema),
      folded: z.optional(z.literal(true)),
      fields: z.array(formFieldShape),
    }),
  ),
  ranges: z.array(z.object({ label: labelSchema, from: z.string(), to: z.string() })),
  oneOf: z.array(z.string()),
  sentence: z.nullable(
    z.object({
      parts: z.array(saidSchema),
      values: z.array(saidSchema),
      paths: z.array(z.string()),
      languages: z.array(z.string()),
    }),
  ),
  lookups: z.array(
    z.object({
      match: z.array(
        z.union([
          z.object({ same: z.string() }),
          z.object({ in: z.string() }),
          z.object({ from: z.optional(z.string()), to: z.optional(z.string()) }),
        ]),
      ),
      highest: z.boolean(),
    }),
  ),
  elsewhere: z.optional(z.array(z.object({ path: z.string(), item: z.optional(z.string()) }))),
})
/** zod says of a part that may be left out that it may also be undefined; in JSON it never is. */
const formSchema = formShape as unknown as z.ZodMiniType<FormDefinition>
const formField = formFieldShape as unknown as z.ZodMiniType<FormField>

/** The record that is opened from a cell its number was typed into (decision 0024, section 10.1). */
export const opensSchema = z.object({
  /** The type of the record. */
  type: z.string(),
  /** What one of them is called. */
  label: labelSchema,
  /** Where the number goes. */
  number: formField,
  /** The field for the record it stands on: the one the row names in the fields of `within`. */
  on: z.optional(z.string()),
  /** What is asked beside the number. */
  form: formSchema,
  /** The company of whoever opens records of their own only; `locked`: they can name no other. */
  preset: z.optional(
    z.object({ path: z.string(), value: z.string(), locked: z.optional(z.literal(true)) }),
  ),
})

/**
 * What a cell takes, of a column this person types into (decision 0024, section 7) and of a field of a card. A hint:
 * what may be written in one row its `can` says, and the server decides when it is written.
 */
export const writeSchema = z.object({
  /** Where a request writes it (grid/write/cell-spot.ts). */
  field: z.string(),
  item: z.optional(z.string()),
  slot: z.optional(z.number()),
  link: z.optional(z.literal(true)),
  many: z.optional(z.literal(true)),
  key: z.optional(z.literal(true)),
  /** It says whose the row is; left out by a server from before that was told, and then nobody guesses it. */
  owner: z.optional(z.literal(true)),
  shares: z.optional(z.literal(true)),
  /** The day of something that was done: one that is still to come is warned of, and kept all the same. */
  happened: z.optional(z.literal(true)),
  /** It cannot be emptied. */
  required: z.boolean(),
  /** Only a new row takes it, or only one that is there. */
  only: z.optional(z.enum(['create', 'update'])),
  /** The links carry fields of their own: they are not changed in a cell. */
  through: z.optional(z.literal(true)),
  /** Fields of the other links the list of this one is narrowed by; sent as `with`. */
  within: z.optional(z.array(z.string())),
  decimals: z.optional(z.number()),
  /** Of a number. */
  min: z.optional(z.number()),
  /** Of a number; of a text its length. */
  max: z.optional(z.number()),
  pattern: z.optional(z.string()),
  /** Only of a link this person can open such a record from; left out: they do not. */
  opens: z.optional(opensSchema),
})

const columnSchema = z.object({
  /** Where the value stands, as the view writes it; also the name of the column. */
  path: z.string(),
  /** Under the upper heading; alone it may not say enough. */
  label: labelSchema,
  /** Wherever the column stands by itself. */
  name: labelSchema,
  type: z.string(),
  /** The heading over this column and its neighbours of the same id. */
  top: z.optional(z.object({ id: z.string(), label: labelSchema, short: z.optional(labelSchema) })),
  unit: z.optional(z.string()),
  /** The option list its values come from: one of `lists`. */
  list: z.optional(z.string()),
  /** Only in a group that opens folded: whether the column is seen while it is. */
  summary: z.optional(z.boolean()),
  /** What an empty cell says ("All"). */
  emptyLabel: z.optional(labelSchema),
  frozen: z.optional(z.boolean()),
  /** It starts hidden for everybody (decision 0031, 6b-6). */
  hidden: z.optional(z.literal(true)),
  /** Added to a group: where a person's own order does not name it, it is the last under its heading. */
  comesLast: z.optional(z.literal(true)),
  /**
   * A part of the number people know the record by, whoever writes it: what is pasted finds its row by it
   * (decision 0027, section 11). Either every part is a column, or none is said to be one.
   */
  key: z.optional(z.literal(true)),
  /** With `key`: which part, from 0. */
  keyPlace: z.optional(z.number()),
  /** With `key`: a record may be without it. */
  optional: z.optional(z.literal(true)),
  sort: z.optional(z.boolean()),
  filter: z.optional(z.boolean()),
  /** Its cells are empty in every row, because this part of the program does not work yet. */
  later: z.optional(z.enum(LATER_PARTS)),
  /** Left out: this person types into no cell of it. */
  write: z.optional(writeSchema),
  /** What a file may write into it, although no cell takes anything (decision 0034, section 5). */
  load: z.optional(z.omit(writeSchema, { required: true })),
  /** Fields a yes is given to all at once, of whoever has to ask for it (decision 0034, section 7). */
  together: z.optional(z.array(z.string())),
})

/** How a row is added under the table; the paths are those of columns. */
const createSchema = z.object({
  /** What one of the records is called. */
  label: labelSchema,
  /** What comes along from the row before; `with` is emptied when another record is linked there. */
  /** `gives`: of those in `with` the ones that begin with what the record linked at `path` has. */
  carry: z.array(
    z.object({
      ...{ path: z.string(), with: z.optional(z.array(z.string())) },
      gives: z.optional(z.array(z.object({ path: z.string(), from: z.string() }))),
    }),
  ),
  /** One more than in the row before. */
  next: z.optional(z.string()),
  /** Written by the server when nothing is said; `locked`: this person cannot say anything else. */
  preset: z.array(
    z.object({ path: z.string(), value: z.unknown(), locked: z.optional(z.literal(true)) }),
  ),
  /** A rule fills it in: it is sent only when somebody has typed it into the row (decision 0030). */
  byRule: z.optional(z.array(z.string())),
})

/** Records of another type that the rows of a file write as well, each linked to that of its row (view-then.ts). */
const thenSchema = z.union([
  /** The person sees them and may not upload them. */
  z.object({ label: labelSchema, isClosed: z.literal(true) }),
  z.object({
    /** What one of them is called. */
    label: labelSchema,
    type: z.string(),
    entry: z.object({
      id: z.string(),
      label: labelSchema,
      mode: z.literal('upsert'),
      match: z.array(z.string()),
      columns: z.record(z.string(), z.string()),
      submits: z.literal(false),
      isNumbered: z.boolean(),
    }),
    /** The record of the row is written into it; no heading is put to it. */
    link: columnSchema,
    /** Their options are in `lists` of the table. */
    columns: z.array(columnSchema),
    rights: z.object({ canCreate: z.boolean(), canUpdate: z.boolean() }),
  }),
])

/** What a file is uploaded with (decision 0034, section 1). */
const importsSchema = z.object({
  /** In the order of the view. */
  entries: z.array(
    z.object({
      id: z.string(),
      label: labelSchema,
      mode: z.enum(['insert', 'update', 'upsert']),
      /** The fields a row finds its record by. */
      match: z.array(z.string()),
      /** Heading -> path: the words the entry knows its columns by. */
      columns: z.record(z.string(), z.string()),
      /** It sends the records to a step afterwards. */
      submits: z.boolean(),
      /** The program gives a part of `match`. */
      isNumbered: z.boolean(),
      /** Holder -> the link whose number is written for it; left out: there is none. */
      standIn: z.optional(z.record(z.string(), z.string())),
      /** The project was set up before an entry could say what it opens; nobody can open anything by it. */
      isFromBefore: z.optional(z.literal(true)),
      /** Links whose records the file may open (import/entry.ts); left out by a server from before that was told. */
      open: z.optional(
        z.object({
          day: z.nullable(z.string()),
          links: z.array(
            z.object({
              path: z.string(),
              type: z.string(),
              label: labelSchema,
              key: z.array(z.object({ field: z.string(), from: z.nullable(z.string()) })),
              values: z.array(
                z.object({
                  field: z.string(),
                  from: z.string(),
                  label: labelSchema,
                  isOwner: z.optional(z.literal(true)),
                }),
              ),
              asks: z.array(z.object({ field: z.string(), label: labelSchema })),
            }),
          ),
        }),
      ),
      /** The import that reads the same rows again; left out: there is none, or the person is told of none. */
      then: z.optional(thenSchema),
    }),
  ),
  /** `import` together with this one in one permit. */
  rights: z.object({ canCreate: z.boolean(), canUpdate: z.boolean() }),
  /** What the entries fill and the table does not show; their options are in `lists`. */
  others: z.array(columnSchema),
})

/** How this person has arranged the table on their own screen (decision 0021, section 2). */
const arrangementSchema = z.object({
  /** Paths of every column that is hidden on this screen, also of those that start hidden for everybody. */
  hidden: z.array(z.string()),
  /** Paths; empty: in the order of `columns`. */
  order: z.array(z.string()),
  /** Ids of upper headings whose group stands open, though it opens folded. */
  open: z.array(z.string()),
  /** Low rows. */
  dense: z.boolean(),
  /** The arrangement for everybody has changed since: what they had moved and hidden here counts no more. */
  wasReset: z.optional(z.literal(true)),
})

/** What may be marked in the records, of a table and of a card (decision 0034, section 9). */
export const marksSchema = {
  /** Files are uploaded into them: a text that does not fit its field may stand there. */
  texts: z.optional(z.literal(true)),
  /** What each rule this person is told of says of a value that is to be looked at; left out: there is none. */
  doubts: z.optional(z.record(z.string(), labelSchema)),
}

const viewSchema = z.object({
  id: z.string(),
  /** Of the person's rights, not of the rows: another one means that what is kept was read with others. */
  stamp: z.string(),
  /** Whose rights they are: not always those of the person the page was opened by. */
  person: z.string(),
  recordType: z.string(),
  label: labelSchema,
  edit: z.enum(EDIT_MODES),
  /** Which arrangement everybody has (decision 0031, 6b-6); null: nobody has made one. */
  layout: z._default(z.nullable(z.string()), null),
  /** Whether its records have a number, which is what a search looks in. */
  search: z.optional(z.boolean()),
  columns: z.array(columnSchema),
  /** What `filters` and `sort` name and the table does not show. */
  others: z.optional(z.array(columnSchema)),
  lists: z.record(z.string(), z.array(optionSchema)),
  filters: z.array(z.string()),
  /** `uploads`: an upload says at its end how many records are in it (decision 0034, section 5). */
  saved: z.array(
    z.object({ id: z.string(), label: labelSchema, uploads: z.optional(z.literal(true)) }),
  ),
  ...marksSchema,
  sort: z.array(z.object({ path: z.string(), desc: z.optional(z.boolean()) })),
  /** Why the rows may not be what the table is for; said above it, with rows and without. */
  waits: z.nullable(z.enum(TABLE_WAITS)),
  /** With 'rules': the kinds of record they are for, as far as this person reads them. */
  appliesTo: z.optional(z.array(labelSchema)),
  /** This person can put the rules of the table to the records that stand (decision 0030, section 5). */
  fills: z.optional(z.literal(true)),
  /** This person may delete records here and bring them back; which of them, each row says (`can.delete`). */
  bin: z.optional(z.literal(true)),
  /** This person may change the table for everybody in the project (decision 0031). */
  design: z.optional(z.literal(true)),
  /** How a record is added here; null: this person adds none. */
  form: z.nullable(formSchema),
  /** Left out: this person adds no row under the table. */
  create: z.optional(createSchema),
  /** Null: this person uploads no file here; so also from a server of before. */
  imports: z._default(z.nullable(importsSchema), null),
  /** The columns this person may take out to Excel, in the order of the view (decision 0035); null: none, no button. */
  exports: z._default(z.nullable(z.object({ columns: z.array(z.string()) })), null),
  arrangement: arrangementSchema,
})

export type TableColumn = z.infer<typeof columnSchema>
export type CellWrite = z.infer<typeof writeSchema>
export type TableOption = z.infer<typeof optionSchema>
export type TableView = z.infer<typeof viewSchema>

/** What an arrangement for everybody is begun from (decision 0031, 6b-6); also what is closed to the person's own role. */
const layoutSchema = z.object({
  /** Every column of the table, in the order everybody finds them in. */
  columns: z.array(
    z.object({
      path: z.string(),
      label: labelSchema,
      /** The heading over it and its neighbours. */
      top: z.optional(z.object({ id: z.string(), label: labelSchema })),
      /** Stays at the left: it is neither moved nor hidden. */
      frozen: z.optional(z.literal(true)),
      /** No new row is saved without it: it is moved, and not hidden. */
      needed: z.optional(z.literal(true)),
    }),
  ),
  /** The paths of those that start hidden. */
  hidden: z.array(z.string()),
  /** The paths in the order the table was made with. */
  ready: z.array(z.string()),
})
const layoutCountsSchema = z.object({ moved: z.number(), hidden: z.number(), shown: z.number() })

/** What "Tabloyu düzenle" opens with (decision 0031). */
const designSchema = z.object({
  /** Of the definition it was read from: a change says which one it is for. */
  baseVersionId: z.string(),
  /** The definition does not pass the rules of today: nothing can be changed in it. */
  isOutdated: z.boolean(),
  /** What a new column can stand to the right of, from the left; a group is one of them. */
  places: z.array(z.object({ after: z.string(), label: labelSchema })),
  /** Every column as the table writes it, from the left, then those other modules have added. */
  columns: z.array(
    z.object({
      /** What a change of its name asks for; null: that cannot be changed here. */
      field: z.nullable(z.string()),
      place: z.string(),
      label: labelSchema,
      /** A part of the number people know the record by. */
      isKey: z.optional(z.literal(true)),
      /** Added in the project. */
      isCustom: z.optional(z.literal(true)),
      /**
       * With a null field, why: it is the heading over several columns, or one of several that show the same field; it
       * is of a linked record; or the program keeps it.
       */
      why: z.optional(z.enum(['heading', 'repeated', 'linked', 'program'])),
      /** Of a column of a linked record: the table that renames it, as the menu calls it. */
      of: z.optional(labelSchema),
      /** Of a place of a link: the field, whose places are changed together (6b-5). */
      places: z.optional(z.string()),
      /** Of the heading of a group: whether a field can be added to it (6b-5). */
      group: z.optional(z.object({ id: z.string(), isOpen: z.boolean() })),
    }),
  ),
  /** What the options of a new column can be taken from, in no order; left out: by a server of before. */
  lists: z.optional(
    z.array(z.object({ id: z.string(), label: labelSchema, options: z.array(labelSchema) })),
  ),
  /** As everybody finds the table, and what of it can be changed. */
  layout: z._default(layoutSchema, { columns: [], hidden: [], ready: [] }),
  /** How many columns were taken away from these records and can come back, in whichever table that was. */
  archived: z.number(),
  /** The last change of the project when it was made here; null: another one, or none. */
  undo: z.nullable(
    z.object({
      patchId: z.string(),
      /** What was done. */
      is: z.enum(['add', 'rename', 'archive', 'restore', 'arrange', 'options', 'places']),
      /** The column, as it is called now, or was when it was taken away; no name with 'arrange', which is of many. */
      label: z._default(labelSchema, {}),
      /** With 'rename': as it was called before. */
      was: z.optional(z.nullable(labelSchema)),
      /** With 'arrange': of how many columns. */
      counts: z.optional(layoutCountsSchema),
      at: z.string(),
      /** Something was written into the column, or an option was used, that was added: it cannot be taken back. */
      isUsed: z.boolean(),
      /** An option that was turned on is in a rule table by now, and undoing would turn it off; left out: no. */
      isKept: z.optional(z.boolean()),
      /** With 'add': it was added to a group, and is no column by itself. */
      isInGroup: z.optional(z.literal(true)),
    }),
  ),
})
const namedRolesSchema = z.array(z.object({ role: z.string(), label: labelSchema }))
/** What a role outside the house can be given of a new column; 'write' is seeing it as well. */
const columnRightSchema = z.enum(['see', 'write'])
const outsideRoleSchema = z.object({
  role: z.string(),
  label: labelSchema,
  /** On which records it sees it: those of its own company, those given to the person, or all. */
  reach: z.enum(['own', 'assigned', 'all']),
  /** What this person can open to it; empty: nothing. */
  may: z.array(columnRightSchema),
  /** What it has of the column as it was asked for. */
  gets: z.enum(['see', 'write', 'nothing']),
})
const effectSchema = z.object({
  table: labelSchema,
  after: labelSchema,
  /** The roles that read these records: whoever writes the column sees it too. */
  sees: namedRolesSchema,
  writes: namedRolesSchema,
  hidden: namedRolesSchema,
  /** Those of the three lists that are not of the house; left out: by a server of before. */
  outside: z.optional(z.array(outsideRoleSchema)),
  /** The rows are rules: they do not look at the new column. */
  isRuleTable: z.boolean(),
  /** From then on the installation of the packages cannot be taken back. */
  endsInstallUndo: z.boolean(),
})
/** A field that is added to a group: a column in each of its items (6b-5), which has no one column to its left. */
const groupEffectSchema = z.extend(z.omit(effectSchema, { after: true }), {
  kind: z.literal('group_field'),
  group: labelSchema,
  /** What it is called in each item. */
  names: z.array(labelSchema),
  tables: z.array(labelSchema),
})
const appliedSchema = z.object({
  result: z.literal('applied'),
  change: z.object({
    id: z.string(),
    versionId: z.string(),
    /** The column, as the table names it; empty: the change was of the whole table. */
    field: z._default(z.string(), ''),
    at: z.string(),
  }),
})
const addedSchema = z.union([
  z.object({ result: z.literal('effect'), effect: groupEffectSchema }),
  z.object({ result: z.literal('effect'), effect: effectSchema }),
  appliedSchema,
])

/** The options of a column somebody can change (decision 0031, 6b-4); in every table that uses the list. */
const columnOptionsSchema = z.object({
  /** Something is kept for each option: only their names can be changed. */
  onlyNames: z.boolean(),
  /** So many options a list can have, those that are turned off among them. */
  limit: z.number(),
  tables: z.array(labelSchema),
  /** The rule tables that look things up by the list. */
  ruleTables: z.array(z.object({ label: labelSchema })),
  /** In their order. `keptBy`: why it cannot be turned off; also of one that is off already. */
  items: z.array(
    z.object({
      ...{ id: z.string(), label: labelSchema },
      ...{ isOpen: z.boolean(), keptBy: z.array(keptBySchema) },
    }),
  ),
})
const optionsEffectSchema = z.object({
  kind: z.literal('options'),
  renamed: z.array(
    z.object({
      ...{ was: labelSchema, label: labelSchema, filled: z.number() },
      usedIn: z.array(keptBySchema),
      /** The short name that goes with the old one. */
      losesShort: z.optional(labelSchema),
    }),
  ),
  added: z.array(labelSchema),
  closed: z.array(z.object({ label: labelSchema, filled: z.number() })),
  opened: z.array(labelSchema),
  onlyNames: z.boolean(),
  tables: z.array(labelSchema),
  ruleTables: z.array(z.object({ label: labelSchema })),
  endsInstallUndo: z.boolean(),
})
const optionsChangedSchema = z.union([
  z.object({ result: z.literal('effect'), effect: optionsEffectSchema }),
  appliedSchema,
])

/** The places of a link (decision 0031, 6b-5); a place is known by its number, which never changes. */
const columnPlacesSchema = z.object({
  limit: z.number(),
  /** By their number; where they stand in the table the columns say. */
  items: z.array(
    z.object({
      ...{ place: z.number(), group: z.nullable(labelSchema), label: labelSchema },
      /** Both together, as it is called elsewhere. */
      name: labelSchema,
      isInTable: z.boolean(),
      /** In how many records it is filled in, the bin not counted. */
      filled: z.number(),
      /** Something was written there once, whatever became of it. */
      isWritten: z.boolean(),
      /** Of the last one: what names it. */
      keptBy: z.array(keptBySchema),
    }),
  ),
})
const placesEffectSchema = z.object({
  kind: z.literal('places'),
  renamed: z.array(
    z.object({
      ...{ was: labelSchema, name: labelSchema, filled: z.number() },
      /** The headings of an import that fill it in. */
      imports: z.array(z.string()),
    }),
  ),
  /** `after`: what it really stands to the right of. */
  added: z.array(z.object({ name: labelSchema, after: z.nullable(labelSchema) })),
  removed: z.nullable(z.object({ name: labelSchema, imports: z.array(z.string()) })),
  /** Columns that were there and come to stand elsewhere; also places of the same link. */
  moved: z.array(labelSchema),
  ...{ sees: namedRolesSchema, writes: namedRolesSchema },
  tables: z.array(labelSchema),
  endsInstallUndo: z.boolean(),
})
const placesChangedSchema = z.union([
  z.object({ result: z.literal('effect'), effect: placesEffectSchema }),
  appliedSchema,
])

/** What the page of one column shows. */
const columnPageSchema = z.object({
  field: z.string(),
  label: labelSchema,
  type: z.string(),
  unit: z.optional(z.string()),
  isCustom: z.boolean(),
  /** Of the roles that read these records. */
  sees: namedRolesSchema,
  /** In how many records of the project, the bin not counted; null: the program works it out. */
  filled: z.nullable(z.number()),
  /** Whether it can be taken away; if not, all that keeps it. */
  removal: z.object({ isAllowed: z.boolean(), places: z.array(keptBySchema) }),
  /** Left out: nothing is chosen from a list here, or not by anybody. */
  options: z.optional(columnOptionsSchema),
  /** Only of a link with places. */
  places: z.optional(columnPlacesSchema),
})
const renameEffectSchema = z.object({
  kind: z.literal('rename'),
  label: labelSchema,
  was: labelSchema,
  /** Every table that is read differently afterwards. */
  tables: z.array(labelSchema),
  endsInstallUndo: z.boolean(),
})
const renamedSchema = z.union([
  z.object({ result: z.literal('effect'), effect: renameEffectSchema }),
  appliedSchema,
])

/** Of a column that is taken away, and of one that comes back. */
const standingEffectSchema = z.object({
  kind: z.enum(['archive', 'restore']),
  label: labelSchema,
  /** Every table it goes from, or comes back to. */
  tables: z.array(labelSchema),
  places: z.array(z.enum(['filter', 'form', 'queue'])),
  /** Of the roles that read these records, while the column is there. */
  sees: namedRolesSchema,
  hidden: namedRolesSchema,
  /** The places it stood in that are not there any more. */
  skipped: z.number(),
  endsInstallUndo: z.boolean(),
})
const standingSchema = z.union([
  z.object({ result: z.literal('effect'), effect: standingEffectSchema }),
  appliedSchema,
])
const namedColumnsSchema = z.array(z.object({ path: z.string(), label: labelSchema }))
/** Of another arrangement for everybody. */
const arrangeEffectSchema = z.object({
  kind: z.literal('arrange'),
  table: labelSchema,
  /** As few as it can be, from the left; a heading that is moved is one of them. */
  moved: z.array(
    z.object({
      path: z.string(),
      label: labelSchema,
      /** What it stands to the right of now; null: it is the first that scrolls, or the first under its heading. */
      after: z.nullable(labelSchema),
      /** It was moved under this heading. */
      within: z.optional(labelSchema),
    }),
  ),
  hidden: namedColumnsSchema,
  /** Open again. */
  shown: namedColumnsSchema,
  /** Of `hidden` those that are still filled in when a row is added. */
  filledUnseen: namedColumnsSchema,
  endsInstallUndo: z.boolean(),
})
const arrangedSchema = z.union([
  z.object({ result: z.literal('effect'), effect: arrangeEffectSchema }),
  appliedSchema,
])
const archivedColumnsSchema = z.object({
  /** Of the definition the list is of: bringing one back says which one it is for. */
  baseVersionId: z.string(),
  /** The one that went last first. */
  columns: z.array(
    z.object({
      field: z.string(),
      label: labelSchema,
      type: z.string(),
      unit: z.optional(z.string()),
      /** As on the page of a column. */
      filled: z.nullable(z.number()),
      /** Null: it was taken away in the project the template was saved from, and came with it. */
      at: z.nullable(z.string()),
      /** Who took it away; null: they have no name here any more. */
      by: z.nullable(z.string()),
      /** Another column is called that by now: it comes back under another name. */
      isNameTaken: z.boolean(),
    }),
  ),
})

export type TableDesign = z.infer<typeof designSchema>
export type DesignColumn = TableDesign['columns'][number]
export type TableLayout = TableDesign['layout']
export type LayoutColumn = TableLayout['columns'][number]
export type LayoutCounts = z.infer<typeof layoutCountsSchema>
export type ArrangeEffect = z.infer<typeof arrangeEffectSchema>
export type ArrangedColumns = z.infer<typeof arrangedSchema>
export type ColumnPage = z.infer<typeof columnPageSchema>
export type ColumnOptions = z.infer<typeof columnOptionsSchema>
export type GroupEffect = z.infer<typeof groupEffectSchema>
export type ColumnPlaces = z.infer<typeof columnPlacesSchema>
export type PlacesEffect = z.infer<typeof placesEffectSchema>
export type PlacesChanged = z.infer<typeof placesChangedSchema>
export type OptionsEffect = z.infer<typeof optionsEffectSchema>
export type OptionsChanged = z.infer<typeof optionsChangedSchema>
export type RenameEffect = z.infer<typeof renameEffectSchema>
export type RenamedColumn = z.infer<typeof renamedSchema>
export type StandingEffect = z.infer<typeof standingEffectSchema>
export type StandingColumn = z.infer<typeof standingSchema>
export type ArchivedColumns = z.infer<typeof archivedColumnsSchema>
export type ColumnEffect = z.infer<typeof effectSchema>
export type AppliedColumn = z.infer<typeof appliedSchema>['change']
export type AddedColumn = z.infer<typeof addedSchema>

export type ColumnType = 'text' | 'number' | 'date' | 'boolean' | 'choice' | 'user' | 'party'
/** A column somebody asks for: what it is, and never what it is called by inside. */
export interface NewColumn {
  readonly label: string
  readonly type: ColumnType
  /** One of `places`. */
  readonly after: string
  readonly unit?: string
  readonly decimals?: number
  readonly happened?: true
  /** Of 'choice', one of the two: a list of `lists`, or the names of its own options. */
  readonly list?: string
  readonly options?: readonly string[]
}
export type ColumnRight = z.infer<typeof columnRightSchema>
/** What a role outside the house gets of a new column; one that is not named gets nothing. */
export interface OpenColumn {
  readonly role: string
  readonly may: ColumnRight
}

/** What is changed of the options of a list, all at once; each part may be empty. */
export interface OptionsAsked {
  readonly names: readonly { readonly option: string; readonly label: string }[]
  /** At the end of the list, in this order. */
  readonly added: readonly string[]
  readonly closed: readonly string[]
  readonly opened: readonly string[]
}

/** What is changed of the places of a link, all at once. */
export interface PlacesAsked {
  /** Only what is another one: what is left out stays as it is in every language. An empty `group`: none. */
  readonly names: readonly {
    readonly place: number
    readonly group?: string
    readonly label?: string
  }[]
  /** `after`: what it stands to the right of, as `places` of the design says it. */
  readonly added: readonly {
    readonly group: string
    readonly label: string
    readonly after: string
  }[]
  readonly removesLast: boolean
}

export interface ViewsClient {
  /** How a card is arranged for everybody (decision 0032, 7c). */
  readonly cards: CardDesignClient
  /** not_found: the table is not in the menu of this person, or there is none. */
  view(projectId: string, viewId: string): Promise<ApiResult<TableView>>
  /**
   * Keeps all in which the person differs from everybody in place of what was kept before; the last one wins, but for
   * one made on an arrangement for everybody that is no more. `person`: for whom the page was opened. person_changed:
   * another tab has signed in as somebody else.
   */
  saveArrangement(
    projectId: string,
    viewId: string,
    asked: { readonly person: string; readonly arrangement: OwnArrangement },
  ): Promise<ApiResult<unknown>>
  /**
   * not_found, forbidden: they may not, or not any more. `person`, of all of these: for whom the page was opened;
   * person_changed: another tab has signed in as somebody else, and nothing was done.
   */
  design(projectId: string, viewId: string, person: string): Promise<ApiResult<TableDesign>>
  /**
   * `confirmed: false` only says what it would do. One that was done before under the same `id` is answered as it was
   * then, and is not done again.
   */
  addColumn(
    projectId: string,
    viewId: string,
    asked: {
      readonly id: string
      readonly person: string
      readonly baseVersionId: string
      readonly column: NewColumn
      readonly confirmed: boolean
      /** Only with `confirmed`, and with one role at least: which can be opened the summary says. */
      readonly open?: readonly OpenColumn[]
    },
  ): Promise<ApiResult<AddedColumn>>
  /**
   * One column of `baseVersionId`; definition_changed: there is another definition by now. `field`: that of a column
   * whose name can be changed here.
   */
  column(
    projectId: string,
    viewId: string,
    asked: { readonly person: string; readonly baseVersionId: string; readonly field: string },
  ): Promise<ApiResult<ColumnPage>>
  /** Another name for a column; `confirmed` and `id` as for addColumn. */
  renameColumn(
    projectId: string,
    viewId: string,
    asked: {
      readonly id: string
      readonly person: string
      readonly baseVersionId: string
      readonly field: string
      readonly label: string
      readonly confirmed: boolean
    },
  ): Promise<ApiResult<RenamedColumn>>
  /** Takes a column away from everybody; what was written into it stays. column_not_removable: the project uses it. */
  archiveColumn(
    projectId: string,
    viewId: string,
    asked: {
      readonly id: string
      readonly person: string
      readonly baseVersionId: string
      readonly field: string
      readonly confirmed: boolean
    },
  ): Promise<ApiResult<StandingColumn>>
  /** Those that were taken away from the records of the table, from any of its tables. */
  archivedColumns(
    projectId: string,
    viewId: string,
    person: string,
  ): Promise<ApiResult<ArchivedColumns>>
  /** Brings one back; `label`: under another name, and only where its own is taken. */
  restoreColumn(
    projectId: string,
    viewId: string,
    asked: {
      readonly id: string
      readonly person: string
      readonly baseVersionId: string
      readonly field: string
      readonly label?: string
      readonly confirmed: boolean
    },
  ): Promise<ApiResult<StandingColumn>>
  /**
   * Another order for everybody, and which columns start hidden; what people have arranged on their own screens counts no
   * more. `order`: every column that can be moved, each once. validation_failed: one of `hidden` is needed, or is the
   * last that is seen, or nothing would change.
   */
  arrangeColumns(
    projectId: string,
    viewId: string,
    asked: {
      readonly id: string
      readonly person: string
      readonly baseVersionId: string
      readonly order: readonly string[]
      readonly hidden: readonly string[]
      /** What they took hold of: of two that changed places the summary names that one. */
      readonly taken?: readonly string[]
      readonly confirmed: boolean
    },
  ): Promise<ApiResult<ArrangedColumns>>
  /**
   * Other options for the list a column takes its values from, in every table that uses it; `confirmed` and `id` as for
   * addColumn. What an ApiError says besides is in its `optionRefusal`.
   */
  changeOptions(
    projectId: string,
    viewId: string,
    asked: OptionsAsked & {
      readonly id: string
      readonly person: string
      readonly baseVersionId: string
      readonly field: string
      readonly confirmed: boolean
    },
  ): Promise<ApiResult<OptionsChanged>>
  /** Other names for the places of a link, new ones and one less; `confirmed` and `id` as for addColumn. */
  changePlaces(
    projectId: string,
    viewId: string,
    asked: PlacesAsked & {
      readonly id: string
      readonly person: string
      readonly baseVersionId: string
      readonly field: string
      readonly confirmed: boolean
    },
  ): Promise<ApiResult<PlacesChanged>>
  /** As addColumn, a column in every item of the group. */
  addGroupField(
    projectId: string,
    viewId: string,
    group: string,
    asked: {
      readonly id: string
      readonly person: string
      readonly baseVersionId: string
      readonly column: Omit<NewColumn, 'after'>
      readonly confirmed: boolean
      readonly open?: readonly OpenColumn[]
    },
  ): Promise<ApiResult<AddedColumn>>
  /** Takes the last change back, whatever it was; `patchId`: that change. */
  revertColumn(
    projectId: string,
    viewId: string,
    asked: { readonly id: string; readonly person: string; readonly patchId: string },
  ): Promise<ApiResult<AppliedColumn>>
}

const segment = encodeURIComponent

export function createViewsClient(api: ApiClient): ViewsClient {
  const at = (projectId: string, viewId: string): string =>
    `/api/projects/${segment(projectId)}/views/${segment(viewId)}`
  return {
    cards: createCardDesignClient(api),
    view: (projectId, viewId) => api.request('GET', at(projectId, viewId), viewSchema),
    saveArrangement: (projectId, viewId, asked) =>
      api.request('POST', `${at(projectId, viewId)}/arrangement`, z.object({}), asked),
    design: (projectId, viewId, person) => {
      const path = `${at(projectId, viewId)}/design?person=${segment(person)}`
      return api.request('GET', path, designSchema)
    },
    addColumn: (projectId, viewId, asked) =>
      api.request('POST', `${at(projectId, viewId)}/columns`, addedSchema, asked),
    column: (projectId, viewId, { person, baseVersionId, field }) => {
      const query = `person=${segment(person)}&baseVersionId=${segment(baseVersionId)}`
      const path = `${at(projectId, viewId)}/columns/${segment(field)}?${query}`
      return api.request('GET', path, columnPageSchema)
    },
    renameColumn: (projectId, viewId, asked) =>
      api.request('POST', `${at(projectId, viewId)}/columns/rename`, renamedSchema, asked),
    archiveColumn: (projectId, viewId, asked) =>
      api.request('POST', `${at(projectId, viewId)}/columns/archive`, standingSchema, asked),
    archivedColumns: (projectId, viewId, person) => {
      const path = `${at(projectId, viewId)}/archived-columns?person=${segment(person)}`
      return api.request('GET', path, archivedColumnsSchema)
    },
    restoreColumn: (projectId, viewId, asked) =>
      api.request('POST', `${at(projectId, viewId)}/columns/restore`, standingSchema, asked),
    arrangeColumns: (projectId, viewId, asked) =>
      api.request('POST', `${at(projectId, viewId)}/layout`, arrangedSchema, asked),
    changeOptions: (projectId, viewId, asked) =>
      api.request('POST', `${at(projectId, viewId)}/columns/options`, optionsChangedSchema, asked),
    changePlaces: (projectId, viewId, asked) =>
      api.request('POST', `${at(projectId, viewId)}/columns/places`, placesChangedSchema, asked),
    addGroupField: (projectId, viewId, group, asked) =>
      api.request(
        'POST',
        `${at(projectId, viewId)}/groups/${segment(group)}/fields`,
        addedSchema,
        asked,
      ),
    revertColumn: async (projectId, viewId, asked) => {
      const path = `${at(projectId, viewId)}/columns/revert`
      const result = await api.request('POST', path, appliedSchema, asked)
      return result.ok ? { ok: true, data: result.data.change } : result
    },
  }
}
