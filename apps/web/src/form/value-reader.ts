import { errorText } from '../auth/FormAlert.tsx'
import { SERVER_ERROR_CODES, type ErrorCode } from '../api/contract.ts'
import { translator, type Locale } from '../messages.ts'
import { formText } from './messages-form.ts'

const isServerCode = (code: string): code is ErrorCode =>
  (SERVER_ERROR_CODES as readonly string[]).includes(code) || code === 'network_error'

/** Why a record was not saved, where it is not about one field of the window. */
export function saveText(code: string, locale: Locale): string {
  if (code === 'id_taken') return formText(locale, 'id_taken')
  if (!isServerCode(code)) return formText(locale, 'not_saved')
  return errorText(translator(locale), { code, retryAfterSeconds: null })
}
