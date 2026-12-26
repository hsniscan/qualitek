import { afterEach, describe, expect, it } from 'vitest'
import { translator, type Locale } from '../../messages.ts'
import type { CellContext } from '../cell-value.ts'
import type { GridColumn } from '../types.ts'
import type { CellWrites } from './cell-writes.ts'
import type { CellSpot } from './cell-spot.ts'
import { undoEn, undoTr } from './messages-undo.ts'
import { UNDER_WAY, UNDO_CODES, UNDO_REFUSALS, UNDO_SKIPS, type UndoCode } from './undo-codes.ts'
import type { Notice, NoticeCell } from './undo-notice.ts'
import { noticeText, waitingText } from './undo-text.ts'

// What is said of a press on "Undo" and "Redo" (decision 0029, section 4).

const WPS: GridColumn = { path: 'wps', label: { tr: 'WPS' }, name: { tr: 'WPS' }, type: 'text' }
const context = (locale: Locale = 'tr'): CellContext => ({
  t: translator(locale),
  locale,
  lists: {},
})
const spot: CellSpot = { field: 'wps' }
/** Whether this person is told that a rule writes there. */
let isTold = true
/** Only what the sentences ask. */
const writes = {
  isUnsavedRow: (record: string) => record === 'draft',
  numberIn: () => 'W22',
  nameOf: (record: string) => (record === 'unknown' ? '' : `ISO-1 / SP-02 / ${record}`),
  columnAt: ({ field }: CellSpot) => (field === 'wps' ? WPS : undefined),
  isOfRule: () => isTold,
  shownText: (_column: GridColumn, shown: object) =>
    'value' in shown
      ? (shown.value as string | null)
      : (shown as { typed: { text: string } }).typed.text,
} as unknown as CellWrites

const cell = (from: string | null, to: string | null): NoticeCell => ({
  ...{ spot, from: { value: from }, to: { value: to } },
})
const NOTICE: Notice = {
  ...{ id: 'n', way: 'undo', view: 'v', record: 'W07', done: [], stayed: null, passedOver: 0 },
}
const say = (
  notice: Partial<Notice>,
  at?: string,
  locale?: Locale,
): { done: string; failed: string } =>
  noticeText(writes, context(locale), { ...NOTICE, ...notice }, { record: at })
const why = (code: UndoCode, more: Partial<Notice> = {}, at?: string): string =>
  say({ stayed: { code, cells: [{ spot }] }, ...more }, at).failed

describe('what was done', () => {
  it('is told with its record, its column and both values; an empty one by a word', () => {
    expect(say({ done: [cell('WPS-03', 'WPS-01')] })).toEqual({
      ...{ done: 'Geri alındı. W07, WPS: WPS-03 → WPS-01', failed: '' },
    })
    expect(say({ way: 'redo', done: [cell(null, 'WPS-03')] }).done).toBe(
      'Yinelendi. W07, WPS: boş → WPS-03',
    )
  })

  it('names nothing once the rights have changed, and no column that is not in the table', () => {
    expect(say({ record: null }).done).toBe('Geri alındı.')
    expect(say({ done: [{ spot }] }).done).toBe('Geri alındı. W07, WPS')
    expect(say({ done: [{ spot: { field: 'secret' } }] }).done).toBe('Geri alındı. W07')
  })
})

describe('several cells that a window has changed', () => {
  it('are told one by one as long as somebody can read them, and else by their number', () => {
    const [one, other] = [cell('A', 'B'), cell('C', 'D')]
    expect(say({ done: [one, other] }).done).toBe('Geri alındı. W07, WPS: A → B, WPS: C → D')
    expect(say({ done: [one, other, one] }).done).toBe('Geri alındı. W07, 3 değer')
    // one of them is no column of this table: nobody is to think that it was all
    const unseen = { spot: { field: 'note' } }
    expect(say({ way: 'redo', done: [one, unseen] }).done).toBe('Yinelendi. W07, 2 değer')
  })

  it('are told when their window has gone before the answer', () => {
    expect(say({ way: 'redo', moved: 'change' })).toEqual({ done: 'W07 kaydedildi.', failed: '' })
    expect(say({ way: 'redo', moved: 'change', record: null }).done).toBe(
      'Yazdıklarınız kaydedildi.',
    )
  })
})

