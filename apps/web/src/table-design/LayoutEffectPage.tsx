import { Fragment, type ReactElement, type ReactNode } from 'react'
import type { ArrangeEffect } from '../api/views-client.ts'
import type { ArrangingSeen } from './design-state.ts'
import type { Words } from './design-text.ts'
import { blocksIn, headingOf, isBesideGroup, isGroup } from './layout-draft.ts'
import { sayDesign } from './messages-design.ts'
import { nameOf } from './removal-text.ts'

export interface LayoutEffectPageProps extends Words {
  readonly effect: ArrangeEffect
  /** Null: one column was hidden from its own page, and none was moved. */
  readonly arranging: ArrangingSeen | null
}

/** So many that were moved are each told of; of more, how many there are besides. */
const MOST_MOVED = 5

const Part = ({ title, children }: { title: string; children: ReactNode }): ReactElement => (
  <section className="design-part">
    <h3>{title}</h3>
    {children}
  </section>
)

/** What another arrangement for everybody does, and to whom: read before it is saved (decision 0031, 6b-6, Adım 3). */
export function LayoutEffectPage(props: LayoutEffectPageProps): ReactElement {
  const { t, locale, effect, arranging } = props
  const { moved, hidden, shown, filledUnseen } = effect
  const say = sayDesign(locale)
  const listed = (all: readonly string[]): ReactElement => (
    <p>
      {new Intl.ListFormat(locale === 'tr' ? 'tr' : 'en-GB', { type: 'conjunction' })
        .formatToParts(all)
        .map(({ type, value }, at) => (
          <Fragment key={at}>{type === 'element' ? <b>{value}</b> : value}</Fragment>
        ))}
    </p>
  )
  /** What stands under one heading is told of on a line of its own, and the heading once. */
  const names = (all: ArrangeEffect['hidden']): ReactElement => {
    const paths = new Set(all.map(({ path }) => path))
    const blocks = arranging === null ? [] : blocksIn(arranging.layout, arranging.draft)
    const groups = blocks.filter(isGroup).flatMap((block) => {
      const { id, columns } = block
      const own = columns.filter(({ path }) => paths.has(path))
      const heading = headingOf(block, blocks, (label) => nameOf(label, locale))
      const text =
        own.length === columns.length
          ? `, ${say('columns_in', { n: String(own.length) })}`
          : `: ${own.map(({ label }) => nameOf(label, locale)).join(t('list_separator'))}`
      return own.length === 0 ? [] : [{ id, heading, text, own }]
    })
    const grouped = new Set(groups.flatMap(({ own }) => own.map(({ path }) => path)))
    const single = all.filter(({ path }) => !grouped.has(path))
    return (
      <>
        {single.length === 0 ? null : listed(single.map(({ label }) => nameOf(label, locale)))}
        {groups.map(({ id, heading, text }) => (
          <p key={id}>
            <b>{heading}</b>
            {text}
          </p>
        ))}
      </>
    )
  }
  /** "**WPS**, Diameter sütununun sağına geçer." */
  const goes = ({ path, label, after, within }: ArrangeEffect['moved'][number]): ReactElement => {
    const params = {
      after: after === null ? '' : nameOf(after, locale),
      within: within === undefined ? '' : nameOf(within, locale),
    }
    const isAfterGroup =
      arranging !== null && isBesideGroup(arranging.layout, arranging.draft, path)
    const key =
      within === undefined
        ? after === null
          ? 'goes_first'
          : isAfterGroup
            ? 'goes_beside_group'
            : 'goes_beside'
        : after === null
          ? 'goes_first_within'
          : 'goes_beside_within'
    const [first = '', rest = ''] = say(key, params).split('{name}')
    return (
      <p key={`${path} ${params.within}`}>
        {first}
        <b>{nameOf(label, locale)}</b>
        {rest}
      </p>
    )
  }
  const more = moved.length - MOST_MOVED
  const filled =
    filledUnseen.length === hidden.length
      ? say('effect_filled')
      : say('effect_filled_some', {
          names: filledUnseen.map(({ label }) => nameOf(label, locale)).join(t('list_separator')),
        })
  return (
    <div className="design-effect">
      {moved.length === 0 ? null : (
        <Part title={say('effect_moved')}>
          {moved.slice(0, MOST_MOVED).map(goes)}
          {more > 0 ? (
            <p>{say(more === 1 ? 'goes_more_one' : 'goes_more', { n: String(more) })}</p>
          ) : null}
        </Part>
      )}
      {hidden.length === 0 ? null : (
        <Part title={say('effect_hidden')}>
          {names(hidden)}
          <p>{say(hidden.length === 1 ? 'effect_hidden_text_one' : 'effect_hidden_text')}</p>
          {filledUnseen.length === 0 ? null : <p>{filled}</p>}
        </Part>
      )}
      {shown.length === 0 ? null : <Part title={say('effect_shown')}>{names(shown)}</Part>}
      <Part title={say('effect_whose')}>
        <p>{say('effect_whose_text', { table: nameOf(effect.table, locale) })}</p>
        <p>{say('effect_whose_own')}</p>
      </Part>
      <Part title={say('effect_same')}>
        <p>{say('effect_same_text')}</p>
      </Part>
      {effect.endsInstallUndo ? (
        <div className="design-note">
          <p>{say('ends_install')}</p>
        </div>
      ) : null}
    </div>
  )
}
