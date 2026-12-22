import { describe, expect, it } from 'vitest'
import { initials } from './initials.ts'

describe('initials', () => {
  it.each([
    ['Deneme Kişisi', 'tr', 'DK'],
    ['ipek ışık', 'tr', 'İI'],
    ['ipek ışık', 'en', 'II'],
    ['Ali Veli Deneme', 'tr', 'AD'],
    ['Tek', 'tr', 'T'],
    ['  çok   boşluklu  ', 'tr', 'ÇB'],
    ['𝒜da Test', 'tr', '𝒜T'],
    ['s\u0327en g\u0306', 'tr', 'S\u0327G\u0306'],
    ['(Ali) "Veli"', 'tr', 'AV'],
    ['Ali Veli (Taşeron)', 'tr', 'AT'],
    ['--- !', 'tr', '-!'],
    ['', 'tr', ''],
  ] as const)('%j in %s -> %j', (name, locale, expected) => {
    expect(initials(name, locale)).toBe(expected)
  })
})
