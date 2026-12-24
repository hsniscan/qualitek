// The number after another one (decision 0024, section 5): what is suggested to whoever enters fifty in a row.

/**
 * W04R1, W04-C2: a number with a letter and a single digit after it looks like one that was made from another number,
 * and the one after it would be made up. Nothing is suggested then: too seldom costs a few keys, too often a record
 * that was never there.
 */
const LOOKS_DERIVED = /\d[^\p{L}\d]*\p{L}{1,2}[^\p{L}\d]*[1-9]$/u

/** One more, with as many digits: W09 and W10, W099 and W100. Null: it does not end with a number. */
export function nextNumber(text: string): string | null {
  const [, before = '', digits] = /^(.*?)(\d+)$/su.exec(text.trim()) ?? []
  if (digits === undefined || LOOKS_DERIVED.test(text.trim())) return null
  return before + String(BigInt(digits) + 1n).padStart(digits.length, '0')
}