describe('the rules that were put to the records', () => {
  const of = (code: UndoCode, way: Notice['way'] = 'undo'): ReturnType<typeof say> =>
    say({ way, record: null, stayed: { code, cells: [] }, rules: { step: 's', skipped: 0 } })

  it('are told of as undone, with how many did not go back completely', () => {
    const undone = (skipped: number): string =>
      say({ record: null, rules: { step: 's', skipped } }).done
    expect(undone(0)).toBe('Kuralların değiştirdiği kayıtlar geri alındı.')
    expect(undone(12)).toContain('sonradan değişen 12 kayıt tam geri dönmedi.')
  })

  it('on their way it is no failure', () => {
    expect(of('rules_undoing')).toEqual({ done: undoTr.rules_undoing, failed: '' })
    expect(of('rules_applying')).toEqual({ done: undoTr.rules_applying, failed: '' })
    expect(of('rules_again', 'redo')).toEqual({ done: '', failed: undoTr.rules_again })
  })

  it('that nobody knows whether they were: that nothing was undone, and what to look at', () => {
    expect(of('rules_lost').failed).toBe(
      'Geri alınmadı. Kurallar uygulandı mı bilinmiyor; kayıtlarda kuralların doldurduğu değerlere bakın.',
    )
  })
})

describe('undone, and something else stands there than before', () => {
  const typed = { wasEmptied: false, isKnown: true }
  const lost = { wasEmptied: false, isKnown: false }
  const now = (value: string | null, instead: Notice['instead'], locale?: Locale): string => {
    const { done, failed } = say(
      { done: [{ spot, to: { value } }], ...(instead === undefined ? {} : { instead }) },
      undefined,
      locale,
    )
    expect(failed).toBe('')
    return done
  }
  afterEach(() => {
    isTold = true
  })

  it('the value of a rule', () => {
    expect(now('10', typed)).toBe(
      'Geri alındı. W07, WPS: yazdığınız değer kaldırıldı; şimdi kuralın değeri duruyor: 10.',
    )
    expect(now(null, typed)).toBe(
      'Geri alındı. W07, WPS: yazdığınız değer kaldırıldı; hücre şimdi boş, kuraldan gelen bir değer yok.',
    )
    expect(now('10', { ...typed, wasEmptied: true })).toBe(
      'Geri alındı. W07, WPS: hücreyi boşaltmıştınız; şimdi kuralın değeri duruyor: 10.',
    )
    expect(now('10', typed, 'en')).toBe(
      'Undone. W07, WPS: what you typed was removed; the value of the rule stands there now: 10.',
    )
  })

  it.each([
    ['the answer was lost', lost, true],
    ['the person is not told of a rule', typed, false],
  ])('%s: only what stands there', (_name, instead, told) => {
    isTold = told
    expect(now('10', instead)).toBe(
      'Geri alındı. W07, WPS: yazdığınız değer kaldırıldı; hücrede şimdi şu var: 10.',
    )
    expect(now(null, instead)).toBe(
      'Geri alındı. W07, WPS: yazdığınız değer kaldırıldı; hücre şimdi boş.',
    )
    expect(now('10', instead, 'en')).toBe(
      'Undone. W07, WPS: what you typed was removed; the cell now has: 10.',
    )
    expect(now(null, instead, 'en')).not.toContain('rule')
  })

  it('that this person does not see: nothing is said of it', () => {
    expect(say({ done: [{ spot }], instead: typed }).done).toBe('Geri alındı. W07, WPS')
    const hidden = { spot: { field: 'secret' }, to: { value: '10' } }
    expect(say({ done: [hidden], instead: typed }).done).toBe('Geri alındı. W07')
  })

  it('what was no change is not told as one', () => {
    expect(say({ done: [cell('10', '10')] }).done).toBe('Geri alındı. W07, WPS')
  })
})

