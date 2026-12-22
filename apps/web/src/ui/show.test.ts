import { describe, expect, it } from 'vitest'
import { formatDay, labelText } from './show.ts'

describe('formatDay', () => {
  // Late evening in Istanbul is already the next day there and still the same day in UTC.
  const moment = '2026-12-11T21:30:00.000Z'

  it.each([
    ['tr', 'UTC', '11 Aralık 2026'],
    ['tr', 'Europe/Istanbul', '12 Aralık 2026'],
    ['en', 'UTC', 'December 11, 2026'],
    ['en', 'Europe/Istanbul', 'December 12, 2026'],
    ['tr', 'America/New_York', '11 Aralık 2026'],
  ] as const)('writes the day in %s for %s', (locale, zone, day) => {
    expect(formatDay(moment, locale, zone)).toBe(day)
  })

  it('shows what came when it is not a date or the zone is unknown', () => {
    expect(formatDay('yakında', 'tr', 'UTC')).toBe('yakında')
    expect(formatDay(moment, 'tr', 'Mars/Olympus')).toBe(moment)
  })
})

describe('labelText', () => {
  const label = { tr: 'Saha sorumlusu', en: 'Site lead' }

  it("takes the reader's language", () => {
    expect(labelText(label, 'tr', 'site_lead')).toBe('Saha sorumlusu')
    expect(labelText(label, 'en', 'site_lead')).toBe('Site lead')
  })

  it('takes another language before the key, and the key when there is no name', () => {
    expect(labelText({ tr: 'Saha sorumlusu' }, 'en', 'site_lead')).toBe('Saha sorumlusu')
    expect(labelText({}, 'en', 'site_lead')).toBe('site_lead')
  })
})
