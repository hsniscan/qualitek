import type { ReactElement, ReactNode } from 'react'
import type { CardEffect } from '../api/card-design-client.ts'
import { labelText } from '../ui/show.ts'
import { boxText, namesText, tabText, type Words } from './card-text.ts'
import { sayCardDesign, sayCount } from './messages-card-design.ts'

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

/** What the card will be like, and for whom: read before it is saved (decision 0032, D8). */
export function CardEffectPage({ effect, ...words }: Words & { effect: CardEffect }): ReactElement {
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
    ...fields.moved.filter(({ from, to }) => to.off === true && from.off !== true),
    ...fields.shown.filter(({ to }) => to.off === true),
  ])
  const shown = fields.shown.filter(({ to }) => to.off !== true)
  const opened = fields.moved.filter(({ from, to }) => from.off === true && to.off !== true)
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
          {tabs.added.map((tab) => (
            <div key={tab.id} className="card-new-tab">
              <p>
                <b>{tabText(tab, locale)}</b>
                {say('effect_tab_text')}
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
          {unseen(false)}
        </Part>
      )}
      {opened.length === 0 ? null : (
        <Part title={say('effect_opened')}>
          <p>
            {names(opened)}. {say('effect_opened_text')}
          </p>
        </Part>
      )}
      {tabs.removed.length + boxes.removed.length === 0 ? null : (
        <Part title={say('effect_removed')}>
          {boxes.removed.length === 0 ? null : (
            <p>
              {say('effect_removed_boxes', {
                names: boxes.removed
                  .map((box) => boxText(box.id, box, locale))
                  .join(words.t('list_separator')),
              })}
            </p>
          )}
          {tabs.removed.length === 0 ? null : (
            <p>
              {say('effect_removed_tabs', {
                names: tabs.removed
                  .map((tab) => tabText(tab, locale))
                  .join(words.t('list_separator')),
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
