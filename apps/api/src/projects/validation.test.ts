import { describe, expect, it } from 'vitest'
import { parseId } from './ids.ts'
import { validateAccountCreate, validateProjectCreate } from './validation.ts'

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e'
const UPPER_ID = ID.toUpperCase()

const account = { id: ID, name: 'Örnek Firma Hesabı' }
const project = { id: ID, name: 'Örnek Proje', code: 'FG-01', timezone: 'Europe/Istanbul' }

const accountProblems = (input: unknown): unknown =>
  ((r) => (r.ok ? [] : r.fields))(validateAccountCreate(input))
const projectProblems = (input: unknown): unknown =>
  ((r) => (r.ok ? [] : r.fields))(validateProjectCreate(input))

describe('parseId', () => {
  it.each([
    [ID, ID],
    [UPPER_ID, ID],
    ['0F8FAD5B-d9cb-469f-A165-70867728950E', ID],
  ])('accepts %s as %s', (input, expected) => {
    expect(parseId(input)).toBe(expected)
  })

  it.each([
    '',
    'proje',
    `${ID} `,
    ` ${ID}`,
    `${ID}0`,
    ID.replace(/-/g, ''),
    `{${ID}}`,
    ID.replace('a', 'g'),
    `${ID}\n`,
    5,
    null,
    undefined,
  ])('refuses %j', (input) => {
    expect(parseId(input)).toBeNull()
  })
})

describe('validateAccountCreate', () => {
  it('accepts a valid body, lower-cases the id and trims ASCII spaces of the name', () => {
    expect(validateAccountCreate({ id: UPPER_ID, name: '  Örnek Firma  ', extra: 1 })).toEqual({
      ok: true,
      value: { id: ID, name: 'Örnek Firma' },
    })
  })

  // An astral emoji is one code point but two UTF-16 units: 120 code points are 121 units, so a
  // count of UTF-16 units would refuse the first name.
  it('keeps a name of exactly 120 code points ending in an astral emoji', () => {
    const name = `${'a'.repeat(119)}😀`
    expect(name.length).toBe(121)
    expect(validateAccountCreate({ id: ID, name })).toEqual({ ok: true, value: { id: ID, name } })
  })

  it('refuses a name of 121 code points ending in an astral emoji', () => {
    expect(accountProblems({ id: ID, name: `${'a'.repeat(120)}😀` })).toEqual([
      { field: 'name', rule: 'too_long' },
    ])
  })

  it('stores a name in NFC form (an NFD name is composed)', () => {
    const nfd = 'Örnek Şirket Çağ'.normalize('NFD')
    expect(nfd).not.toBe('Örnek Şirket Çağ')
    expect(validateAccountCreate({ id: ID, name: `  ${nfd} ` })).toEqual({
      ok: true,
      value: { id: ID, name: 'Örnek Şirket Çağ' },
    })
  })

  it.each([
    ['id absent', { name: account.name }, [{ field: 'id', rule: 'invalid' }]],
    ['name absent', { id: ID }, [{ field: 'name', rule: 'required' }]],
  ])('%s (key not present at all)', (_label, input, expected) => {
    expect(Object.keys(input)).toHaveLength(1)
    expect(accountProblems(input)).toEqual(expected)
  })

  it.each([
    [
      'not an object',
      'text',
      [
        { field: 'id', rule: 'invalid' },
        { field: 'name', rule: 'required' },
      ],
    ],
    ['id missing', { name: account.name }, [{ field: 'id', rule: 'invalid' }]],
    ['id malformed', { ...account, id: 'proje-1' }, [{ field: 'id', rule: 'invalid' }]],
    ['id a number', { ...account, id: 7 }, [{ field: 'id', rule: 'invalid' }]],
    ['name missing', { id: ID }, [{ field: 'name', rule: 'required' }]],
    ['name blank', { ...account, name: '   ' }, [{ field: 'name', rule: 'required' }]],
    ['name null', { ...account, name: null }, [{ field: 'name', rule: 'required' }]],
    ['name a number', { ...account, name: 5 }, [{ field: 'name', rule: 'invalid_characters' }]],
    [
      'name 121 characters',
      { ...account, name: 'a'.repeat(121) },
      [{ field: 'name', rule: 'too_long' }],
    ],
    [
      'name 121 after trimming only ASCII spaces',
      { ...account, name: `\u00a0${'a'.repeat(120)}` },
      [{ field: 'name', rule: 'too_long' }],
    ],
    [
      'name with a tab',
      { ...account, name: 'Firma\tA' },
      [{ field: 'name', rule: 'invalid_characters' }],
    ],
    [
      'name with a zero width space',
      { ...account, name: 'Firma\u200b' },
      [{ field: 'name', rule: 'invalid_characters' }],
    ],
    [
      'name with a direction override',
      { ...account, name: 'Firma\u202e' },
      [{ field: 'name', rule: 'invalid_characters' }],
    ],
    [
      'name with NUL',
      { ...account, name: 'Firma\u0000' },
      [{ field: 'name', rule: 'invalid_characters' }],
    ],
    [
      'name with a lone surrogate',
      { ...account, name: 'Firma\ud800' },
      [{ field: 'name', rule: 'invalid_characters' }],
    ],
    [
      'name without a letter or digit',
      { ...account, name: '!!! ---' },
      [{ field: 'name', rule: 'invalid_characters' }],
    ],
    [
      'name of Hangul fillers only',
      { ...account, name: '\u3164\u3164' },
      [{ field: 'name', rule: 'invalid_characters' }],
    ],
  ])('%s', (_label, input, expected) => {
    expect(accountProblems(input)).toEqual(expected)
  })
})

