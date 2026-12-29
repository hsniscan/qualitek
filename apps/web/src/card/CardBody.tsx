import type { ReactElement } from 'react'
import type { CardLayout, CardTab } from '../api/card-schemas.ts'
import type { Restoring } from '../grid/history/HistoryBody.tsx'
import { labelText } from '../ui/show.ts'
import { Box, BoxNote, NamedBox } from './Box.tsx'
import {
  boxesToDraw,
  fieldLabel,
  hasPressed,
  heldIn,
  LINKS_TAB,
  type DrawnBox,
} from './card-lines.ts'
import { CardHistory } from './CardHistory.tsx'
import { Coming, Facts, Group, InnerRows, Places } from './FieldBoxes.tsx'
import { foldOf } from './folded-boxes.ts'
import type { CardKit } from './kit.ts'
import { LinkedLines, LinkedTable, Links } from './LinkBoxes.tsx'
import type { CardMessageKey } from './messages-card.ts'
import type { CardNow } from './use-card.ts'

/** The names of the boxes that are the card's own, by their ids. */
const OWN_BOXES: Readonly<Record<string, CardMessageKey>> = {
  parents: 'box_parents',
  rest: 'box_rest',
  custom: 'box_custom',
  own_links: 'box_own_links',
}

export interface CardBodyProps {
  readonly kit: CardKit
  readonly layout: CardLayout
  readonly tab: CardTab
  readonly now: CardNow
  /** Values that are drawn whatever their condition says. */
  readonly held: ReadonlySet<string>
  readonly timeZone: string
  readonly restoring: Restoring | null
  readonly version: number | null
  readonly isSaving: boolean
}

/** What stands under one tab. */
export function CardBody(props: CardBodyProps): ReactElement {
  const { kit, layout, tab, now } = props
  const { linked, more, onRetry } = now
  const boxes = boxesToDraw(tab, now.record, now.unmet, props.held)
  if (boxes.length === 0) return <BoxNote>{kit.say('no_info')}</BoxNote>
  const isAlone = tab.boxes.length === 1
  const single = boxes.filter((box) => !(tab.id === LINKS_TAB && box.kind === 'linked'))
  const pointing =
    tab.id === LINKS_TAB ? boxes.flatMap((box) => (box.kind === 'linked' ? [box] : [])) : []
  const { hand } = kit
  const isChanged =
    hand !== null && boxes.some((box) => hasPressed(box, (path) => hand.columnOf(path) !== null))
  return (
    <>
      {single.map((box, at) => (
        <OneBox key={box.id} {...props} {...{ box, isAlone }} isChanged={isChanged && at === 0} />
      ))}
      {pointing.length === 0 ? null : (
        <LinkedLines
          {...{ kit, linked, more, onRetry }}
          boxes={pointing}
          // Only the fields of its own type have a name on this card.
          fieldOf={({ type, field }) => {
            const label = type === layout.type ? fieldLabel(layout, field) : null
            return label === null ? null : labelText(label, kit.context.locale, '')
          }}
        />
      )}
    </>
  )
}

function OneBox(
  props: CardBodyProps & {
    readonly box: DrawnBox
    readonly isAlone: boolean
    /** It says how a value of the tab is changed. */
    readonly isChanged: boolean
  },
): ReactElement {
  const { kit, tab, box, isAlone, now, timeZone, restoring, version, isSaving } = props
  const { record, ask, onRetry } = now
  if (box.kind === 'history')
    return record === null ? (
      <Box>
        <Coming />
      </Box>
    ) : (
      <CardHistory
        {...{ kit, record, version, isSaving, restoring }}
        history={{ ask, timeZone }}
        onGone={onRetry}
      />
    )
  const own = OWN_BOXES[box.id]
  const name =
    box.label === null
      ? own === undefined
        ? ''
        : kit.say(own)
      : labelText(box.label, kit.context.locale, '')
  // One alone that is called as its tab is: the tab says it.
  const isSaid = isAlone && name === labelText(tab.label ?? {}, kit.context.locale, '')
  const said = [
    ...(own === 'box_custom' ? [kit.say('box_custom_about')] : []),
    ...(props.isChanged ? [kit.say('change_about')] : []),
  ]
  const about = said.length === 0 ? {} : { about: said.join(' · ') }
  const inside = <InBox {...{ kit, now, box }} />
  if (name === '' || isSaid) return <Box {...about}>{inside}</Box>
  const kept = heldIn(box, props.held)
  return (
    <NamedBox
      {...{ title: name, ...about }}
      fold={foldOf(kit.folded, box.id)}
      stays={kept === null ? null : <InBox {...{ kit, now, box: kept }} />}
    >
      {inside}
    </NamedBox>
  )
}

function InBox({
  kit,
  now,
  box,
}: Pick<CardBodyProps, 'kit' | 'now'> & { readonly box: DrawnBox }): ReactElement | null {
  const { record, unmet, linked, more, onRetry } = now
  switch (box.kind) {
    case 'facts':
      return <Facts {...{ kit, record }} fields={box.fields} />
    case 'places':
      return <Places {...{ kit, record, box }} />
    case 'group':
      return <Group {...{ kit, record, unmet, box }} />
    case 'rows':
      return <InnerRows {...{ kit, record, box }} />
    case 'links':
      // Another record begins with a short list again.
      return (
        <Links
          key={record?.id}
          {...{ kit, record }}
          fields={box.fields}
          isNamed={box.id === 'own_links'}
        />
      )
    case 'linked':
      return <LinkedTable {...{ kit, linked, more, onRetry, box }} />
    case 'history':
      return null
  }
}