describe('what was not', () => {
  it.each<readonly [UndoCode, string]>([
    ['changed', 'Geri alınmadı. W07, WPS: siz yazdıktan sonra değişti.'],
    ['record_deleted', 'Geri alınmadı. W07, WPS: bu kayıt silinmiş.'],
    ['not_found', 'Geri alınmadı. W07, WPS: bu kayıt artık size açık değil.'],
    ['key_taken', 'Geri alınmadı. W07, WPS: eski numara artık başka bir kayıtta.'],
    ['write_unknown', 'Geri alınmadı. W07, WPS: kaydedilip kaydedilmediği bilinmiyor.'],
    ['undo_unknown', 'W07, WPS: geri alınıp alınmadığı bilinmiyor.'],
  ])('%s', (code, text) => {
    expect(why(code)).toBe(text)
  })

  it('with what stands there now, and in its own words after a redo', () => {
    const stayed = { code: 'changed', cells: [{ spot, to: { value: 'WPS-04' } }] } as const
    expect(say({ stayed }).failed).toBe(
      'Geri alınmadı. W07, WPS: siz yazdıktan sonra değişti, şimdi WPS-04.',
    )
    expect(say({ stayed, way: 'redo' }).failed).toBe(
      'Yinelenmedi. W07, WPS: siz geri aldıktan sonra değişti, şimdi WPS-04.',
    )
    const empty = { code: 'changed', cells: [{ spot, to: { value: null } }] } as const
    expect(say({ stayed: empty }).failed).toContain('şimdi boş.')
  })

  it('without a place it is a sentence all the same', () => {
    expect(say({ record: null, stayed: { code: 'forbidden', cells: [] } }).failed).toBe(
      'Geri alınmadı. Bunu geri alma yetkiniz yok.',
    )
  })

  it('of a row that is not saved: here what to do, from elsewhere which one', () => {
    expect(why('row_unsaved', { record: 'draft' }, 'draft')).toMatch(
      /^Bu satır henüz kaydedilmedi\./,
    )
    expect(why('row_unsaved', { record: 'draft' }, 'W07')).toBe('W22 satırı henüz kaydedilmedi.')
  })

  it('of an opening: what became of the record, also of one that no table has shown', () => {
    const opening = { isDone: true }
    expect(say({ opening }).done).toBe('Geri alındı. W07 satırı silindi.')
    expect(say({ opening, way: 'redo' }).done).toBe('Yinelendi. W07 satırı geri geldi.')
    const elsewhere = { record: 'unknown', name: 'ISO-9 / W22' }
    expect(say({ opening, ...elsewhere }).done).toBe('Geri alındı. W22 satırı silindi.')
    // once the rights have changed nothing is named
    expect(say({ record: null }).done).toBe('Geri alındı.')
    expect(why('opening')).toBe(
      'Geri alınmadı. W07 satırı bu arada kaydedildi; silmek istiyorsanız yeniden basın.',
    )
  })

  it.each<readonly [UndoCode, string]>([
    ['changed', 'sizden sonra bu kayıtta değişiklik yapıldı, silinmedi.'],
    ['linked', 'başka bir kayıt ona bağlı, silinmedi.'],
    ['record_deleted', 'bu kayıt silinmiş.'],
    ['forbidden', 'yetkiniz yok ya da kayıtta sizden sonra değişiklik yapıldı.'],
  ])('of an opening that stays, %s: of the record and not of a cell', (code, text) => {
    const { done, failed } = say({ opening: { isDone: false }, stayed: { code, cells: [] } })
    expect([done, failed]).toEqual(['', `Geri alınmadı. W07: ${text}`])
  })

  // Decision 0023, NK-3: what a window has done with a record goes the other way with "Undo" and "Redo"
  it.each([
    ['deletion', 'undo', 'Geri alındı. W07 satırı geri geldi.'],
    ['deletion', 'redo', 'Yinelendi. W07 satırı silindi.'],
    ['return', 'undo', 'Geri alındı. W07 satırı silindi.'],
    ['return', 'redo', 'Yinelendi. W07 satırı geri geldi.'],
  ] as const)('of a %s, %s: whether it is there now', (of, way, text) => {
    expect(say({ opening: { isDone: true, of }, way }).done).toBe(text)
  })

  it.each<readonly ['deletion' | 'return', 'undo' | 'redo', UndoCode, string]>([
    ...([
      ['deletion', 'undo', 'changed', 'bu kayıt sizden sonra geri getirilmiş ya da değişmiş.'],
      ['deletion', 'undo', 'key_taken', 'bu numara artık başka bir kayıtta.'],
      ['deletion', 'undo', 'target_deleted', 'bağlı olduğu kayıt silinmiş.'],
      ['deletion', 'undo', 'forbidden', 'bunu geri alma yetkiniz yok.'],
      ['deletion', 'redo', 'changed', 'sizden sonra bu kayıtta değişiklik yapıldı, silinmedi.'],
      ['deletion', 'redo', 'linked', 'başka bir kayıt ona bağlı, silinmedi.'],
      ['return', 'undo', 'changed', 'sizden sonra bu kayıtta değişiklik yapıldı, silinmedi.'],
    ] as const),
  ])('of a %s that stays as it is, %s, %s', (of, way, code, text) => {
    const { done, failed } = say({
      ...{ way, opening: { isDone: false, of } },
      stayed: { code, cells: [] },
    })
    const start = way === 'undo' ? 'Geri alınmadı.' : 'Yinelenmedi.'
    expect([done, failed]).toEqual(['', `${start} W07: ${text}`])
  })

  it('of a window whose answer nobody has seen: the record, and that nobody knows', () => {
    expect(why('deletion_unsure')).toBe(
      'W07 kaydının silinip silinmediği bilinmiyor, tabloya bakın.',
    )
    expect(why('return_unsure')).toBe(
      'W07 kaydının geri gelip gelmediği bilinmiyor, tabloya bakın.',
    )
    expect(why('deletion_unsure', { record: null })).toBe(
      'Son sildiğiniz kaydın silinip silinmediği bilinmiyor, tabloya bakın.',
    )
  })

  it('of a deletion that had no answer, by what was found of the record; and of one that was refused', () => {
    expect(why('still_there')).toBe(
      'W07 henüz silinmedi: cevap gelmedi, az önce bakıldığında kayıt duruyordu.',
    )
    expect(why('still_there', { record: null })).toMatch(/^Kayıt henüz silinmedi: /)
    expect(why('not_deleted')).toBe('W07 silinmedi. Nedenini görmek için yeniden silmeyi deneyin.')
    expect(why('not_deleted', { record: null })).toMatch(/^Kayıt silinmedi\. /)
  })

  it('of a return: on its way, looked for in vain, by somebody else, and back without an answer', () => {
    const stayed = { code: 'returning', cells: [] } as const
    expect(say({ stayed })).toEqual({ done: 'W07 geri getiriliyor…', failed: '' })
    expect(why('still_in_bin')).toBe(
      'W07 henüz geri gelmedi: cevap gelmedi, az önce bakıldığında silinmişler arasındaydı.',
    )
    expect(why('returned_before')).toBe('W07 bu arada geri getirilmiş.')
    expect(why('back_unanswered')).toMatch(/^W07 geri geldi ama .* “Satır işlemleri”ni kullanın\.$/)
    for (const code of ['still_in_bin', 'returned_before', 'back_unanswered'] as const)
      expect(why(code, { record: null })).toMatch(/^Kayıt /)
  })

  it('of a deletion that is on its way', () => {
    const stayed = { code: 'deleting', cells: [] } as const
    expect(say({ stayed })).toEqual({ done: 'W07 siliniyor…', failed: '' })
    expect(say({ stayed, record: null }).done).toBe('Kayıt siliniyor…')
  })

  it('of several records at once: how many, and where to look', () => {
    expect(why('not_returned', { many: 2 })).toBe(
      '2 kayıt geri getirilemedi. “Silinenler”den bakın.',
    )
    for (const code of ['return_unsure', 'still_in_bin'] as const)
      expect(why(code, { many: 3 })).toBe(
        '3 kayıt geri gelmedi ya da gelip gelmediği bilinmiyor. “Silinenler”e ve tabloya bakın.',
      )
  })

  it('of a record that is back without one of its links', () => {
    const { done, failed } = say({
      ...{ opening: { isDone: true }, way: 'redo' },
      stayed: { code: 'target_deleted', cells: [{ spot }] },
    })
    expect(done).toBe('Yinelendi. W07 satırı geri geldi.')
    expect(failed).toBe('Yinelenmedi. W07, WPS: yazdığınız değerdeki kayıt silinmiş.')
  })

  it('and how many presses fell with it', () => {
    expect(why('forbidden', { passedOver: 1 })).toMatch(/ Sonraki basışınız da işlenmedi\.$/)
    expect(why('forbidden', { passedOver: 2 })).toMatch(/ Sonraki 2 basışınız da işlenmedi\.$/)
  })

  it('both, when one of two cells has stayed', () => {
    const both = say({
      done: [cell('A', 'B')],
      stayed: { code: 'changed', cells: [{ spot, to: { value: 'C' } }] },
    })
    expect(both.done).toBe('Geri alındı. W07, WPS: A → B')
    expect(both.failed).toMatch(/^Geri alınmadı\. W07, WPS: .* şimdi C\.$/)
  })
})

