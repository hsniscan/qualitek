// The comparison rule of helpers/unicode-agreement.ts on made-up inputs, so that the branch for
// different Unicode versions is exercised even where Node and PostgreSQL carry the same version.
// No database is used.
import { describe, expect, it } from 'vitest'
import {
  judgeAgreement,
  symmetricDifference,
  unassignedInJavaScript,
  type AgreementInput,
} from './helpers/unicode-agreement.ts'

const none = (): boolean => false
const among =
  (cps: readonly number[]) =>
  (cp: number): boolean =>
    cps.includes(cp)

const base: AgreementInput = {
  databaseVersion: '16.0',
  javascriptVersion: '17.0',
  database: [0x41, 0x42],
  javascript: [0x41, 0x42],
  unassignedInDatabase: none,
  unassignedInJavaScript: none,
}

describe('symmetricDifference', () => {
  it('lists the code points in exactly one list, ascending', () => {
    expect(symmetricDifference([1, 3, 5], [2, 3, 4])).toEqual([1, 2, 4, 5])
    expect(symmetricDifference([], [])).toEqual([])
    expect(symmetricDifference([7], [7])).toEqual([])
  })
})

describe('judgeAgreement', () => {
  it('identical sets pass on any versions', () => {
    expect(judgeAgreement(base).problem).toBeNull()
    expect(judgeAgreement({ ...base, javascriptVersion: '16.0' }).problem).toBeNull()
  })

  it('different versions: disagreement only on code points unassigned on one side passes', () => {
    const result = judgeAgreement({
      ...base,
      // JavaScript knows two newer letters the database does not; the database knows one that
      // JavaScript (an older runtime) does not.
      database: [0x41, 0x42, 0x300],
      javascript: [0x41, 0x42, 0x100, 0x200],
      unassignedInDatabase: among([0x100, 0x200]),
      unassignedInJavaScript: among([0x300]),
    })
    expect(result.disagreeing).toEqual([0x100, 0x200, 0x300])
    expect(result.unexplained).toEqual([])
    expect(result.problem).toBeNull()
  })

  it('different versions: one disagreement on a code point assigned on both sides fails', () => {
    const result = judgeAgreement({
      ...base,
      database: [0x41, 0x42],
      javascript: [0x41, 0x42, 0x100, 0x200],
      unassignedInDatabase: among([0x100]),
    })
    expect(result.unexplained).toEqual([0x200])
    expect(result.problem).toContain('2 code points differ')
    expect(result.problem).toContain('1 of them are not a letter only')
    expect(result.problem).toContain('U+0200')
  })

  it('different versions: a code point unassigned on both sides accepted by JavaScript fails', () => {
    const result = judgeAgreement({
      ...base,
      javascript: [0x41, 0x42, 0x378],
      unassignedInDatabase: among([0x378]),
      unassignedInJavaScript: among([0x378]),
    })
    expect(result.unexplained).toEqual([0x378])
    expect(result.problem).toContain('U+0378')
  })

  it('different versions: a code point unassigned on both sides accepted by the database fails', () => {
    const result = judgeAgreement({
      ...base,
      database: [0x41, 0x42, 0x378],
      unassignedInDatabase: among([0x378]),
      unassignedInJavaScript: among([0x378]),
    })
    expect(result.unexplained).toEqual([0x378])
  })

  it('different versions: the tolerance follows the side that accepted', () => {
    // JavaScript accepts a letter it does not assign while the database assigns it: wrong way round.
    const javascriptWrongWay = judgeAgreement({
      ...base,
      javascript: [0x41, 0x42, 0x100],
      unassignedInJavaScript: among([0x100]),
    })
    expect(javascriptWrongWay.unexplained).toEqual([0x100])
    // The database accepts a letter it does not assign while JavaScript assigns it: wrong way round.
    const databaseWrongWay = judgeAgreement({
      ...base,
      database: [0x41, 0x42, 0x100],
      unassignedInDatabase: among([0x100]),
    })
    expect(databaseWrongWay.unexplained).toEqual([0x100])
    // The legitimate cases: a newer letter accepted by the side whose version assigns it.
    expect(
      judgeAgreement({
        ...base,
        javascript: [0x41, 0x42, 0x100],
        unassignedInDatabase: among([0x100]),
      }).problem,
    ).toBeNull()
    expect(
      judgeAgreement({
        ...base,
        database: [0x41, 0x42, 0x100],
        unassignedInJavaScript: among([0x100]),
      }).problem,
    ).toBeNull()
  })

  it.each([
    ['', '16.0'],
    ['16.0', ''],
    ['unknown', '16.0'],
    ['16.0', 'unknown'],
    [' 16.0', '16.0'],
  ])('throws when a Unicode version is missing (database %j, JavaScript %j)', (db, js) => {
    expect(() => judgeAgreement({ ...base, databaseVersion: db, javascriptVersion: js })).toThrow(
      'Unicode version is missing or unreadable',
    )
  })

  it('same version: any disagreement fails, even on unassigned code points', () => {
    const result = judgeAgreement({
      ...base,
      javascriptVersion: '16.0',
      javascript: [0x41, 0x42, 0x100],
      unassignedInDatabase: among([0x100]),
      unassignedInJavaScript: among([0x100]),
    })
    expect(result.unexplained).toEqual([0x100])
    expect(result.problem).toContain('1 code points differ on the same Unicode version')
    expect(result.problem).toContain('U+0100')
  })

  it('lists at most 20 code points in the message', () => {
    const many = Array.from({ length: 25 }, (_, i) => 0x1000 + i)
    const result = judgeAgreement({
      ...base,
      javascriptVersion: '16.0',
      database: [],
      javascript: many,
    })
    expect(result.problem).toContain('U+1013, …')
    expect(result.problem).not.toContain('U+1014')
  })
})

describe('unassignedInJavaScript', () => {
  it('is true for unassigned code points and noncharacters, false for letters and private use', () => {
    expect(unassignedInJavaScript(0x378)).toBe(true)
    expect(unassignedInJavaScript(0xfffe)).toBe(true)
    expect(unassignedInJavaScript(0x41)).toBe(false)
    expect(unassignedInJavaScript(0xe000)).toBe(false)
  })
})
