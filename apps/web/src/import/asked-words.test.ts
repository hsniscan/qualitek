import { describe, expect, it } from 'vitest'
import { translator } from '../messages.ts'
import { askedSoFar, writeText } from './words.ts'

// What the button says it does, and what the end says came of it (decision 0034 §7).

type State = Parameters<typeof writeText>[0]
const t = translator('tr')
const buttonOf = (toWrite: number, toAsk: number, toTakeBack: number): string =>
  writeText({ compared: { toWrite, toAsk, toTakeBack }, then: null } as unknown as State, {
    ...{ t, locale: 'tr' },
  })

describe('the button', () => {
  it('says how many values are deleted', () => {
    const compared = { toWrite: 2, toAsk: 1, toTakeBack: 1, toClear: 5 }
    const state = { compared, then: null } as unknown as State
    expect(writeText(state, { t, locale: 'tr' })).toBe(
      '2 kaydı yaz, 1 değeri onaya gönder, 5 değeri sil, 1 öneriyi geri çek',
    )
  })
  it.each([
    [2, 4, 3, '2 kaydı yaz, 4 değeri onaya gönder, 3 öneriyi geri çek'],
    [2, 4, 0, '2 kaydı yaz, 4 değeri onaya gönder'],
    [0, 4, 3, '4 değeri onaya gönder, 3 öneriyi geri çek'],
    [2, 0, 3, '2 kaydı yaz, 3 öneriyi geri çek'],
    [0, 0, 3, '3 öneriyi geri çek'],
  ])('says all of it: %i, %i, %i', (written, asked, back, text) => {
    expect(buttonOf(written, asked, back)).toBe(text)
  })
})

it('the end counts the whole upload, whichever window sent it, and both of two', () => {
  const asked = { records: 470, proposed: 470, withdrawn: 3, replaced: 1 }
  const resumed = { run: { asked }, written: { proposed: 70 } }
  const second = { run: {}, written: { proposed: 2 } }
  const all = [resumed, second] as unknown as readonly Parameters<typeof askedSoFar>[0][]
  expect(askedSoFar(...all)).toEqual({ proposed: 472, withdrawn: 3 })
  expect(askedSoFar(null)).toEqual({ proposed: 0, withdrawn: 0 })
})