const COMING: readonly UndoCode[] = [...Object.values(UNDER_WAY), 'rules_applying', 'rules_undoing']
describe('every code', () => {
  it('that the server may send has one here', () => {
    const known: readonly string[] = UNDO_CODES
    for (const code of [...Object.values(UNDO_SKIPS), ...Object.values(UNDO_REFUSALS)])
      expect(known).toContain(code)
  })

  it('has a sentence in both languages and both ways, with nothing left to fill', () => {
    for (const locale of ['tr', 'en'] as const)
      for (const way of ['undo', 'redo'] as const)
        for (const code of UNDO_CODES) {
          const said = say({ way, stayed: { code, cells: [{ spot }] } }, undefined, locale)
          // What is still on its way has not failed, and has no end yet.
          const [text, other] = COMING.includes(code)
            ? [said.done, said.failed]
            : [said.failed, said.done]
          expect(text, `${code} ${way} ${locale}`).toMatch(/^[^{}]{12,}[.…]$/u)
          expect(text).not.toMatch(/undefined|_/)
          expect(other).toBe('')
        }
  })
})

describe('the words', () => {
  const places = (text: string): readonly string[] => (text.match(/\{\w+\}/g) ?? []).sort()
  it('are there in both languages, with the same places to fill, and are those of the other pages', () => {
    expect(Object.keys(undoEn)).toEqual(Object.keys(undoTr))
    for (const [key, text] of Object.entries(undoTr)) {
      const other = undoEn[key as keyof typeof undoTr]
      expect(places(other), key).toEqual(places(text))
      for (const one of [text, other]) {
        expect(one).not.toMatch(/firma|company|null|requestId|\u2014/iu)
        expect(one.trim()).toBe(one)
      }
    }
  })

  it('while it waits', () => {
    expect(waitingText(context(), 'undo', false)).toBe('Geri alınıyor')
    expect(waitingText(context(), 'redo', true)).toBe('Bağlantı yok: yineleme bekliyor')
  })
})
