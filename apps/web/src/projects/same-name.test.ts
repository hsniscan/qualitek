import { describe, expect, it } from 'vitest'
import { sameName } from './same-name.ts'

// The same cases as the database's own rule (db/tests/project-delete.test.ts, "the written name").

describe('sameName', () => {
  it.each([
    ['as it is', 'Örnek Proje', 'Örnek Proje'],
    ['spaces around it', '  Örnek Proje\u00A0', 'Örnek Proje'],
    ['two spaces, read as one', 'Kuzey Sahası', 'Kuzey  Sahası'],
    ['a no-break space from a spreadsheet', 'Kuzey Sahası', 'Kuzey\u00A0\u2009Sahası'],
    ['letters pasted in two parts', 'Şığ İşi'.normalize('NFD'), 'Şığ İşi'],
    ['and stored so', 'Şığ İşi', 'Şığ İşi'.normalize('NFD')],
  ])('%s', (_why, written, name) => {
    expect(sameName(written, name)).toBe(true)
  })

  it.each([
    ['nothing', '', 'Örnek Proje'],
    ['another name', 'Başka Proje', 'Örnek Proje'],
    ['other letters', 'örnek proje', 'Örnek Proje'],
    ['a part of it', 'Örnek', 'Örnek Proje'],
    ['no space where one is read', 'KuzeySahası', 'Kuzey  Sahası'],
  ])('not %s', (_why, written, name) => {
    expect(sameName(written, name)).toBe(false)
  })
})
