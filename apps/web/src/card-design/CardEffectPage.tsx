import type { ReactElement, ReactNode } from 'react'
import type { CardEffect } from '../api/card-design-client.ts'
import { labelText } from '../ui/show.ts'
import { GENERAL } from './card-draft.ts'
import { boxText, namesText, tabText, type Words } from './card-text.ts'
import { sayCardDesign, sayCount } from './messages-card-design.ts'
import type { TabsDone } from './moved-boxes.ts'

const Part = ({ title, children }: { title: string; children: ReactNode }): ReactElement => (
  <section className="design-part">
    <h3>{title}</h3>
    {children}
  </section>
)

type Moved = CardEffect['fields']['moved'][number]
type Box = Moved['to']

/** Those that go into the same box together, in the order they are told in. */
function byBox<T extends { readonly to: Box }>(
  all: readonly T[],
): readonly { readonly box: Box; readonly fields: readonly T[] }[] {
  const boxes = new Map(all.map(({ to }) => [to.id, to]))
  return [...boxes.values()].map((box) => ({
    box,
    fields: all.filter(({ to }) => to.id === box.id),
  }))
}

/** What is on the card no more because its box was removed: where it goes. */
function goneFrom(box: Box, moved: readonly Moved[]): Readonly<Record<'rest' | 'custom', number>> {
  const to = (id: string): number =>
    moved.filter((one) => one.from.id === box.id && one.to.id === id).length
  return { rest: to('rest'), custom: to('custom') }
}

