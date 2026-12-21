// The label rule (decision 0011 §2, db/migrations/README.md): qualitek_label_ok in the database,
// labelOk / labelAccepted in JavaScript (@qualitek/db/auth-rules), the display-name check of
// auth_register (0007, committed and unchanged) and the name CHECK constraints of account and
// project. All four must agree; these tests compare them on every code point and on samples.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  ACCOUNT_NAME_MAX,
  DISPLAY_NAME_MAX,
  PROJECT_CODE_PATTERN,
  displayNameAccepted,
  labelAccepted,
  labelOk,
  normaliseProjectCode,
  projectCodeAccepted,
  trimLabel,
} from '../src/auth-rules.ts'
import { INVALID_ARGUMENT, codeOf, email, key32, makePhc } from './helpers/auth.ts'
import { agreementWithDatabase } from './helpers/unicode-agreement.ts'
import { PG, attempt, createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})

afterAll(() => teardown([app, owner], db))

const isSurrogate = (cp: number): boolean => cp >= 0xd800 && cp <= 0xdfff

/** The code points c for which qualitek_label_ok(prefix || chr(c), 120) is true. */
async function databaseAccepts(prefix: string): Promise<number[]> {
  const r = await owner.query<{ cps: number[] | null }>(
    `select array_agg(i order by i) as cps from generate_series(1, 1114111) as i
      where (i < 55296 or i > 57343) and qualitek_label_ok($1 || chr(i), 120)`,
    [prefix],
  )
  return r.rows[0]?.cps ?? []
}

function javascriptAccepts(prefix: string): number[] {
  const accepted: number[] = []
  for (let cp = 1; cp <= 0x10ffff; cp += 1) {
    if (!isSurrogate(cp) && labelOk(prefix + String.fromCodePoint(cp), 120)) accepted.push(cp)
  }
  return accepted
}

describe('qualitek_label_ok and labelOk agree on every code point', () => {
  // Exactly on the same Unicode version; otherwise only on code points both versions assign
  // (helpers/unicode-agreement.ts).
  it('alone: the letter-or-digit test (and the forbidden characters)', async () => {
    const database = await databaseAccepts('')
    expect(database.length).toBeGreaterThan(100_000)
    const agreement = await agreementWithDatabase(owner, database, javascriptAccepts(''))
    expect(agreement.unexplained, agreement.problem ?? '').toEqual([])
  })

  it('after a letter: exactly the forbidden characters are rejected', async () => {
    const database = await databaseAccepts('A')
    const js = javascriptAccepts('A')
    expect(database).toEqual(js)
    const rejected = 0x10ffff - 0x800 - js.length
    // C0 (31), DEL and C1 (33), the single ones (8), U+2028–202E (7), U+2060–206F (16), U+FFF9–FFFB
    // (3), tags (128): 226 in all.
    expect(rejected).toBe(226)
  })
})

const SAMPLES: readonly string[] = [
  'Ahmet Yılmaz',
  '  İpek Şahin  ',
  'مهدی\u200Cزاده',
  '山田太郎',
  "Jean-Luc O'Neil",
  'Ad\u00A0Soyad',
  '\u00A0Ad\u00A0',
  'Deniz 🌊',
  '7',
  '',
  '   ',
  "-'. ,!?",
  '\u3164\u3164',
  '\u00A0\u200C\u2800',
  'Ad\u0007Soyad',
  'Ad\tSoyad',
  'Ad\u00ADSoyad',
  'Ad\u202ESoyad',
  'Ad\u{E0001}',
  'ğ'.repeat(100),
  'ğ'.repeat(101),
  ` ${'Ş'.repeat(100)} `,
  'ş'.repeat(120),
  'ş'.repeat(121),
]

describe('one rule for display names, account names and project names', () => {
  it("auth_register (0007) accepts exactly what qualitek_label_ok(btrim(name, ' '), 100) does", async () => {
    const sql = 'select * from auth_register($1, $2, $3, $4, $5, $6, $7)'
    for (const name of SAMPLES) {
      const helper = await owner.query<{ ok: boolean }>(
        `select qualitek_label_ok(btrim($1, ' '), 100) as ok`,
        [name],
      )
      const expected = helper.rows[0]?.ok ?? null
      expect(displayNameAccepted(name), JSON.stringify(name)).toBe(expected)
      const code = await codeOf(app, sql, [
        email('l'),
        name,
        'tr',
        makePhc().phc,
        key32(),
        key32(),
        null,
      ])
      expect(code, JSON.stringify(name)).toBe(expected === true ? 'ok' : INVALID_ARGUMENT)
    }
  })

  it('labelAccepted trims ASCII spaces only, then applies the rule with the given maximum', () => {
    expect(trimLabel('  a b  ')).toBe('a b')
    expect(trimLabel('\u00A0a\u00A0')).toBe('\u00A0a\u00A0')
    expect(labelAccepted(` ${'a'.repeat(ACCOUNT_NAME_MAX)} `, ACCOUNT_NAME_MAX)).toBe(true)
    expect(labelAccepted('a'.repeat(ACCOUNT_NAME_MAX + 1), ACCOUNT_NAME_MAX)).toBe(false)
    expect(labelAccepted('a'.repeat(DISPLAY_NAME_MAX + 1), DISPLAY_NAME_MAX)).toBe(false)
  })

  it('the account and project name constraints use the same rule, on the stored (trimmed) name', async () => {
    const user = randomUUID()
    await owner.query(
      `insert into app_user (id, email, display_name) values ($1, $2, 'Etiket Sınayıcı')`,
      [user, email('label')],
    )
    await owner.query('begin')
    try {
      for (const name of SAMPLES) {
        const ok = labelOk(name, 120)
        const account = await attempt(
          owner,
          'insert into account (name, created_by) values ($1, $2)',
          [name, user],
        )
        const expected = ok && name === trimLabel(name)
        expect(account, JSON.stringify(name)).toMatchObject(
          expected ? { ok: true } : { ok: false, code: PG.checkViolation },
        )
      }
    } finally {
      await owner.query('rollback')
    }
  })
})

describe('project codes', () => {
  it('the pattern, the normaliser and the database CHECK agree', async () => {
    const samples = [
      'FG-01',
      'fg-01',
      'A',
      'A'.repeat(20),
      'A'.repeat(21),
      '-A',
      '_A',
      '0_A-9',
      'İ1',
      'a b',
      '',
    ]
    for (const code of samples) {
      const r = await owner.query<{ ok: boolean }>(
        `select $1 ~ '^[A-Z0-9][A-Z0-9_-]{0,19}$' as ok`,
        [code],
      )
      expect(projectCodeAccepted(code), code).toBe(r.rows[0]?.ok)
      expect(PROJECT_CODE_PATTERN.test(code), code).toBe(r.rows[0]?.ok)
    }
    expect(normaliseProjectCode('fg-01')).toBe('FG-01')
    expect(normaliseProjectCode('iı-çş')).toBe('Iı-çş')
    expect(projectCodeAccepted(normaliseProjectCode('ab_9'))).toBe(true)
  })
})
