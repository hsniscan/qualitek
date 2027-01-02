import type { WindowDid } from './steps.ts'

// Why something was not undone (decision 0029, section 4). Each has a sentence in undo-text.ts: one without does not
// compile.

/** What the server says of a record or a field that it left as it is; several of them are one thing to the person. */
export const UNDO_SKIPS = {
  changed: 'changed',
  linked: 'linked',
  record_deleted: 'record_deleted',
  not_found: 'not_found',
  key_taken: 'key_taken',
  target_deleted: 'target_deleted',
  invalid: 'does_not_fit',
  too_many: 'does_not_fit',
  duplicate: 'does_not_fit',
  field_gone: 'does_not_fit',
  too_many_dependents: 'too_many_dependents',
  type_not_ready: 'type_not_ready',
} as const satisfies Readonly<Record<string, UndoCode>>

/** What it says of the whole request. */
export const UNDO_REFUSALS = {
  forbidden: 'forbidden',
  record_linked: 'linked',
  not_found: 'not_found',
  already_reverted: 'already_reverted',
  not_revertible: 'not_revertible',
  time_zone_unknown: 'time_zone_unknown',
  type_not_ready: 'type_not_ready',
} as const satisfies Readonly<Record<string, UndoCode>>

export const UNDO_CODES = [
  'changed',
  'linked',
  'record_deleted',
  'not_found',
  'key_taken',
  'target_deleted',
  'does_not_fit',
  'too_many_dependents',
  'type_not_ready',
  'time_zone_unknown',
  'forbidden',
  'already_reverted',
  'not_revertible',
  'program_error',
  // Known without the server.
  'undo_unknown',
  'write_unknown',
  'row_unsaved',
  'opening',
  'opening_unsure',
  'deletion_unsure',
  'return_unsure',
  'gone_before',
  'returning',
  'deleting',
  'still_in_bin',
  'returned_before',
  'back_unanswered',
  'not_returned',
  'still_there',
  'not_deleted',
  'changing',
  'change_unsure',
  'change_unsure_more',
  'not_changed',
  // Of a doubtful value that was said to be right (approval.ts).
  'approving',
  'approval_unsure',
  'approval_changed',
  'approval_forbidden',
  'approval_gone',
  'approval_busy',
  'approval_failed',
  'doubt_gone',
  // Of the rules that were put to the records that stand (rules-step.ts).
  'rules_applying',
  'rules_undoing',
  'rules_unsure',
  'rules_lost',
  'rules_undo_unsure',
  'rules_undo_lost',
  'rules_busy',
  'rules_again',
  'rules_none_left',
  'rules_before',
  'rules_refused',
  'rules_nothing_done',
  // A text was linked on many records at once: it is undone elsewhere.
  'bound',
  // So are values that were accepted.
  'accepted',
  // What waited was taken back with its button.
  'withdrawal',
  // A place is called something else than when it was typed (renamed-places.ts).
  'place_renamed',
  'no_longer',
  'box_open',
  'none',
] as const
export type UndoCode = (typeof UNDO_CODES)[number]

/** Asked for in a window that was left before the answer; of an approval always. */
export const UNDER_WAY = {
  ...({ deletion: 'deleting', return: 'returning', change: 'changing' } as const),
  approval: 'approving',
} as const satisfies Readonly<Record<WindowDid, UndoCode>>

/** Whatever is not known here is a mistake of the program. */
export const codeFrom = (codes: Readonly<Record<string, UndoCode>>, code: string): UndoCode =>
  Object.hasOwn(codes, code) ? (codes[code] ?? 'program_error') : 'program_error'
