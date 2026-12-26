import { errorText } from '../auth/FormAlert.tsx'
import { SERVER_ERROR_CODES, type ErrorCode } from '../api/contract.ts'
import { refusalText, type RefusalCode } from '../grid/write/refusal-text.ts'
import { translator, type Locale } from '../messages.ts'
import type { ChangeSeen } from './change-run.ts'
import { formText } from './messages-form.ts'

const isServerCode = (code: string): code is ErrorCode =>
  (SERVER_ERROR_CODES as readonly string[]).includes(code)

/** No answer, or none that says what became of the record: it may have been saved. */
const UNKNOWN: ReadonlySet<string> = new Set(['network_error', 'unknown_error', 'internal_error'])
export const isOutcomeUnknown = (code: string): boolean => UNKNOWN.has(code)

/** Trying again does not help: said as the table says it. */
const AS_IN_THE_TABLE: ReadonlySet<string> = new Set<RefusalCode>([
  'closed_to_you',
  ...(['key_taken', 'type_not_ready', 'person_changed'] as const),
  ...(['project_archived', 'setup_pending', 'forbidden'] as const),
])

/**
 * The same of one that is changed; null: nothing is said. `marks`: how many fields are marked that somebody else has
 * changed; on a phone most of them are out of sight.
 */
export function changeText(
  {
    stage,
    code,
    was,
    marks,
  }: {
    readonly stage: ChangeSeen['stage'] | undefined
    readonly code: string | null
    readonly was: ChangeSeen['was']
    readonly marks: number
  },
  locale: Locale,
): string | null {
  if (stage === 'gone') return formText(locale, 'change_gone')
  if (stage === 'unread') return formText(locale, 'change_unread')
  // Also when it was read again before anything was sent.
  if (was !== null && (code === null || code === 'version_conflict'))
    return marks > 1
      ? formText(locale, 'change_conflict_many', { n: String(marks) })
      : formText(locale, marks === 1 ? 'change_conflict' : 'change_conflict_unseen')
  if (code === null) return null
  if (code === 'version_conflict') return formText(locale, 'not_saved')
  if (isOutcomeUnknown(code)) return formText(locale, 'change_unknown')
  if (code === 'person_changed') return formText(locale, 'change_other_person')
  if (code === 'forbidden') return formText(locale, 'change_forbidden')
  return saveText(code, locale)
}

/** Why a record was not saved, where it is not about one field of the window. */
export function saveText(code: string, locale: Locale): string {
  if (code === 'id_taken') return formText(locale, 'id_taken')
  if (isOutcomeUnknown(code)) return formText(locale, 'outcome_unknown')
  if (AS_IN_THE_TABLE.has(code)) {
    return refusalText(code as RefusalCode, { locale, rule: { type: 'text', required: false } })
      .text
  }
  if (!isServerCode(code)) return formText(locale, 'not_saved')
  return errorText(translator(locale), { code, retryAfterSeconds: null })
}
