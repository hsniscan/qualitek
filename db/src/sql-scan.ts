// Finds top-level transaction control statements in a migration file. The runner wraps each file
// in its own transaction; a COMMIT inside the file would end that transaction early and leave the
// file half applied and unrecorded. The scanner skips comments (-- and nested /* */), string
// literals ('...', E'...'), quoted identifiers and dollar-quoted bodies with PostgreSQL's lexical
// rules (a line comment ends at \n or \r; any non-ASCII character is an identifier character and
// may appear in a dollar tag) and looks only at the first two words of each statement.
// Known false alarms, both harmless: SQL-standard function bodies (BEGIN ATOMIC ... END) are split
// at their inner semicolons and reported (migrations use $$-quoted bodies instead), and ROLLBACK TO
// SAVEPOINT is reported like ROLLBACK. Assumes standard_conforming_strings = on (the default).

const TRANSACTION_WORDS: ReadonlySet<string> = new Set([
  'begin',
  'start',
  'commit',
  'end',
  'rollback',
  'abort',
  'prepare',
])

/** PREPARE starts transaction control only as PREPARE TRANSACTION (two-phase commit). */
const SECOND_WORD_REQUIRED: Readonly<Record<string, string>> = { prepare: 'transaction' }

// PostgreSQL's scanner treats every byte >= 0x80 as an identifier character (ident_start,
// ident_cont, dolq_start, dolq_cont); in a JavaScript string that is every char above U+007F.
const isWordStart = (ch: string | undefined): boolean =>
  ch !== undefined && /[A-Za-z_\u0080-\uFFFF]/.test(ch)
const isWordChar = (ch: string | undefined): boolean =>
  ch !== undefined && /[A-Za-z0-9_$\u0080-\uFFFF]/.test(ch)
const DOLLAR_TAG = /^\$(?:[A-Za-z_\u0080-\uFFFF][A-Za-z0-9_\u0080-\uFFFF]*)?\$/

/** Index just past the end of the comment, string, quoted name or dollar body starting at i. */
function skipQuoted(sql: string, i: number): number {
  const ch = sql[i]
  const next = sql[i + 1]
  if (ch === '-' && next === '-') {
    let j = i + 2
    while (j < sql.length && sql[j] !== '\n' && sql[j] !== '\r') j += 1
    return Math.min(j + 1, sql.length)
  }
  if (ch === '/' && next === '*') {
    let depth = 1
    let j = i + 2
    while (j < sql.length && depth > 0) {
      if (sql.startsWith('/*', j)) {
        depth += 1
        j += 2
      } else if (sql.startsWith('*/', j)) {
        depth -= 1
        j += 2
      } else j += 1
    }
    return j
  }
  if (ch === "'" || ch === '"') {
    const escapes = ch === "'" && /[eE]/.test(sql[i - 1] ?? '') && !isWordChar(sql[i - 2])
    let j = i + 1
    while (j < sql.length) {
      if (escapes && sql[j] === '\\') j += 2
      else if (sql[j] === ch && sql[j + 1] === ch) j += 2
      else if (sql[j] === ch) return j + 1
      else j += 1
    }
    return j
  }
  if (ch === '$' && !isWordChar(sql[i - 1])) {
    const tag = DOLLAR_TAG.exec(sql.slice(i))?.[0]
    if (tag !== undefined) {
      const end = sql.indexOf(tag, i + tag.length)
      return end === -1 ? sql.length : end + tag.length
    }
  }
  return i
}

/**
 * The first two words of every top-level statement, lower-cased, in order. A statement whose text
 * does not start with a word (a string, a parenthesis) yields an empty list; a second word is
 * taken only when nothing but whitespace and comments separates it from the first.
 */
export function statementLeadingWords(sql: string): readonly (readonly string[])[] {
  const statements: string[][] = []
  // Words of the current statement while they are still leading; null once something else came.
  let current: string[] | null = []
  let i = 0
  const close = (): void => {
    if (current !== null && current.length > 0) statements.push(current)
  }
  while (i < sql.length) {
    const skipped = skipQuoted(sql, i)
    if (skipped !== i) {
      // A comment does not interrupt the leading words; a string or quoted name does.
      const ch = sql[i]
      if (!(ch === '-' || ch === '/')) current = finishLeading(current, statements)
      i = skipped
      continue
    }
    const ch = sql[i] ?? ''
    if (ch === ';') {
      close()
      current = []
      i += 1
    } else if (isWordStart(ch)) {
      let j = i + 1
      while (isWordChar(sql[j])) j += 1
      if (current !== null && current.length < 2) current.push(sql.slice(i, j).toLowerCase())
      else current = finishLeading(current, statements)
      i = j
    } else {
      if (!/\s/.test(ch)) current = finishLeading(current, statements)
      i += 1
    }
  }
  close()
  return statements
}

/** Ends the leading words of a statement: keeps what was collected, then collects nothing more. */
function finishLeading(current: string[] | null, statements: string[][]): null {
  if (current !== null && current.length > 0) statements.push(current)
  return null
}

/** Upper-cased leading keywords of the top-level transaction control statements in sql. */
export function transactionControlStatements(sql: string): readonly string[] {
  return statementLeadingWords(sql).flatMap(([first = '', second]) => {
    if (!TRANSACTION_WORDS.has(first)) return []
    const required = SECOND_WORD_REQUIRED[first]
    if (required === undefined) return [first.toUpperCase()]
    return second === required ? [`${first} ${second}`.toUpperCase()] : []
  })
}
