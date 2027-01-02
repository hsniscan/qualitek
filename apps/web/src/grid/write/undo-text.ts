import type { CellContext } from '../cell-value.ts'
import { labelText } from '../../ui/show.ts'
import { spotKey } from './cell-spot.ts'
import { columnName, type CellWrites } from './cell-writes.ts'
import { cellsText } from './messages-cells.ts'
import { undoText, type UndoMessageKey } from './messages-undo.ts'
import type { Way } from './steps.ts'
import { UNDER_WAY, type UndoCode } from './undo-codes.ts'
import { isDeleting, type Notice, type NoticeCell, type Shown } from './undo-notice.ts'

// From what became of a press to its sentence (decision 0029, sections 2 to 4). A code without one does not compile.
// Where the rights have changed since, neither the record nor a value is there to be named.

/** So many are told with what stood there and what does. */
const MOST_CELLS = 2

type OfWay = readonly [undo: UndoMessageKey, redo: UndoMessageKey]
const both = (key: UndoMessageKey): OfWay => [key, key]
/** What stands behind the place, "W07, WPS: ...". */
const REASONS: Readonly<Record<Exclude<UndoCode, Whole>, OfWay>> = {
  changed: ['changed', 'changed_redo'],
  linked: both('linked'),
  record_deleted: both('record_deleted'),
  not_found: both('not_found'),
  key_taken: ['key_taken', 'key_taken_redo'],
  target_deleted: ['target_deleted', 'target_deleted_redo'],
  does_not_fit: ['does_not_fit', 'does_not_fit_redo'],
  too_many_dependents: both('too_many_dependents'),
  type_not_ready: both('type_not_ready'),
  time_zone_unknown: both('time_zone_unknown'),
  forbidden: ['forbidden', 'forbidden_redo'],
  already_reverted: ['already_reverted', 'already_reverted_redo'],
  not_revertible: ['not_revertible', 'not_revertible_redo'],
  program_error: both('program_error'),
  write_unknown: both('write_unknown'),
  place_renamed: ['place_renamed', 'place_renamed_redo'],
  no_longer: ['no_longer', 'no_longer_redo'],
}
/** Of a whole record that was to be deleted: the same code says something else. */
const OF_DELETING: Readonly<Partial<Record<UndoCode, UndoMessageKey>>> = {
  changed: 'changed_opening',
  forbidden: 'forbidden_opening',
}
/** Of one that was deleted from a window, or brought back there, and was to come back. */
const OF_RETURNING: Readonly<Partial<Record<UndoCode, UndoMessageKey>>> = {
  changed: 'changed_deletion',
  key_taken: 'key_taken_redo',
  target_deleted: 'target_deleted_return',
}
/** With a sentence of their own. */
type Whole =
  | 'undo_unknown'
  | 'row_unsaved'
  | 'opening'
  | 'opening_unsure'
  | 'deletion_unsure'
  | 'return_unsure'
  | 'gone_before'
  | 'returning'
  | 'deleting'
  | 'still_in_bin'
  | 'returned_before'
  | 'back_unanswered'
  | 'not_returned'
  | 'still_there'
  | 'not_deleted'
  | 'changing'
  | 'change_unsure'
  | 'change_unsure_more'
  | 'not_changed'
  | OfApproval
  | 'bound'
  | 'accepted'
  | 'withdrawal'
  | 'box_open'
  | 'none'
  | OfRules
type OfApproval = Extract<UndoCode, `approv${string}` | 'doubt_gone'>
type OfRules = Extract<UndoCode, `rules_${string}`>

export interface NoticeText {
  /** What was done. */
  readonly done: string
  /** What was not, and why. */
  readonly failed: string
}
export interface NoticeAt {
  /** The record of the cell they stand on. */
  readonly record: string | undefined
}

