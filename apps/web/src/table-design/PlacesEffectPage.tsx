import type { ReactElement, ReactNode } from 'react'
import type { PlacesEffect } from '../api/views-client.ts'
import type { Label } from '../grid/types.ts'
import { placeCountText, rolesText, type Words } from './design-text.ts'
import { sayDesign, type DesignMessageKey } from './messages-design.ts'
import type { LinkPlace, PlacesDraft } from './places-draft.ts'
import { nameOf } from './removal-text.ts'

export interface PlacesEffectPageProps extends Words {
  readonly effect: PlacesEffect
  /** As they are until it is saved, and what they have typed: places of one heading are told together. */
  readonly items: readonly LinkPlace[]
  readonly draft: PlacesDraft
}

type Renamed = PlacesEffect['renamed'][number]
interface Told {
  readonly key: string
  /** Of a heading: from what to what. Null: it is told by itself. */
  readonly heading: { readonly was: string; readonly name: string } | null
  readonly places: readonly { readonly one: Renamed; readonly item: LinkPlace | undefined }[]
}

/** What other places for a link do: read before it is agreed to (decision 0031, 6b-5). */
export function PlacesEffectPage(props: PlacesEffectPageProps): ReactElement {
  const { t, locale, effect, items, draft } = props
  const { renamed, added, removed, moved, sees, writes, tables, endsInstallUndo } = effect
  const say = sayDesign(locale)
  const textOf = (label: Label | null): string => (label === null ? '' : nameOf(label, locale))
  const namesIn = (labels: readonly Label[]): string => labels.map(textOf).join(t('list_separator'))

  /** Those of which only the heading is another one, by the heading; every other one alone. */
  const told = renamed.reduce<readonly Told[]>((all, one, i) => {
    const item = items.find(({ name }) => textOf(name) === textOf(one.was))
    const typed = item === undefined ? undefined : draft.names[item.place]
    const was = item === undefined ? '' : textOf(item.group)
    const name = typed?.group?.trim() ?? ''
    const isHeading = typed?.label === undefined && was !== '' && name !== ''
    const key = isHeading ? `heading ${was} ${name}` : `place ${String(i)}`
    const before = all.find((other) => other.key === key)
    const place = { one, item }
    if (before === undefined)
      return [...all, { key, heading: isHeading ? { was, name } : null, places: [place] }]
    return all.map((other) =>
      other === before ? { ...other, places: [...other.places, place] } : other,
    )
  }, [])

  const section = (title: DesignMessageKey, isThere: boolean, children: ReactNode): ReactNode =>
    isThere ? (
      <section className="design-part">
        <h3>{say(title)}</h3>
        {children}
      </section>
    ) : null
  const importsText = (imports: readonly string[], key: DesignMessageKey): ReactNode =>
    imports.length === 0 ? null : (
      <p className="muted">{say(key, { names: imports.join(t('list_separator')) })}</p>
    )
  const arrow = (was: string, name: string): ReactElement => (
    <p>
      <b>{say('places_renamed_one', { was, name })}</b>
    </p>
  )

  return (
    <div className="design-effect">
      {section(
        'places_renamed',
        renamed.length > 0,
        told.map(({ key, heading, places }) => {
          if (heading === null || places.length < 2)
            return places.map(({ one }) => (
              <div key={key} className="options-one">
                {arrow(textOf(one.was), textOf(one.name))}
                <p className="muted">
                  {placeCountText(one.filled, locale, [
                    'places_reads',
                    'places_reads_one',
                    'places_filled_none',
                  ])}
                </p>
                {importsText(one.imports, 'places_import')}
              </div>
            ))
          return (
            <div key={key} className="options-one">
              {arrow(heading.was, heading.name)}
              {places.map(({ one, item }) => (
                <div key={textOf(one.was)}>
                  <p className="muted">
                    {say('places_count', {
                      name: textOf(item?.label ?? one.name),
                      text: placeCountText(one.filled, locale, [
                        'places_filled',
                        'places_filled_one',
                        'places_filled_none',
                      ]).toLocaleLowerCase(locale),
                    })}
                  </p>
                  {importsText(one.imports, 'places_import')}
                </div>
              ))}
              <p className="muted">{say('places_reads_heading')}</p>
            </div>
          )
        }),
      )}
      {section(
        'places_added',
        added.length > 0,
        <>
          {added.map(({ name, after }, i) => (
            <div key={`${String(i)} ${textOf(name)}`} className="options-one">
              <p>
                <b>{textOf(name)}</b>
              </p>
              <p className="muted">
                {after === null
                  ? say('places_first')
                  : say('places_beside', { name: textOf(after) })}
              </p>
            </div>
          ))}
          <p className="muted">{say('places_counted')}</p>
        </>,
      )}
      {removed === null
        ? null
        : section(
            'places_gone',
            true,
            <>
              <p>
                <b>{textOf(removed.name)}</b>
              </p>
              {importsText(removed.imports, 'places_import_gone')}
            </>,
          )}
      {section('places_moved', moved.length > 0, <p>{namesIn(moved)}</p>)}
      {section(
        'places_who',
        added.length > 0,
        <>
          <p>{say('places_who_text')}</p>
          {sees.length === 0 ? null : (
            <p className="muted">{say('places_sees', { names: rolesText(sees, { t, locale }) })}</p>
          )}
          {writes.length === 0 ? null : (
            <p className="muted">
              {say('places_writes', { names: rolesText(writes, { t, locale }) })}
            </p>
          )}
        </>,
      )}
      {section('places_tables', tables.length > 0, <p>{namesIn(tables)}</p>)}
      <div className="design-note">
        <p>{say('places_safe')}</p>
        {endsInstallUndo ? <p>{say('ends_install')}</p> : null}
      </div>
    </div>
  )
}
