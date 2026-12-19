import { describe, expect, it } from 'vitest'
import { messages, pickLocale, translate } from './messages.ts'

describe('messages', () => {
  it('has the same keys and no empty label in every locale', () => {
    const trKeys = Object.keys(messages.tr).sort()
    expect(Object.keys(messages.en).sort()).toEqual(trKeys)
    for (const table of [messages.tr, messages.en]) {
      for (const label of Object.values(table)) expect(label.trim()).not.toBe('')
    }
  })

  it('translates a key per locale', () => {
    expect(translate('tr', 'app_running')).toBe(messages.tr.app_running)
    expect(translate('en', 'app_running')).toBe(messages.en.app_running)
  })
})

describe('pickLocale', () => {
  it.each([
    [['tr-TR', 'en'], 'tr'],
    [['en-GB'], 'en'],
    [['de-DE', 'en-US'], 'en'],
    [['de-DE'], 'tr'],
    [[], 'tr'],
  ] as const)('%j -> %s', (languages, expected) => {
    expect(pickLocale(languages)).toBe(expected)
  })
})
