import { describe, expect, it } from 'vitest'
import { CompanyWork, isAlikeName, type CompanyRow } from './company-work.ts'

const PARTIES = [{ id: 'p-1', name: 'Örnek Boru Montaj', kind: 'subcontractor' as const }]
const row = (index: number, text: string, id?: string): CompanyRow => ({
  index,
  texts: new Map([['owner', text]]),
  links: id === undefined ? {} : { owner: id },
})

describe('companies the project does not have (X26)', () => {
  it('knows a name that is written almost alike', () => {
    expect(isAlikeName('ÖRNEK BORU MONTAJ LTD.', 'Örnek Boru Montaj')).toBe(true)
    expect(isAlikeName('Örnek Boru Montag', 'Örnek Boru Montaj')).toBe(true)
    expect(isAlikeName('Deneme Kaynak', 'Örnek Boru Montaj')).toBe(false)
    expect(isAlikeName('AB', 'ABC Montaj')).toBe(false)
  })
  it('opens nothing without a kind, and nothing where the person has no right', () => {
    const work = new CompanyWork(() => null)
    expect(work.collect([row(0, 'Yeni'), row(1, 'YENİ'), row(2, 'Eski', 'p-1')])).toEqual({
      ...{ isNews: true, isAsked: true, needsList: true },
    })
    work.told(PARTIES)
    const [one] = work.view().shown
    expect(one).toMatchObject({ text: 'Yeni', rows: 2, said: null, similar: [] })
    expect(work.goOn().open).toEqual([])
    work.say(one?.id ?? '', { kind: 'client' })
    expect(work.goOn().open).toEqual([{ id: one?.id, name: 'Yeni', kind: 'client' }])
    work.opened(one?.id ?? '', 'p-9')
    expect(work.idFor('yeni')).toBe('p-9')
    // Open, and so it is not taken back or made another one on the page.
    work.say(one?.id ?? '', null)
    work.say(one?.id ?? '', { kind: 'third_party' })
    expect(work.view().shown).toMatchObject([{ said: { kind: 'client' }, isOpened: true }])
    expect(work.goOn().open).toEqual([])

    const closed = new CompanyWork(() => null)
    closed.collect([row(0, 'Yeni')])
    closed.told(null)
    const [other] = closed.view().shown
    closed.say(other?.id ?? '', { kind: 'client' })
    expect(closed.view()).toMatchObject({ canOpen: false, shown: [{ said: null }] })
    expect(closed.goOn().open).toEqual([])
  })
  it('offers the one written alike, never takes it by itself, and keeps the answer', () => {
    const work = new CompanyWork(() => null)
    work.collect([row(0, 'Örnek Boru Montaj Ltd')])
    work.told(PARTIES)
    const [one] = work.view().shown
    expect(one).toMatchObject({ said: null, similar: [{ id: 'p-1' }] })
    expect(work.idFor('Örnek Boru Montaj Ltd')).toBeUndefined()
    work.say(one?.id ?? '', { same: 'p-1' })
    expect(work.goOn()).toEqual({ open: [], isChanged: true })
    expect(work.idFor('Örnek Boru Montaj Ltd')).toBe('p-1')
    expect(work.chosen()).toEqual([
      { path: 'owner', text: 'Örnek Boru Montaj Ltd', of: '', ids: ['p-1'], id: 'p-1' },
    ])

    const again = new CompanyWork(({ ids }) => ids[0] ?? null)
    again.collect([row(0, 'Örnek Boru Montaj Ltd')])
    expect(again.told(PARTIES)).toBe(true)
    expect(again.collect([row(0, 'Örnek Boru Montaj Ltd', 'p-1')])).toMatchObject({
      ...{ isNews: false, isAsked: false },
    })
  })
})
