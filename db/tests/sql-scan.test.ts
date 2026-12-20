// The transaction-control scanner follows PostgreSQL's lexical rules where they decide what is
// hidden inside a comment, a string or a dollar-quoted body. Each case below was checked against
// a real PostgreSQL 18: where the scanner must report a COMMIT, the server does run it; the $ğ$
// tag is accepted by the server as a dollar quote.
import { describe, expect, it } from 'vitest'
import { transactionControlStatements } from '../src/sql-scan.ts'

describe('identifiers with non-ASCII characters (L1a)', () => {
  it('a non-ASCII identifier followed by $ does not open a dollar quote', () => {
    // PostgreSQL reads ğ$a$ and x$a$ as identifiers, so the COMMIT between them runs.
    expect(transactionControlStatements('select 1 as ğ$a$; commit; select 1 as x$a$;')).toEqual([
      'COMMIT',
    ])
  })

  it('a dollar tag may contain non-ASCII letters', () => {
    const sql = 'do $ğ$ begin perform 1; commit; end $ğ$; select 1;'
    expect(transactionControlStatements(sql)).toEqual([])
    expect(transactionControlStatements(`${sql} commit;`)).toEqual(['COMMIT'])
  })
})

describe('line comments end at a carriage return too (L1b)', () => {
  it('a -- comment ended by a lone \\r does not hide the next line', () => {
    expect(transactionControlStatements('select 1; -- note\rcommit;')).toEqual(['COMMIT'])
  })

  it('CRLF line endings still work', () => {
    expect(transactionControlStatements('select 1; -- commit;\r\nselect 2;')).toEqual([])
    expect(transactionControlStatements('select 1; -- note\r\ncommit;')).toEqual(['COMMIT'])
  })
})

describe('PREPARE TRANSACTION (L1)', () => {
  it('is reported; a plain PREPARE of a statement is not', () => {
    expect(transactionControlStatements(`select 1; prepare transaction 'x';`)).toEqual([
      'PREPARE TRANSACTION',
    ])
    expect(transactionControlStatements(`PREPARE /* c */ Transaction 'x'`)).toEqual([
      'PREPARE TRANSACTION',
    ])
    expect(transactionControlStatements('prepare q (int) as select $1;')).toEqual([])
  })

  it('COMMIT PREPARED and ROLLBACK PREPARED are reported by their first word', () => {
    expect(transactionControlStatements(`commit prepared 'x'; rollback prepared 'y';`)).toEqual([
      'COMMIT',
      'ROLLBACK',
    ])
  })

  it('ROLLBACK TO SAVEPOINT is still reported (documented false alarm)', () => {
    expect(transactionControlStatements('savepoint s; rollback to savepoint s;')).toEqual([
      'ROLLBACK',
    ])
  })
})