export function noticeText(
  writes: CellWrites,
  context: CellContext,
  notice: Notice,
  at: NoticeAt,
): NoticeText {
  const { locale } = context
  const { way, stayed, passedOver } = notice
  const say = (
    key: UndoMessageKey,
    params: Readonly<Record<string, string | number>> = {},
  ): string => undoText(locale, key, params)
  const of = ([undo, redo]: OfWay): UndoMessageKey => (way === 'undo' ? undo : redo)

  const valueOf = (cell: NoticeCell, shown: Shown | undefined): string | null => {
    const column = writes.columnAt(cell.spot, notice.view)
    if (shown === undefined || column === undefined) return null
    return writes.shownText(column, shown) ?? cellsText(locale, 'empty')
  }
  const changeText = (cell: NoticeCell): string => {
    const column = writes.columnAt(cell.spot, notice.view)
    if (column === undefined) return nameOf(cell)
    const [name, from, to] = [
      columnName(column, context),
      valueOf(cell, cell.from),
      valueOf(cell, cell.to),
    ]
    // What was typed was no change, as it turned out: there is nothing to be told of it.
    return from === null || to === null || from === to
      ? name
      : say('column_change', { column: name, from, to })
  }
  const nameOf = (cell: NoticeCell): string => {
    const column = writes.columnAt(cell.spot, notice.view)
    if (column !== undefined) return columnName(column, context)
    return labelText(notice.headings?.get(spotKey(cell.spot)) ?? {}, locale, '')
  }
  const row = notice.record === null ? '' : numberOf(writes, notice.record, notice.name)
  const listOf = (texts: readonly string[]): string =>
    texts.filter((text) => text !== '').join(context.t('list_separator'))

  /** Null: what stands there now is not told, so nothing is said of it. */
  const insteadText = (cell: NoticeCell = NO_CELL): string | null => {
    const { instead } = notice
    const column = writes.columnAt(cell.spot, notice.view)
    if (instead === undefined || cell.to === undefined || column === undefined) return null
    const value = writes.shownText(column, cell.to)
    const byRule = instead.isKnown && writes.isOfRule(column, cell.to)
    const now = value === null ? (byRule ? 'now_ruled_empty' : 'now_empty') : null
    const text = say('instead', {
      what: say(instead.wasEmptied ? 'what_emptied' : 'what_typed'),
      now: say(now ?? (byRule ? 'now_ruled' : 'now_other'), { value: value ?? '' }),
    })
    return placedAt(text, [cell])
  }
  const { opening } = notice
  const isGoing = isDeleting(notice)
  const openingText = (): string => {
    if (notice.of !== undefined) return say(isGoing ? 'other_deleted' : 'other_back', { row })
    const unnamed = opening?.of === undefined ? 'row_deleted_unnamed' : 'deleted_unnamed'
    if (isGoing) return row === '' ? say(unnamed) : say('row_deleted', { row })
    return row === '' ? say('row_back_unnamed') : say('row_back', { row })
  }
  /** Done in a window: nothing was undone. */
  const movedText = (): string => {
    if (notice.moved === 'change')
      return row === '' ? say('record_changed_unnamed') : say('record_changed', { row })
    if (notice.moved === 'deletion')
      return row === '' ? say('deleted_unnamed') : say('other_deleted', { row })
    return row === '' ? say('moved_back_unnamed') : say('other_back', { row })
  }
  /** Of a window more cells may have changed than anybody reads, and some that are no columns here: so many. */
  const changesText = (): readonly string[] => {
    const { done } = notice
    const isMany = done.length > MOST_CELLS
    const isUnseen =
      done.length > 1 && done.some(({ spot }) => writes.columnAt(spot, notice.view) === undefined)
    return isMany || isUnseen ? [say('values', { n: done.length })] : done.map(changeText)
  }
  const placed = opening?.isDone === true ? openingText() : listOf([row, ...changesText()])

  /** "W07, WPS: ..."; without a place it begins like any sentence. */
  const placedAt = (text: string, cells: readonly NoticeCell[]): string => {
    const judged = labelText(notice.judged?.heading ?? {}, locale, '')
    const place = listOf([row, judged, ...cells.map(nameOf)])
    return place === '' ? capital(text, locale) : say('with_reason', { place, reason: text })
  }
  if (notice.rules !== undefined && stayed === null) {
    const { skipped } = notice.rules
    return {
      done: say(skipped === 0 ? 'rules_undone' : 'rules_undone_some', { n: skipped }),
      failed: '',
    }
  }
  const judgedText =
    notice.judged === undefined
      ? null
      : placedAt(say(notice.judged.isApproved ? 'judged_right' : 'judged_open'), [])
  if (notice.moved === 'approval' && stayed === null) return { done: judgedText ?? '', failed: '' }
  if (notice.moved !== undefined && stayed === null) return { done: movedText(), failed: '' }
  const isDone = stayed === null || notice.done.length > 0 || opening?.isDone === true
  const what = insteadText(notice.done[0]) ?? judgedText ?? placed
  const done = !isDone
    ? ''
    : [say(of(['undone', 'redone'])), ...(what === '' ? [] : [what])].join(' ')
  const reasonOf = (code: Exclude<UndoCode, Whole>, cells: readonly NoticeCell[]): string => {
    const own = isGoing
      ? OF_DELETING[code]
      : opening?.of === undefined
        ? undefined
        : OF_RETURNING[code]
    const key = code === 'changed' ? changedKey(cells) : of(REASONS[code])
    const ofJudged =
      notice.judged !== undefined && code === 'changed' ? ('changed_judged' as const) : undefined
    const reason = say(ofJudged ?? own ?? key, {
      value: valueOf(cells[0] ?? NO_CELL, cells[0]?.to) ?? '',
    })
    return [say(of(['not_undone', 'not_redone'])), placedAt(reason, cells)].join(' ')
  }
  /** Of one cell also what stands there now, when it is told. */
  const changedKey = (cells: readonly NoticeCell[]): UndoMessageKey => {
    const [cell, ...others] = cells
    const column = cell === undefined ? undefined : writes.columnAt(cell.spot, notice.view)
    if (others.length > 0 || cell?.to === undefined || column === undefined)
      return of(REASONS.changed)
    return writes.shownText(column, cell.to) === null
      ? of(['changed_empty', 'changed_empty_redo'])
      : of(['changed_now', 'changed_now_redo'])
  }
  const wholeText = (code: Whole): string => {
    if (notice.many !== undefined)
      return say(code === 'not_returned' ? 'not_returned_many' : 'return_unsure_many', {
        n: notice.many,
      })
    switch (code) {
      case 'undo_unknown':
        return placedAt(say(of(['undo_unknown', 'redo_unknown'])), stayed?.cells ?? [])
      case 'row_unsaved':
        if (notice.record !== null && notice.record === at.record) return say('row_unsaved_here')
        return row === '' ? say('row_unsaved_unnamed') : say('row_unsaved', { row })
      case 'opening':
        return row === '' ? say('opening_unnamed') : say('opening', { row })
      case 'opening_unsure':
        return say('opening_unsure')
      case 'deletion_unsure':
      case 'return_unsure':
      case 'gone_before':
      case 'returning':
      case 'deleting':
      case 'still_in_bin':
      case 'returned_before':
      case 'back_unanswered':
      case 'not_returned':
      case 'still_there':
      case 'not_deleted':
      case 'changing':
      case 'change_unsure':
      case 'change_unsure_more':
      case 'not_changed':
        return row === '' ? say(`${code}_unnamed`) : say(code, { row })
      case 'approving':
      case 'approval_unsure':
      case 'approval_changed':
      case 'approval_forbidden':
      case 'approval_gone':
      case 'approval_busy':
      case 'approval_failed':
      case 'doubt_gone':
        return placedAt(say(code), [])
      case 'bound':
      case 'accepted':
      case 'withdrawal':
      case 'box_open':
        return say(code)
      case 'none':
        return say(of(['none', 'none_redo']))
      case 'rules_applying':
      case 'rules_undoing':
      case 'rules_unsure':
      case 'rules_lost':
      case 'rules_undo_unsure':
      case 'rules_undo_lost':
      case 'rules_busy':
      case 'rules_again':
      case 'rules_none_left':
      case 'rules_before':
      case 'rules_refused':
      case 'rules_nothing_done':
        return say(code)
    }
  }
  // It is on its way: nothing has failed.
  if (stayed !== null && isComing(stayed.code)) return { done: wholeText(stayed.code), failed: '' }
  const failed =
    stayed === null
      ? ''
      : isWhole(stayed.code)
        ? wholeText(stayed.code)
        : reasonOf(stayed.code, stayed.cells)
  const passed =
    passedOver === 0
      ? []
      : [say(passedOver === 1 ? 'passed_one' : 'passed_over', { n: passedOver })]
  return { done, failed: [...(failed === '' ? [] : [failed]), ...passed].join(' ') }
}

