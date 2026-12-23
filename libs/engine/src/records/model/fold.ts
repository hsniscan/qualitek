/**
 * How two keys are compared (decision 0019 §3): the three letters i that Turkish and English write differently are one,
 * the other Turkish capitals and ASCII are made small, every dash is a hyphen. Nothing else changes: white space and
 * invisible characters are settled when a value is written. For comparing and searching only, never stored as a value.
 *
 * The twin of qualitek_fold (db/migrations/0026_record_core.sql), which makes record.key_match: a letter changed here
 * is changed there too. Both answer tests/fixtures/fold.json and are held against each other on every character.
 */
export const FROM =
  'İIıÇĞÖŞÜABCDEFGHJKLMNOPQRSTUVWXYZ' + '\u2010\u2011\u2012\u2013\u2014\u2015\u2212'
export const TO = 'iiiçğöşüabcdefghjklmnopqrstuvwxyz' + '-------'
/** None of them is a surrogate pair, so a place in one text is the same place in the other. */
const FOLDED: ReadonlyMap<string, string> = new Map(
  Array.from(FROM, (letter, i) => [letter, TO.charAt(i)]),
)

/** Letter by letter; toLowerCase would make two characters of İ and leave ı as it is. */
export const foldKey = (text: string): string =>
  text.replace(/[^a-z0-9]/gu, (letter) => FOLDED.get(letter) ?? letter)
