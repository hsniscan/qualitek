import { z } from 'zod/mini'

// The answers of the upload of a file (decision 0034, its contract). The engine has the same as types; that the two stay
// alike is held by imports-schema.test.ts.

const count = z.number()
const text = z.string()
const orNull = z.nullable(text)
const byPath = z.record(text, text)

/** Refusals of a whole request of an upload; the others are those of every request that writes records. */
export const IMPORT_CODES = [
  'run_taken',
  'chunk_taken',
  'chunk_out_of_order',
  'not_resumable',
  'party_changed',
  'already_undone',
  'id_taken',
] as const

/** Why a row is not written. */
export const IMPORT_ROW_CODES = [
  'validation_failed',
  'not_found',
  'forbidden',
  'unknown_field',
  'field_read_only',
  'party_not_allowed',
  'required',
  'key_taken',
  'type_not_ready',
  'version_conflict',
  'record_deleted',
  'not_deleted',
  'record_linked',
  'target_deleted',
  'too_many_dependents',
  'no_create',
  'key_text',
  'party_unknown',
  'key_twice',
  'closed',
] as const

/** Null, all of them together: the person is neither told the name of the file nor may undo the upload. */
const told = z.nullable(count)

export const importRunSchema = z.object({
  id: text,
  type: text,
  status: z.enum(['writing', 'done', 'stopped', 'undoing', 'undone']),
  isStale: z.boolean(),
  lastPart: told,
  /** Null also when there is no part to undo any more. */
  nextUndo: told,
  planned: told,
  opened: told,
  changed: told,
  refused: told,
  texts: told,
  fileName: orNull,
  fileHash: orNull,
  canResume: z.boolean(),
  canUndo: z.boolean(),
  /** What the whole upload asked for and took back, whichever window sent it; left out: nothing. */
  asked: z.optional(
    z.object({ records: count, proposed: count, withdrawn: count, replaced: count }),
  ),
})
export type ImportRunView = z.infer<typeof importRunSchema>

const rowCode = z.enum(IMPORT_ROW_CODES)
/** The code of a field is any text here, as in every other refusal: one the page has no words for is told by its place. */
const fieldErrors = z.array(z.object({ path: text, code: text }))

export const chunkSchema = z.object({
  part: count,
  replayed: z.boolean(),
  written: z.array(z.object({ id: text, version: count })),
  unchanged: z.array(text),
  refused: z.array(z.object({ id: text, row: count, code: rowCode, fields: fieldErrors })),
  kept: z.array(z.object({ id: text, row: count, path: text })),
  proposed: count,
  left: z.optional(
    z.array(
      z.object({
        ...{ id: text, row: count, path: text },
        why: z.enum(['stands', 'waits', 'text', 'new']),
      }),
    ),
  ),
  withdrawn: z.optional(z.array(z.object({ id: text, row: count, path: text }))),
  replaced: z.optional(count),
  run: importRunSchema,
})

export const undoCheckSchema = z.object({
  ok: z.boolean(),
  next: z.nullable(count),
  changedSince: count,
  proposals: z.optional(z.object({ open: count, accepted: count, closed: count })),
})

export const undoSchema = z.object({
  part: count,
  replayed: z.boolean(),
  reverted: count,
  skipped: z.array(
    z.object({
      type: text,
      id: text,
      code: text,
      whole: z.boolean(),
      fields: z.array(z.object({ path: text, item: z.optional(text) })),
    }),
  ),
  partiesLeft: count,
  accepted: z.optional(count),
  run: importRunSchema,
})