/** What the card will be like, and for whom: read before it is saved (decision 0032, D8). */
export function CardEffectPage(
  props: Words & { readonly effect: CardEffect; readonly done: TabsDone },
): ReactElement {
  const { effect, done, ...words } = props
  const { locale } = words
  const { tabs, boxes, fields, withoutColumn, endsInstallUndo } = effect
  const say = sayCardDesign(locale)
  const names = (all: readonly Pick<Moved, 'label'>[]): string => namesText(all, words)
  const params = (box: Box): Readonly<Record<string, string>> => ({
    ...{ box: boxText(box.id, box, locale), tab: tabText(box.tab, locale) },
  })
  const arriving = [...fields.moved, ...fields.shown]
  /** "**Ölçüler**: Weld type, Diameter." */
  const newBox = (box: Box, where = ''): ReactElement => (
    <p key={box.id}>
      <b>{boxText(box.id, box, locale)}</b>
      {where === '' ? '' : `, ${where}`}
      {`: ${names(arriving.filter(({ to }) => to.id === box.id))}.`}
    </p>
  )
  const nameOf = (box: Pick<Box, 'id' | 'label'>): string => boxText(box.id, box, locale)
  const newTabs = new Set(tabs.added.map(({ id }) => id))
  const newBoxes = new Set(boxes.added.map(({ id }) => id))
  const alone = boxes.added.filter(({ tab }) => !newTabs.has(tab.id))
  const elsewhere = fields.moved.filter(({ to }) => !newBoxes.has(to.id))
  const moves = [
    ...byBox(elsewhere.filter(({ from, to }) => from.id !== to.id)).map((one) => ({
      ...{ ...one, key: 'effect_moved_to' as const },
    })),
    ...byBox(elsewhere.filter(({ from, to }) => from.id === to.id)).map((one) => ({
      ...{ ...one, key: 'effect_moved_in' as const },
    })),
  ]
  const closed = byBox([
    ...fields.moved.filter(
      ({ from, to }) => to.off === true && from.off !== true && from.id !== to.id,
    ),
    ...fields.shown.filter(({ to }) => to.off === true),
  ])
  const shown = fields.shown.filter(({ to }) => to.off !== true)
  const opened = fields.moved.filter(
    ({ from, to }) => from.off === true && to.off !== true && from.id !== to.id,
  )
  // What was in it goes back among the rest; the others have gone empty by moving what was in them.
  const isRemoved = (box: Box): boolean => {
    const { rest, custom } = goneFrom(box, fields.moved)
    return rest + custom > 0
  }
  const removed = boxes.removed.filter(isRemoved)
  const emptied = boxes.removed.filter((box) => !isRemoved(box))
  // The boxes that go to the first tab because theirs was removed: they are named with it, and not once more on their own.
  const isWithTab = ({ from, tab }: (typeof boxes.moved)[number]): boolean =>
    done.removed.has(from.id) && tab.id === GENERAL
  const goneTabs = tabs.removed.flatMap((tab) => {
    const own = boxes.moved.filter((box) => box.from.id === tab.id && isWithTab(box))
    return own.length > 0 || done.removed.has(tab.id) ? [{ tab, own }] : []
  })
  const emptyTabs = tabs.removed.filter(({ id }) => goneTabs.every(({ tab }) => tab.id !== id))
  const placed = boxes.moved.filter((box) => !isWithTab(box))
  const listed = (all: readonly string[]): string => all.join(words.t('list_separator'))
  // Of what is on the card no more: hidden, or in a box that is closed.
  const hiddenNames = new Set(fields.hidden.map(({ name }) => name))
  const unseen = (isHidden: boolean): ReactElement | null => {
    const those = withoutColumn.filter(({ name }) => hiddenNames.has(name) === isHidden)
    return those.length === 0 ? null : <p>{say('effect_no_column', { names: names(those) })}</p>
  }
  const isInNoTable = fields.hidden.every(({ name }) =>
    withoutColumn.some((one) => one.name === name),
  )
  return (
    <div className="design-effect">
      {tabs.added.length === 0 ? null : (
        <Part title={say('effect_tab')}>
          {tabs.added.map((tab, n) => (
            <div key={tab.id} className="card-new-tab">
              <p>
                <b>{tabText(tab, locale)}</b>
                {say(
                  boxes.added.some((box) => box.tab.id === tab.id)
                    ? 'effect_tab_text'
                    : 'effect_tab_only',
                  { after: tabText(done.beside[n] ?? { label: null }, locale) },
                )}
              </p>
              {boxes.added.filter((box) => box.tab.id === tab.id).map((box) => newBox(box))}
            </div>
          ))}
        </Part>
      )}
      {alone.length === 0 ? null : (
        <Part title={say('effect_box')}>
          {alone.map((box) => newBox(box, say('effect_box_in', params(box))))}
        </Part>
      )}
      {boxes.closed.length === 0 ? null : (
        <Part title={say('effect_box_off')}>
          {boxes.closed.map((box) => (
            <p key={box.id}>
              <b>{nameOf(box)}</b>. {say('effect_box_off_text')}
              {box.id === 'rest' ? ` ${say('effect_rest_off')}` : ''}
            </p>
          ))}
          {unseen(false)}
        </Part>
      )}
      {boxes.opened.length === 0 ? null : (
        <Part title={say('effect_box_on')}>
          {boxes.opened.map((box) => (
            <p key={box.id}>
              <b>{nameOf(box)}</b>. {say('effect_box_on_text')}
            </p>
          ))}
        </Part>
      )}
      {goneTabs.length === 0 ? null : (
        <Part title={say('effect_tab_gone')}>
          {goneTabs.map(({ tab, own }) => (
            <p key={tab.id}>
              <b>{tabText(tab, locale)}</b>.
              {own.length === 0
                ? ''
                : ` ${say('effect_tab_gone_text', { names: listed(own.map(nameOf)) })}`}
            </p>
          ))}
        </Part>
      )}
      {removed.length === 0 ? null : (
        <Part title={say('effect_box_gone')}>
          {removed.map((box) => {
            const { rest, custom } = goneFrom(box, fields.moved)
            const isUnseen = fields.moved.some(
              ({ from, to }) => from.id === box.id && to.id === 'rest' && to.off === true,
            )
            return (
              <p key={box.id}>
                <b>{nameOf(box)}</b>.
                {rest === 0 ? '' : ` ${sayCount(locale, 'effect_gone_rest', rest)}`}
                {custom === 0 ? '' : ` ${sayCount(locale, 'effect_gone_custom', custom)}`}
                {isUnseen ? ` ${say('effect_gone_unseen')}` : ''}
              </p>
            )
          })}
        </Part>
      )}
      {boxes.renamed.length + tabs.renamed.length === 0 ? null : (
        <Part title={say('effect_renamed')}>
          {boxes.renamed.map((box) => (
            <p key={box.id}>
              {say(
                box.was === null && box.id !== 'parents' ? 'effect_box_named' : 'effect_box_name',
                {
                  was: boxText(box.id, { label: box.was }, locale),
                  name: nameOf(box),
                },
              )}
            </p>
          ))}
          {tabs.renamed.map((tab) => (
            <p key={tab.id}>
              {say('effect_tab_name', {
                was: tabText({ label: tab.was }, locale),
                name: tabText(tab, locale),
              })}
            </p>
          ))}
        </Part>
      )}
      {tabs.moved.length === 0 ? null : (
        <Part title={say('effect_tabs_placed')}>
          {tabs.moved.map((tab) => (
            <p key={tab.id}>
              {say('effect_tab_placed', {
                tab: tabText(tab, locale),
                after: tabText(tab.after ?? { label: null }, locale),
              })}
            </p>
          ))}
        </Part>
      )}
      {placed.length === 0 ? null : (
        <Part title={say('effect_placed')}>
          {placed.map((box) => (
            <p key={box.id}>
              {say(box.from.id === box.tab.id ? 'effect_box_within' : 'effect_box_to', {
                ...params(box),
                place:
                  box.after === null
                    ? say('effect_place_first')
                    : say('effect_place_under', { name: nameOf(box.after) }),
              })}
            </p>
          ))}
        </Part>
      )}
      {moves.length === 0 ? null : (
        <Part title={say('effect_moved')}>
          {moves.map(({ key, box, fields: own }) => (
            <p key={`${key} ${box.id}`}>
              {say(key, params(box))} {names(own)}.
            </p>
          ))}
        </Part>
      )}
      {fields.hidden.length === 0 ? null : (
        <Part title={sayCount(locale, 'effect_hidden', fields.hidden.length)}>
          <p>{names(fields.hidden)}.</p>
          <p>
            {sayCount(
              locale,
              isInNoTable ? 'effect_hidden_text_only' : 'effect_hidden_text',
              fields.hidden.length,
            )}
          </p>
          {unseen(true)}
        </Part>
      )}
      {shown.length === 0 ? null : (
        <Part title={sayCount(locale, 'effect_shown', shown.length)}>
          {byBox(shown).map(({ box, fields: own }) => (
            <p key={box.id}>
              {say('effect_moved_to', params(box))} {names(own)}.
            </p>
          ))}
        </Part>
      )}
      {closed.length === 0 ? null : (
        <Part title={say('effect_closed')}>
          {closed.map(({ box, fields: own }) => (
            <p key={box.id}>
              {names(own)}. {say('effect_closed_text', params(box))}
            </p>
          ))}
          {boxes.closed.length === 0 ? unseen(false) : null}
        </Part>
      )}
      {opened.length === 0 ? null : (
        <Part title={say('effect_opened')}>
          <p>
            {names(opened)}. {say('effect_opened_text')}
          </p>
        </Part>
      )}
      {emptyTabs.length + emptied.length === 0 ? null : (
        <Part title={say('effect_removed')}>
          {emptied.length === 0 ? null : (
            <p>{say('effect_removed_boxes', { names: listed(emptied.map(nameOf)) })}</p>
          )}
          {emptyTabs.length === 0 ? null : (
            <p>
              {say('effect_removed_tabs', {
                names: listed(emptyTabs.map((tab) => tabText(tab, locale))),
              })}
            </p>
          )}
        </Part>
      )}
      <Part title={say('effect_whose')}>
        <p>{say('effect_whose_text', { name: labelText(effect.label, locale, '') })}</p>
      </Part>
      <Part title={say('effect_same')}>
        <p>{say('effect_same_text')}</p>
      </Part>
      {endsInstallUndo ? (
        <div className="design-note">
          <p>{say('ends_install')}</p>
        </div>
      ) : null}
    </div>
  )
}
