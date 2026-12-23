import { errorText } from '../auth/FormAlert.tsx'
import { SERVER_ERROR_CODES, type ErrorCode } from '../api/contract.ts'
import { refusalText, type RefusalCode } from '../grid/write/refusal-text.ts'
import { translator, type Locale } from '../messages.ts'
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
