import type { ErrorCode } from '../api/contract.ts'
import type { CardEffect } from '../api/card-design-client.ts'
import { errorText } from '../auth/FormAlert.tsx'
import { cardText } from '../card/messages-card.ts'
import type { Label } from '../grid/types.ts'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import type { WrongNaming } from './card-draft.ts'
import type { CardSeen, Said } from './card-state.ts'
import { sayCardDesign, sayCount, type CardDesignMessageKey } from './messages-card-design.ts'

// The sentences of "Kartı düzenle" that are put together (decision 0032, 7c): what a tab and a box are called, what came
// of a request, and what was done.

export interface Words {
  readonly t: Translate
  readonly locale: Locale
}
interface Named {
  readonly label: Label | null
}

const OWN_BOXES = { parents: 'box_parents', rest: 'box_rest', custom: 'box_custom' } as const
const isOwn = (key: string): key is keyof typeof OWN_BOXES => key in OWN_BOXES

export const tabText = ({ label }: Named, locale: Locale): string =>
  label === null ? cardText(locale, 'tab_general') : labelText(label, locale, '')
export const boxText = (key: string, { label }: Named, locale: Locale): string => {
  if (label !== null) return labelText(label, locale, '')
  return isOwn(key) ? cardText(locale, OWN_BOXES[key]) : sayCardDesign(locale)('unnamed')
}
/** Where a box stands in its tab. `under`: what the one over it is called; null: there is none. */
export const placeText = (under: string | null, locale: Locale): string => {
  const say = sayCardDesign(locale)
  return under === null ? say('place_first') : say('place_under', { name: under })
}
/** In one line. */
export const namesText = (
  all: readonly { readonly label: Label }[],
  { t, locale }: Words,
): string => all.map(({ label }) => labelText(label, locale, '')).join(t('list_separator'))

const WRONG_KEYS: Readonly<
  Record<WrongNaming['at'], Readonly<Record<WrongNaming['rule'], CardDesignMessageKey>>>
> = {
  tab: {
    ...{ empty: 'tab_empty', long: 'name_long', unseen: 'name_unseen' },
    ...{ same: 'tab_same', fixed: 'name_fixed', many: 'tab_many' },
  },
  box: {
    ...{ empty: 'box_empty', long: 'name_long', unseen: 'name_unseen' },
    ...{ same: 'box_same', fixed: 'name_fixed', many: 'box_many' },
  },
}
/** The general sentences of these speak of roles, of a form or of an installation. */
const ERROR_KEYS: Readonly<Partial<Record<ErrorCode, CardDesignMessageKey>>> = {
  validation_failed: 'rejected',
  definition_changed: 'keeps_changing',
  definition_outdated: 'outdated',
  not_latest: 'not_latest',
  already_reverted: 'already_undone',
  project_archived: 'archived',
  service_busy: 'busy',
}

export function saidText(said: Said, words: Words): string {
  const say = sayCardDesign(words.locale)
  switch (said.is) {
    case 'wrong':
      return say(WRONG_KEYS[said.wrong.at][said.wrong.rule])
    case 'not_put': {
      const names = {
        name: boxText(said.box.key, said.box, words.locale),
        tab: tabText(said.tab, words.locale),
      }
      return say('box_not_put', names)
    }
    case 'refused': {
      const key = ERROR_KEYS[said.error.code]
      return key === undefined ? errorText(words.t, said.error) : say(key)
    }
    case 'unknown':
      return say(said.by === 'saving' ? 'save_unknown' : 'undo_unknown')
    case 'carried': {
      const lost =
        said.lost.length === 0 ? [] : [say('lost', { names: namesText(said.lost, words) })]
      const boxes = (['lost_boxes', 'lost_switch'] as const).flatMap((key) => {
        const those = said.lostBoxes.filter(
          ({ isMet }) => (isMet === true) === (key === 'lost_switch'),
        )
        const names = new Set(those.map((box) => boxText(box.key, box, words.locale)))
        return names.size === 0
          ? []
          : [say(key, { names: [...names].join(words.t('list_separator')) })]
      })
      const gone = new Set(said.lostTabs.map((tab) => tabText(tab, words.locale)))
      const tabs =
        gone.size === 0
          ? []
          : [say('lost_tabs', { names: [...gone].join(words.t('list_separator')) })]
      const again = said.isAgain ? [say('again')] : []
      return [say('carried'), ...lost, ...boxes, ...tabs, ...again].join(' ')
    }
    case 'met': {
      const labelled = said.boxes.map((box) => boxText(box.key, box, words.locale))
      return say('tab_met', { names: labelled.join(words.t('list_separator')) })
    }
    case 'bare':
      return say('tab_bare')
    case 'again':
    case 'as_it_is':
      return say(said.is)
  }
}

/** What a reader hears while something is on its way. */
export function workText({ work, isWaiting }: CardSeen, locale: Locale): string | null {
  return work === null ? null : sayCardDesign(locale)(isWaiting ? 'waiting' : work)
}

/** What was done here, in a sentence; null: nothing, or it is not to be taken back any more. */
export function doneText({ done }: CardSeen, label: Label, locale: Locale): string | null {
  if (done === null) return null
  const name = labelText(label, locale, '')
  return sayCardDesign(locale)(done.was === 'arranged' ? 'done' : 'undone', { name })
}

/** "1 sekme ve 2 başlık eklendi, 3 alan karttan gizlendi."; what was moved into a new box is not said twice. */
export function countsText({ tabs, boxes, fields }: CardEffect, locale: Locale): string {
  const [newTabs, newBoxes] = [tabs.added.length, boxes.added.length]
  const added = new Set(boxes.added.map(({ id }) => id))
  const isBoth = newTabs > 0 && newBoxes > 0
  const both = { tabs: newTabs.toLocaleString(locale), boxes: newBoxes.toLocaleString(locale) }
  // A new one that is closed is a new one.
  const off = boxes.closed.filter(({ id }) => !added.has(id))
  const counts = [
    ...(isBoth
      ? []
      : ([
          ['count_tabs', newTabs],
          ['count_boxes', newBoxes],
        ] as const)),
    ['count_tabs_gone', tabs.removed.length],
    ['count_boxes_gone', boxes.removed.length],
    ['count_off', off.length],
    ['count_on', boxes.opened.length],
    ['count_names', boxes.renamed.length],
    ['count_tab_names', tabs.renamed.length],
    ['count_tabs_placed', tabs.moved.length],
    ['count_placed', boxes.moved.length],
    ['count_moved', fields.moved.filter(({ to }) => !added.has(to.id)).length],
    ['count_hidden', fields.hidden.length],
    ['count_shown', fields.shown.length],
  ] as const
  const all = [
    ...(isBoth ? [sayCardDesign(locale)('count_both', both)] : []),
    ...counts.flatMap(([key, n]) => (n === 0 ? [] : [sayCount(locale, key, n)])),
  ].join(', ')
  return all === '' ? '' : `${all.charAt(0).toLocaleUpperCase(locale)}${all.slice(1)}.`
}
