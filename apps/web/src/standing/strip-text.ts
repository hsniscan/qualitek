import type { TableView } from '../api/views-client.ts'
import type { Locale, MessageKey, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import {
  offersOf,
  type Counted,
  type Press,
  type RunSeen,
  type Stuck,
  type Work,
} from './standing-run.ts'

// What stands over a table of rules (decision 0030, section 5), as sentences and a button.

/** One sentence; `strong`: the number in it. */
export interface Sentence {
  readonly before: string
  readonly strong?: string
  readonly after?: string
  /** It only goes with the one before. */
  readonly isAside?: true
}
export interface Strip {
  readonly icon: 'info' | 'done' | 'warning' | 'busy'
  readonly isWarning: boolean
  readonly sentences: readonly Sentence[]
  readonly presses: readonly StripPress[]
}
export interface StripPress {
  readonly does: Press
  readonly label: string
  /** It was pressed and is still at it, or it has only just come. */
  readonly isLocked: boolean
}

export interface StripContext {
  readonly t: Translate
  readonly locale: Locale
  /** What the types are called the rules are for. */
  readonly appliesTo: NonNullable<TableView['appliesTo']>
}

/** Stands in no text. */
const MARK = '\u0000'
const plain = (before: string): Sentence => ({ before })
function marked(
  { t }: StripContext,
  key: MessageKey,
  strong: string,
  params: Readonly<Record<string, string>> = {},
): Sentence {
  const [before = '', after = ''] = t(key, { ...params, count: MARK }).split(MARK)
  return { before, strong, after }
}
const recordsOf = ({ t, locale }: StripContext, n: number): string =>
  t(n === 1 ? 'standing_records_one' : 'standing_records_other', { n: n.toLocaleString(locale) })

function willText(context: StripContext, { types }: Extract<Counted, { is: 'will' }>): Sentence[] {
  const { t, locale, appliesTo } = context
  const all = types.reduce((sum, { changes }) => sum + changes, 0)
  // The names come without their ids: they are said where there can be no doubt that they are those that change.
  const areThese = appliesTo.length === types.length && types.every(({ changes }) => changes > 0)
  const names = areThese
    ? appliesTo.map((label) => labelText(label, locale, '')).filter((name) => name !== '')
    : []
  const kept = types.reduce((sum, one) => sum + one.kept, 0)
  const will =
    names.length === 0
      ? marked(context, 'standing_will_plain', recordsOf(context, all))
      : marked(context, 'standing_will', recordsOf(context, all), {
          types: names.join(t('list_separator')),
        })
  if (kept === 0) return [will]
  const count = recordsOf(context, kept)
  const left = t(kept === 1 ? 'standing_kept_one' : 'standing_kept_other', {
    ...{ count, n: kept.toLocaleString(locale) },
  })
  return [will, { before: left, isAside: true }]
}

const LONG = { apply: 'standing_applying_long', undo: 'standing_undoing_long' } as const
const SHORT = { apply: 'standing_applying', undo: 'standing_undoing' } as const
const AGAIN = { busy: 'standing_again_busy', silent: 'standing_again_silent' } as const
const STUCK = {
  ...{ busy: 'standing_stuck_busy', unknown: 'standing_stuck_unknown' },
  refused: 'standing_stuck_refused',
} as const satisfies Record<Stuck['why'], MessageKey>
const ACTION = {
  ...{ apply: 'standing_apply', undo: 'standing_undo', retry: 'retry' },
} as const satisfies Record<Press, MessageKey>

function workText({ t }: StripContext, { what, isLong, again }: Work): Strip {
  const said = again !== null ? AGAIN[again] : (isLong ? LONG : SHORT)[what]
  return {
    ...{ icon: 'busy', isWarning: false, sentences: [plain(t(said))] },
    presses: [{ does: what, label: t(ACTION[what]), isLocked: true }],
  }
}

function toldText(context: StripContext, { told }: RunSeen): readonly Sentence[] {
  const { t } = context
  switch (told?.is) {
    case undefined:
      return []
    case 'rules_changed':
      return [plain(t('standing_rules_changed'))]
    case 'refused':
      return [plain(t('standing_refused'))]
    case 'nothing_left':
      return [plain(t('standing_nothing_left'))]
    case 'undone_before':
      return [plain(t('standing_undone_before'))]
    case 'undo_refused':
      return [plain(t('standing_undo_refused'))]
    case 'undone': {
      const { reverted, skipped } = told
      const back =
        reverted === 0
          ? plain(t('standing_undone_none'))
          : marked(context, 'standing_undone', recordsOf(context, reverted))
      if (skipped === 0) return [back]
      return [back, marked(context, 'standing_skipped', recordsOf(context, skipped))]
    }
  }
}

/** What the count says, and whether it is something to look out for. */
function countText(
  context: StripContext,
  { counted, told, applied }: RunSeen,
): readonly Sentence[] {
  const { t } = context
  switch (counted.is) {
    case 'none':
      return []
    case 'counting':
      return [{ before: t('standing_counting'), isAside: true }]
    case 'will': {
      const said = willText(context, counted)
      // Where more is to be said there is no room for it; whoever has pressed has read it before.
      return told === null && applied === null
        ? said
        : said.filter(({ isAside }) => isAside !== true)
    }
    case 'too_many':
      return [marked(context, 'standing_too_many', t('standing_too_many_count'))]
    case 'failed':
      return [plain(t('standing_failed'))]
  }
}

function iconOf({ counted, applied, told }: RunSeen): Strip['icon'] {
  if (counted.is === 'too_many') return 'warning'
  if (counted.is === 'counting') return 'busy'
  return counted.is === 'none' && applied !== null && told === null ? 'done' : 'info'
}

/** Null: there is nothing to say, and nothing is drawn. */
export function stripOf(context: StripContext, seen: RunSeen): Strip | null {
  const { t } = context
  const { counted, work, stuck, applied, told } = seen
  if (work !== null) return workText(context, work)
  const presses = offersOf(seen).map((does) => ({
    ...{ does, label: t(ACTION[does]), isLocked: seen.isHeld },
  }))
  if (stuck !== null) {
    const sentences = [plain(t(STUCK[stuck.why]))]
    return { icon: 'warning', isWarning: true, sentences, presses }
  }
  const sentences = [...toldText(context, seen)]
  if (applied !== null) {
    // Beside what became of another press, or what another one would do, it is said that it is of before.
    const isAlone = told === null && (counted.is === 'none' || counted.is === 'counting')
    const key = isAlone ? 'standing_applied' : 'standing_applied_before'
    sentences.push(marked(context, key, recordsOf(context, applied.changed)))
  }
  sentences.push(...countText(context, seen))
  if (sentences.length === 0) return null
  const icon = iconOf(seen)
  return { icon, isWarning: icon === 'warning', sentences, presses }
}