type Coming = (typeof UNDER_WAY)[keyof typeof UNDER_WAY] | 'rules_applying' | 'rules_undoing'
const COMING: readonly UndoCode[] = [...Object.values(UNDER_WAY), 'rules_applying', 'rules_undoing']
const isComing = (code: UndoCode): code is Coming => COMING.includes(code)

const NO_CELL: NoticeCell = { spot: { field: '' } }
const isWhole = (code: UndoCode): code is Whole => !Object.hasOwn(REASONS, code)
const capital = (text: string, locale: string): string =>
  `${text.slice(0, 1).toLocaleUpperCase(locale)}${text.slice(1)}`

/** The whole of it, as in every question whether a record is to be deleted: there is a W07 in many drawings. */
export function wholeNumberOf(writes: CellWrites, record: string, name = ''): string {
  const typed = writes.isUnsavedRow(record) ? writes.numberIn(record) : writes.nameOf(record)
  return typed === '' ? name : typed
}
/** "W07" of "ISO-1001 / SP-02 / W07": where it stands the marked cell shows. */
export const numberOf = (writes: CellWrites, record: string, name?: string): string =>
  wholeNumberOf(writes, record, name).split(' / ').at(-1) ?? ''

export const waitingText = ({ locale }: CellContext, way: Way, isOffline: boolean): string => {
  if (isOffline) return undoText(locale, way === 'undo' ? 'undo_waits' : 'redo_waits')
  return undoText(locale, way === 'undo' ? 'undoing' : 'redoing')
}
