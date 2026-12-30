import type { ReactElement, ReactNode } from 'react'
import type { OptionsEffect } from '../api/views-client.ts'
import { numberText } from '../grid/cell-value.ts'
import type { Words } from './design-text.ts'
import { sayDesign, type DesignMessageKey } from './messages-design.ts'
import { nameOf, usedLines } from './removal-text.ts'

export interface OptionsEffectPageProps extends Words {
  readonly effect: OptionsEffect
}

/** What other options for a list do, in every table that uses it: read before it is agreed to (decision 0031, 6b-4). */
export function OptionsEffectPage({ t, locale, effect }: OptionsEffectPageProps): ReactElement {
  const { renamed, added, closed, opened, onlyNames, tables, ruleTables, endsInstallUndo } = effect
  const say = sayDesign(locale)
  const countOf = (
    filled: number,
    [many, one, none]: readonly [DesignMessageKey, DesignMessageKey, DesignMessageKey],
  ): string =>
    filled === 0
      ? say(none)
      : filled === 1
        ? say(one)
        : say(many, { n: numberText(filled, locale, undefined) })
  const part = (
    title: DesignMessageKey,
    all: readonly unknown[],
    children: ReactNode,
  ): ReactNode =>
    all.length === 0 ? null : (
      <section className="design-part">
        <h3>{say(title)}</h3>
        {children}
      </section>
    )
  const options = (names: readonly OptionsEffect['added'][number][]): ReactNode =>
    names.map((label, i) => (
      // Two that are read alike are still two.
      <p key={`${String(i)} ${nameOf(label, locale)}`} className="options-name">
        <b>{nameOf(label, locale)}</b>
      </p>
    ))
  return (
    <div className="design-effect">
      {part(
        'options_renamed',
        renamed,
        renamed.map(({ was, label, filled, usedIn, losesShort }, i) => (
          <div key={`${String(i)} ${nameOf(was, locale)}`} className="options-one">
            <p>
              <b>
                {say('options_renamed_one', {
                  was: nameOf(was, locale),
                  name: nameOf(label, locale),
                })}
              </b>
            </p>
            <p className="muted">
              {onlyNames
                ? say('options_heading')
                : countOf(filled, ['options_filled', 'options_filled_one', 'options_filled_none'])}
            </p>
            {usedIn.length === 0 ? null : (
              <p className="muted">
                {say('options_used_in', { names: usedLines(usedIn, { t, locale }).join('; ') })}
              </p>
            )}
            {losesShort === undefined ? null : (
              <p className="muted">{say('options_short', { name: nameOf(losesShort, locale) })}</p>
            )}
          </div>
        )),
      )}
      {part(
        'options_added',
        added,
        <>
          {options(added)}
          {ruleTables.length === 0 ? null : (
            <p className="muted">
              {say('options_rules', {
                tables: ruleTables.map(({ label }) => nameOf(label, locale)).join('”, “'),
              })}
            </p>
          )}
        </>,
      )}
      {part(
        'options_turned_off',
        closed,
        closed.map(({ label, filled }, i) => (
          <div key={`${String(i)} ${nameOf(label, locale)}`} className="options-one">
            {options([label])}
            <p className="muted">
              {countOf(filled, [
                'options_off_filled',
                'options_off_filled_one',
                'options_filled_none',
              ])}{' '}
              {say('options_off_text')}
            </p>
          </div>
        )),
      )}
      {part(
        'options_turned_on',
        opened,
        <>
          {options(opened)}
          <p className="muted">{say('options_on_text')}</p>
        </>,
      )}
      {part(
        'options_changing_tables',
        tables,
        <p>{tables.map((label) => nameOf(label, locale)).join(t('list_separator'))}</p>,
      )}
      <div className="design-note">
        <p>{say('options_nothing_deleted')}</p>
        {endsInstallUndo ? <p>{say('ends_install')}</p> : null}
      </div>
    </div>
  )
}
