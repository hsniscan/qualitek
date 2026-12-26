import type { ReactElement } from 'react'
import type { ColumnEffect } from '../api/views-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import type { ColumnDraft } from './column-draft.ts'
import { whatText } from './design-text.ts'
import { sayDesign, type DesignMessageKey } from './messages-design.ts'

export interface EffectPageProps {
  readonly t: Translate
  readonly locale: Locale
  readonly draft: ColumnDraft
  readonly effect: ColumnEffect
}

/** What adding the column does, and for whom: read before it is saved (decision 0031, section 5). */
export function EffectPage({ t, locale, draft, effect }: EffectPageProps): ReactElement {
  const say = sayDesign(locale)
  const { sees, writes, hidden } = effect
  const written = new Set(writes.map(({ role }) => role))
  const part = (
    title: DesignMessageKey,
    roles: ColumnEffect['sees'],
    more: string | null = null,
  ): ReactElement | null =>
    roles.length === 0 ? null : (
      <section className="design-part">
        <h3>{say(title)}</h3>
        <p>
          {roles.map(({ role, label }) => labelText(label, locale, role)).join(t('list_separator'))}
        </p>
        {more === null ? null : <p className="muted">{more}</p>}
      </section>
    )
  return (
    <div className="design-effect">
      <section className="design-part">
        <h3>{draft.label.trim()}</h3>
        <p>{whatText(draft, effect, locale)}</p>
        <p>{say('effect_empty')}</p>
        {effect.isRuleTable ? <p>{say('rule_table')}</p> : null}
      </section>
      {part('writes', writes)}
      {part(
        'sees',
        sees.filter(({ role }) => !written.has(role)),
      )}
      {part('hidden', hidden, say('hidden_text'))}
      <div className="design-note">
        <p>{say('undo_until')}</p>
        {effect.endsInstallUndo ? <p>{say('ends_install')}</p> : null}
      </div>
    </div>
  )
}
