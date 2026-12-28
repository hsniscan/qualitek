import type { ReactElement } from 'react'
import type { ColumnEffect, ColumnRight, RenameEffect } from '../api/views-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import type { DesignSeen } from './design-state.ts'
import { rolesText, whatText } from './design-text.ts'
import { sayDesign, type DesignMessageKey } from './messages-design.ts'
import { OutsidePart } from './OutsidePart.tsx'

export interface EffectPageProps {
  readonly t: Translate
  readonly locale: Locale
  readonly seen: DesignSeen
  readonly effect: ColumnEffect
  /** Records are also filled in in a window. */
  readonly hasForm: boolean
  readonly onOpen: (role: string, may: ColumnRight | null) => void
}

/**
 * What adding the column does, and for whom: read before it is saved (decision 0031, section 5). What a role outside the
 * house gets of it is chosen here, for only here it is known which of them read these records.
 */
export function EffectPage(props: EffectPageProps): ReactElement {
  const { t, locale, seen, effect, hasForm, onOpen } = props
  const { draft, design, open, work, isUnsettled } = seen
  const say = sayDesign(locale)
  const { sees, writes, hidden, outside = [] } = effect
  const isOutside = new Set(outside.map(({ role }) => role))
  const written = new Set(writes.map(({ role }) => role))
  /** `roles`: those outside the house have a part of their own. */
  const part = (
    title: DesignMessageKey,
    roles: ColumnEffect['sees'],
    more: string | null = null,
  ): ReactElement | null => {
    const those = roles.filter(({ role }) => !isOutside.has(role))
    return those.length === 0 ? null : (
      <section className="design-part">
        <h3>{say(title)}</h3>
        <p>{rolesText(those, { t, locale })}</p>
        {more === null ? null : <p className="muted">{more}</p>}
      </section>
    )
  }
  return (
    <div className="design-effect">
      <section className="design-part">
        <h3>{draft.label.trim()}</h3>
        <p>{whatText(draft, effect, design?.lists ?? [], { t, locale })}</p>
        <p>{say('effect_empty')}</p>
        {hasForm ? <p>{say('not_in_form')}</p> : null}
        {effect.isRuleTable ? <p>{say('rule_table')}</p> : null}
      </section>
      {part('writes', writes)}
      {part(
        'sees',
        sees.filter(({ role }) => !written.has(role)),
      )}
      {outside.length === 0 ? null : (
        <OutsidePart
          {...{ locale, outside, open, onOpen }}
          type={draft.type}
          // Another choice while nobody knows whether this one was saved would add a second column.
          isShut={work !== null || isUnsettled}
        />
      )}
      {part('hidden', hidden, say('hidden_text'))}
      <div className="design-note">
        <p>{say('undo_until')}</p>
        {effect.endsInstallUndo ? <p>{say('ends_install')}</p> : null}
      </div>
    </div>
  )
}

export interface NameEffectPageProps {
  readonly t: Translate
  readonly locale: Locale
  readonly effect: RenameEffect
}

/** What another name for a column does (decision 0031, "6b-2'nin tarifi"). */
export function NameEffectPage({ t, locale, effect }: NameEffectPageProps): ReactElement {
  const say = sayDesign(locale)
  const { was, label, tables, endsInstallUndo } = effect
  const nameOf = (one: RenameEffect['was']): string => labelText(one, locale, '')
  return (
    <div className="design-effect">
      <section className="design-part">
        <h3>{say('name_effect', { was: nameOf(was), name: nameOf(label) })}</h3>
        <p>{say('name_effect_text')}</p>
      </section>
      {tables.length < 2 ? null : (
        <section className="design-part">
          <h3>{say('name_tables')}</h3>
          <p>{tables.map(nameOf).join(t('list_separator'))}</p>
        </section>
      )}
      {endsInstallUndo ? (
        <div className="design-note">
          <p>{say('ends_install')}</p>
        </div>
      ) : null}
    </div>
  )
}