describe('validateProjectCreate', () => {
  it('accepts a valid body and upper-cases the code', () => {
    expect(validateProjectCreate({ ...project, id: UPPER_ID, code: ' fg-01 ' })).toEqual({
      ok: true,
      value: { id: ID, name: 'Örnek Proje', code: 'FG-01', timezone: 'Europe/Istanbul' },
    })
  })

  it.each([
    ['null', null],
    ['an empty string', ''],
    ['ASCII spaces only', '   '],
    ['undefined', undefined],
  ])('treats a code given as %s as no code', (_label, code) => {
    const result = validateProjectCreate({ ...project, code })
    expect(result.ok && result.value.code).toBeNull()
  })

  it('accepts a body without the code key, as no code', () => {
    const withoutCode = { id: project.id, name: project.name, timezone: project.timezone }
    expect('code' in withoutCode).toBe(false)
    expect(validateProjectCreate(withoutCode)).toEqual({
      ok: true,
      value: { id: ID, name: 'Örnek Proje', code: null, timezone: 'Europe/Istanbul' },
    })
  })

  it.each([
    ['id', [{ field: 'id', rule: 'invalid' }]],
    ['name', [{ field: 'name', rule: 'required' }]],
    ['timezone', [{ field: 'timezone', rule: 'required' }]],
  ] as const)('a body without the %s key', (key, expected) => {
    const input: Record<string, unknown> = Object.fromEntries(
      Object.entries(project).filter(([k]) => k !== key),
    )
    expect(key in input).toBe(false)
    expect(projectProblems(input)).toEqual(expected)
  })

  it('stores a project name in NFC form', () => {
    const result = validateProjectCreate({ ...project, name: 'Kaynak Hattı Ö'.normalize('NFD') })
    expect(result.ok && result.value.name).toBe('Kaynak Hattı Ö')
  })

  it.each([
    ['Asia/Calcutta', 'Asia/Kolkata'],
    ['Europe/Kiev', 'Europe/Kyiv'],
    ['America/Buenos_Aires', 'America/Argentina/Buenos_Aires'],
  ])('maps the legacy time zone %s to %s', (legacy, canonical) => {
    const result = validateProjectCreate({ ...project, timezone: legacy })
    expect(result.ok && result.value.timezone).toBe(canonical)
  })

  // The database lists the first three; which day it is there, this server could not say.
  it.each(['localtime', 'posixrules', 'Factory', 'posix/UTC', 'Mars/Phobos'])(
    'refuses the time zone %s, which it does not know itself',
    (timezone) => {
      expect(validateProjectCreate({ ...project, timezone })).toEqual({
        ok: false,
        fields: [{ field: 'timezone', rule: 'invalid' }],
      })
    },
  )

  it.each([
    ['UTC', 'UTC'],
    ['EST', 'EST'],
    ['Etc/GMT+3', 'Etc/GMT+3'],
    ['America/Port-au-Prince', 'America/Port-au-Prince'],
    // Written like this the database refuses it (QK010), and the API does not know that.
    ['europe/istanbul', 'europe/istanbul'],
  ])('lets the time zone %s through to the database', (_label, timezone) => {
    const result = validateProjectCreate({ ...project, timezone })
    expect(result.ok && result.value.timezone).toBe(timezone)
  })

  it.each([
    [
      'code with a space inside',
      { ...project, code: 'FG 01' },
      [{ field: 'code', rule: 'invalid' }],
    ],
    ['code starting with -', { ...project, code: '-FG' }, [{ field: 'code', rule: 'invalid' }]],
    [
      'code of 21 characters',
      { ...project, code: 'A'.repeat(21) },
      [{ field: 'code', rule: 'invalid' }],
    ],
    [
      'code with ı (not ASCII)',
      { ...project, code: 'fı-01' },
      [{ field: 'code', rule: 'invalid' }],
    ],
    ['code with a tab', { ...project, code: '\tFG' }, [{ field: 'code', rule: 'invalid' }]],
    ['code a number', { ...project, code: 12 }, [{ field: 'code', rule: 'invalid' }]],
    [
      'time zone missing',
      { ...project, timezone: undefined },
      [{ field: 'timezone', rule: 'required' }],
    ],
    ['time zone empty', { ...project, timezone: '' }, [{ field: 'timezone', rule: 'required' }]],
    ['time zone a number', { ...project, timezone: 3 }, [{ field: 'timezone', rule: 'invalid' }]],
    ['time zone null', { ...project, timezone: null }, [{ field: 'timezone', rule: 'required' }]],
    [
      'time zone with a space',
      { ...project, timezone: 'Europe/ Istanbul' },
      [{ field: 'timezone', rule: 'invalid' }],
    ],
    [
      'time zone with a dot',
      { ...project, timezone: '../etc' },
      [{ field: 'timezone', rule: 'invalid' }],
    ],
    [
      'time zone of 65 characters',
      { ...project, timezone: 'A'.repeat(65) },
      [{ field: 'timezone', rule: 'invalid' }],
    ],
    ['name blank', { ...project, name: ' ' }, [{ field: 'name', rule: 'required' }]],
    [
      'everything wrong',
      { id: 'x', name: '', code: '?', timezone: '' },
      [
        { field: 'id', rule: 'invalid' },
        { field: 'name', rule: 'required' },
        { field: 'code', rule: 'invalid' },
        { field: 'timezone', rule: 'required' },
      ],
    ],
  ])('%s', (_label, input, expected) => {
    expect(projectProblems(input)).toEqual(expected)
  })

  it('accepts the longest name there is', () => {
    const timezone = 'America/Argentina/ComodRivadavia'
    expect(projectProblems({ ...project, timezone })).toEqual([])
  })
})

describe('only documented field and rule pairs', () => {
  const allowed = new Set([
    'id/invalid',
    'name/required',
    'name/too_long',
    'name/invalid_characters',
    'code/invalid',
    'timezone/required',
    'timezone/invalid',
  ])
  const values = [undefined, null, 0, true, [], {}, '', ' ', 'x', '!!!', 'a'.repeat(200), '\u0000']
  it('never answers another pair, whatever the values', () => {
    for (const v of values) {
      for (const result of [
        validateAccountCreate({ id: v, name: v }),
        validateProjectCreate({ id: v, name: v, code: v, timezone: v }),
      ]) {
        const pairs = result.ok ? [] : result.fields.map((f) => `${f.field}/${f.rule}`)
        for (const pair of pairs)
          expect(allowed.has(pair), `${pair} for ${JSON.stringify(v)}`).toBe(true)
      }
    }
  })
})
