// The display-name rule of auth_register (0007_auth.sql, db/migrations/README.md) in JavaScript.
// The database tests check it against the database for every code point; the API validates with
// it, so a name the API accepts is a name the database accepts, and the other way round.

/**
 * Characters a display name may not contain, exactly as auth_register checks them after trimming
 * ASCII spaces (db/migrations/README.md): C0 and C1 controls and DEL, the soft hyphen (U+00AD),
 * U+034F, U+061C, U+180E, the zero width space (U+200B), the direction marks (U+200E, U+200F),
 * line and paragraph separators and direction embeddings and overrides (U+2028–U+202E), invisible
 * operators, direction isolates and other format characters (U+2060–U+206F), the byte order mark
 * (U+FEFF), interlinear annotation characters (U+FFF9–U+FFFB) and tag characters
 * (U+E0000–U+E007F). U+200C and U+200D (joiners) are allowed. NUL cannot reach PostgreSQL text at
 * all; callers that receive untrusted strings reject it separately.
 */
export const DISPLAY_NAME_FORBIDDEN =
  // eslint-disable-next-line no-control-regex, no-misleading-character-class -- control and combining characters are exactly what is rejected
  /[\u0001-\u001F\u007F-\u009F\u00AD\u034F\u061C\u180E\u200B\u200E\u200F\u2028-\u202E\u2060-\u206F\uFEFF\uFFF9-\uFFFB\u{E0000}-\u{E007F}]/u

/**
 * A letter or digit in any script, as auth_register requires at least one: what PostgreSQL's
 * builtin `pg_unicode_fast` collation calls `[[:alnum:]]` (Unicode Alphabetic or decimal digit,
 * independent of the server's locale), except the four Hangul fillers (U+115F, U+1160, U+3164,
 * U+FFA0), which are Alphabetic but show nothing.
 */
export const DISPLAY_NAME_LETTER_OR_DIGIT = /(?![\u115F\u1160\u3164\uFFA0])[\p{Alphabetic}\p{Nd}]/u

/** Shortest and longest display name, in code points (char_length), after trimming. */
export const DISPLAY_NAME_MIN = 1
export const DISPLAY_NAME_MAX = 100

/** The display name as auth_register stores it: ASCII spaces trimmed at both ends, nothing else. */
export const trimDisplayName = (name: string): string => name.replace(/^ +| +$/g, '')

/** Length in code points, as char_length counts it: an emoji sequence counts as several. */
// eslint-disable-next-line @typescript-eslint/no-misused-spread -- code points are what is counted
export const codePointLength = (value: string): number => [...value].length

/** Whether auth_register accepts the display name. */
export function displayNameAccepted(name: string): boolean {
  const trimmed = trimDisplayName(name)
  const length = codePointLength(trimmed)
  return (
    length >= DISPLAY_NAME_MIN &&
    length <= DISPLAY_NAME_MAX &&
    !DISPLAY_NAME_FORBIDDEN.test(trimmed) &&
    DISPLAY_NAME_LETTER_OR_DIGIT.test(trimmed)
  )
}