const side = z.nullable(z.union([z.object({ value: z.json() }), z.object({ text })]))
/** Who asked for a value that waits; null: the person. */
const askedBy = z.nullable(
  z.union([z.object({ id: text, name: text }), z.object({ other: z.literal(true) })]),
)
const compared = {
  row: count,
  /** Of a list of links all of them, however many the cell names. */
  links: z.record(text, z.union([text, z.array(text)])),
  texts: byPath,
  many: z.array(z.object({ path: text, text, ids: z.array(text) })),
  kept: z.array(z.object({ path: text, text })),
  doubts: z.array(z.object({ path: text, rule: text })),
  /** Of a row of a file that was taken out of the table (decision 0035 §8a). */
  lost: z.optional(z.literal(true)),
  /** A copied row, and the record that an earlier upload of this file has opened for it. */
  fromFile: z.optional(z.literal(true)),
  /** Values that were deleted in the file and are not deleted here (§6). */
  notCleared: z.optional(
    z.array(
      z.object({
        path: text,
        why: z.enum(['number', 'required', 'party', 'loaded', 'hidden', 'no_right']),
      }),
    ),
  ),
  takenOut: z.optional(
    z.array(z.object({ path: text, links: z.array(z.object({ id: text, key: text })) })),
  ),
}
const whose = { party: z.optional(orNull) }
const found = { ...compared, ...whose, id: text, version: count, key: text }
export const compareAnswerSchema = z.discriminatedUnion('is', [
  z.object({
    ...{ ...compared, ...whose },
    is: z.literal('new'),
    similar: z.array(
      z.object({
        id: text,
        key: text,
        why: z.enum(['spelling', 'no_part', 'stand_in']),
        stoodIn: z.boolean(),
        canWrite: z.boolean(),
      }),
    ),
    leftOut: z.optional(z.array(text)),
  }),
  z.object({ ...compared, ...whose, is: z.literal('binned'), key: text }),
  z.object({ ...found, is: z.literal('same') }),
  z.object({
    ...found,
    is: z.literal('moved'),
    canRenumber: z.boolean(),
    canOpen: z.boolean(),
    holders: z.array(z.object({ id: text, version: count, key: text })),
  }),
  z.object({
    ...found,
    is: z.literal('differs'),
    formerKey: orNull,
    cells: z.array(
      z.object({
        path: text,
        now: side,
        next: side,
        /** What the text that stands there names besides, and would be gone (decision 0034 §4a). */
        drops: z.optional(z.array(text)),
        wasEmpty: z.boolean(),
        changedSince: z.boolean(),
        sinceUnknown: z.optional(z.literal(true)),
        /** An earlier upload of this file changed it, and the file has the value of before. */
        isAgain: z.optional(z.literal(true)),
        approval: z.nullable(z.enum(['fill', 'replace'])),
        /** Another value waits there, and goes for this one (decision 0034 §7). */
        waited: z.optional(z.object({ asked: side, by: askedBy })),
      }),
    ),
    /** Deleted in the file: only what the person chooses goes here as well (decision 0035 §6). */
    clears: z.optional(
      z.array(
        z.object({
          path: text,
          now: side,
          changedSince: z.boolean(),
          sinceUnknown: z.optional(z.literal(true)),
          isAgain: z.optional(z.literal(true)),
          approval: z.nullable(z.enum(['fill', 'replace'])),
          waited: z.optional(z.object({ asked: side, by: askedBy })),
          /** A rule writes the field, and may fill it again. */
          isOfRule: z.optional(z.literal(true)),
        }),
      ),
    ),
    locked: z.array(text),
    stands: z.optional(z.array(z.object({ path: text, now: side, next: side }))),
    waits: z.optional(z.array(text)),
    withdraws: z.optional(
      z.array(z.object({ path: text, now: side, asked: side, by: askedBy, next: side })),
    ),
  }),
  z.object({ ...compared, is: z.literal('refused'), code: rowCode, fields: fieldErrors }),
])
export const compareSchema = z.object({ rows: z.array(compareAnswerSchema) })
export type CompareAnswer = z.infer<typeof compareAnswerSchema>

export const opensSchema = z.object({
  types: z.array(
    z.object({
      type: text,
      canOpen: z.boolean(),
      roles: z.nullable(z.array(z.object({ tr: text, en: text }))),
    }),
  ),
  opens: z.array(
    z.object({
      id: text,
      similar: z.array(z.object({ id: text, key: text })),
      like: z.array(text),
      required: z.array(text),
      code: orNull,
    }),
  ),
})
export type OpensAnswer = z.infer<typeof opensSchema>
const origin = z.enum(['person', 'name', 'suggested'])
/** Where the columns of a file went, and what was answered of it (decision 0034 §6). */
export const mappingDocumentSchema = z.object({
  form: z.literal(1),
  header_rows: z.union([z.literal(1), z.literal(2)]),
  columns: z.array(
    z.object({
      ...{ group: text, name: text, nth: count },
      ...{ left: orNull, left_gap: told, right: orNull, right_gap: told },
      ...{ path: orNull, place: orNull, origin },
    }),
  ),
  values: z.array(z.object({ path: text, text, to: z.json(), origin })),
  answers: z.array(z.object({ path: text, question: text, seen: text, answer: text, origin })),
  fixes: z.array(
    z.object({
      moves: z.array(z.object({ from: text, to: text })),
      choices: z.nullable(z.array(text)),
      ...{ answer: text, origin },
    }),
  ),
})
export type MappingDocument = z.infer<typeof mappingDocumentSchema>
export const savedMappingSchema = z.object({
  ...{ id: text, name: text, sheetName: orNull, headerHash: text, usedAt: text, version: count },
  document: mappingDocumentSchema,
})
export type SavedMapping = z.infer<typeof savedMappingSchema>
export const savedMappingsSchema = z.object({ mappings: z.array(savedMappingSchema) })
