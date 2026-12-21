// The label rule of the database in JavaScript: the display-name rule of auth_register
// (0007_auth.sql) and its general form qualitek_label_ok (0008_accounts_projects.sql), used for
// account and project names. The database tests check it against the database for every code
// point; the API validates with it, so a name the API accepts is a name the database accepts, and
// the other way round, on every code point both Unicode versions (Node's and PostgreSQL's) assign.
// On a code point only the newer one assigns, the database decides: when Node's Unicode is newer,
// the database refuses and the API answers with the field error; when Node's is older, the API
// refuses first with the same field error. Rule text: db/migrations/README.md.

/**
 * Characters a label may not contain, exactly as the database checks them after trimming ASCII
 * spaces (db/migrations/README.md): C0 and C1 controls and DEL, the soft hyphen (U+00AD), U+034F,
 * U+061C, U+180E, the zero width space (U+200B), the direction marks (U+200E, U+200F), line and
 * paragraph separators and direction embeddings and overrides (U+2028–U+202E), invisible
 * operators, direction isolates and other format characters (U+2060–U+206F), the byte order mark
 * (U+FEFF), interlinear annotation characters (U+FFF9–U+FFFB) and tag characters
 * (U+E0000–U+E007F). U+200C and U+200D (joiners) are allowed. NUL cannot reach PostgreSQL text at
 * all; callers that receive untrusted strings reject it separately.
 */
export const LABEL_FORBIDDEN =
  // eslint-disable-next-line no-control-regex, no-misleading-character-class -- control and combining characters are exactly what is rejected
  /[\u0001-\u001F\u007F-\u009F\u00AD\u034F\u061C\u180E\u200B\u200E\u200F\u2028-\u202E\u2060-\u206F\uFEFF\uFFF9-\uFFFB\u{E0000}-\u{E007F}]/u

/**
 * A letter or digit in any script, of which a label needs at least one: what PostgreSQL's builtin
 * `pg_unicode_fast` collation calls `[[:alnum:]]` (Unicode Alphabetic or decimal digit,
 * independent of the server's locale), except the four Hangul fillers (U+115F, U+1160, U+3164,
 * U+FFA0), which are Alphabetic but show nothing.
 */
export const LABEL_LETTER_OR_DIGIT = /(?![\u115F\u1160\u3164\uFFA0])[\p{Alphabetic}\p{Nd}]/u

/** Shortest label, in code points (char_length), after trimming. */
export const LABEL_MIN = 1

/** The display-name rule is the label rule with at most 100 code points. */
export const DISPLAY_NAME_FORBIDDEN = LABEL_FORBIDDEN
export const DISPLAY_NAME_LETTER_OR_DIGIT = LABEL_LETTER_OR_DIGIT
export const DISPLAY_NAME_MIN = LABEL_MIN
export const DISPLAY_NAME_MAX = 100

/** Longest account (firma hesabı) and project name, in code points (decision 0011). */
export const ACCOUNT_NAME_MAX = 120
export const PROJECT_NAME_MAX = 120

/** A label as the database stores it: ASCII spaces trimmed at both ends, nothing else. */
export const trimLabel = (value: string): string => value.replace(/^ +| +$/g, '')

/** The display name as auth_register stores it. */
export const trimDisplayName = trimLabel

/** Length in code points, as char_length counts it: an emoji sequence counts as several. */
// eslint-disable-next-line @typescript-eslint/no-misused-spread -- code points are what is counted
export const codePointLength = (value: string): number => [...value].length

/** qualitek_label_ok(value, max): the rule on the value as given, without trimming. */
export function labelOk(value: string, max: number): boolean {
  const length = codePointLength(value)
  return (
    length >= LABEL_MIN &&
    length <= max &&
    !LABEL_FORBIDDEN.test(value) &&
    LABEL_LETTER_OR_DIGIT.test(value)
  )
}

/** Whether the database functions accept the label: trimmed of ASCII spaces, then the rule. */
export const labelAccepted = (value: string, max: number): boolean => labelOk(trimLabel(value), max)

/** Whether auth_register accepts the display name. */
export const displayNameAccepted = (name: string): boolean => labelAccepted(name, DISPLAY_NAME_MAX)

/**
 * A project code as the database stores it (decision 0011 §2): an ASCII capital letter or digit,
 * then up to 19 of those, `_` or `-`. The database does not change the case; the API does, with
 * normaliseProjectCode, before it calls app_project_create.
 */
export const PROJECT_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,19}$/

/** ASCII letters to capitals; every other character as it is (Turkish i stays i, never İ). */
export const normaliseProjectCode = (code: string): string =>
  code.replace(/[a-z]/g, (letter) => letter.toUpperCase())

/** Whether app_project_create accepts the code as given (it does not normalise). */
export const projectCodeAccepted = (code: string): boolean => PROJECT_CODE_PATTERN.test(code)
