import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type ReactElement,
} from 'react'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { CellContext } from '../grid/cell-value.ts'
import { FullPanel } from '../grid/FullPanel.tsx'
import type { GridColumn, Label } from '../grid/types.ts'
import { useQuiet } from '../grid/write/use-quiet.ts'
import { useBackClosesIt } from '../ui/back.ts'
import { ChevronLeftIcon, PeopleIcon } from '../ui/icons.tsx'
import { labelText } from '../ui/show.ts'
import '../styles/table-design.css'
import { ArchivedList } from './ArchivedList.tsx'
import { ChangeBand } from './ChangeBand.tsx'
import { ColumnForm } from './ColumnForm.tsx'
import { ColumnList } from './ColumnList.tsx'
import { ColumnPage } from './ColumnPage.tsx'
import {
  changeOf,
  isKept,
  isOfName,
  isOfNew,
  LISTS,
  type DesignRun,
  type DesignSeen,
  type Stage,
} from './design-state.ts'
import type { Wrong } from './column-draft.ts'
import { boxOf, changeText, headingsAt, saidText, workText, type Words } from './design-text.ts'
import { EffectPage, NameEffectPage } from './EffectPage.tsx'
import { LayoutEffectPage } from './LayoutEffectPage.tsx'
import { LayoutPage } from './LayoutPage.tsx'
import { ListsPage } from './ListsPage.tsx'
import { OptionsEffectPage } from './OptionsEffectPage.tsx'
import { OptionsPage } from './OptionsPage.tsx'
import { PlacesEffectPage } from './PlacesEffectPage.tsx'
import { PlacesPage } from './PlacesPage.tsx'
import { NO_PLACES } from './places-draft.ts'
import { placesNow } from './placing.ts'
import { sayDesign, type DesignMessageKey } from './messages-design.ts'
import { NewNamePage } from './NewNamePage.tsx'
import { Buttons, Locked, Question } from './PanelParts.tsx'
import { StandingEffectPage } from './StandingEffectPage.tsx'
import { useLeaving } from './use-leaving.ts'
import { ROW } from './use-row-drag.ts'

export interface DesignPanelProps {
  readonly context: CellContext
  /** Of the project. */
  readonly timeZone: string
  readonly run: DesignRun
  /** What the table is called. */
  readonly label: Label
  readonly columns: readonly GridColumn[]
  /** Records are also filled in in a window: the new column is not in it. */
  readonly hasForm: boolean
  /** They may not change it any more: what they typed is only read. */
  readonly isClosed: boolean
  readonly onClose: () => void
}

/** What the page of the places is called; of its summary the way back. */
const placesTitle = ({ column }: DesignSeen, { locale }: Words): string =>
  sayDesign(locale)('places_title', { name: labelText(column?.page?.label ?? {}, locale, '') })

/** What the page is called. */
function titleOf(seen: DesignSeen, words: Words): string {
  const { stage, column, effect, group, design } = seen
  const { locale } = words
  const say = sayDesign(locale)
  // What they are the places of only its page says: until it is read it is the row that was pressed.
  if (stage === 'places' && column !== null && column.page !== null) return placesTitle(seen, words)
  if (stage === 'form' && group !== null && design !== null)
    return say('group_add', { names: headingsAt(group, design.layout, words).names })
  if ((stage === 'column' || stage === 'places') && column !== null)
    return labelText(column.of.label, locale, column.of.place)
  if (stage === 'effect' && effect !== null && 'kind' in effect && effect.kind === 'archive')
    return say('archive_title', { name: labelText(effect.label, locale, '') })
  return say(TITLES[stage])
}
const TITLES: Readonly<Record<Stage, DesignMessageKey>> = {
  ...{ list: 'title', form: 'add_title', column: 'title', effect: 'effect_title' },
  ...{ lists: 'lists_title', options: 'options_edit', places: 'title' },
  ...{ archived: 'archived_columns', name: 'new_name_title', layout: 'layout_title' },
}

/** Of a new column in a group: to what it is added; null: it is of the table itself. */
function groupAbout({ group, design }: DesignSeen, words: Words): string | null {
  if (group === null || design === null) return null
  const { n, names } = headingsAt(group, design.layout, words)
  return sayDesign(words.locale)(n < 2 ? 'group_about_one' : 'group_about', {
    ...{ group: labelText(group.label, words.locale, ''), names, n: String(n) },
  })
}

/** What can be done for everybody with the column whose page they are on; null: it is always in the table. */
function hidingOf({ column, design }: DesignSeen): 'hide' | 'show' | null {
  const of = design?.layout.columns.find(({ path }) => path === column?.of.place)
  if (of === undefined || of.frozen === true || of.needed === true) return null
  return design?.layout.hidden.includes(of.path) === true ? 'show' : 'hide'
}

/** What is to be put right. `option`: the box of one option; null: whichever nobody has written in. */
function boxIn(
  step: HTMLElement,
  at: Wrong['at'] | 'places',
  option: string | null,
  part: string,
): HTMLElement | null {
  if (at === 'places') {
    const rows = [...step.querySelectorAll(`[${ROW}]`)]
    const row = rows.find((one) => one.getAttribute(ROW) === option)
    return (
      row?.querySelector<HTMLElement>(`[data-part="${part}"]`) ??
      step.querySelector<HTMLElement>('.options-wrong')
    )
  }
  if (at === 'label') return step.querySelector('input[type="text"]')
  if (at === 'type') return step.querySelector('input[type="radio"]')
  if (at === 'list') return step.querySelector(`[data-place="${LISTS}"]`)
  const boxes = [...step.querySelectorAll<HTMLInputElement>(`[${ROW}] input`)]
  const own = boxes.find((box) =>
    option === null
      ? box.value.trim() === ''
      : box.closest(`[${ROW}]`)?.getAttribute(ROW) === option,
  )
  return own ?? step.querySelector('.option-add, .options-wrong:last-child')
}

/**
 * Where they want to go, and are asked first; `archived`: to those that were taken away; `options`: from the page of a
 * column, and `column`: back to that.
 */
type Way = 'list' | 'archived' | 'options' | 'column' | 'table'

/**
 * "Tabloyu düzenle": the columns of a table, one that is added, renamed, taken away or brought back, and what that does
 * (decision 0031, section 2). It says on every page that it is for everybody; nothing is saved before they have read what
 * comes of it.
 */
export function DesignPanel(props: DesignPanelProps): ReactElement {
  const { context, timeZone, run, label, columns, hasForm, onClose } = props
  const { t, locale } = context
  const seen = useSyncExternalStore(run.subscribe, run.seen)
  const { stage, turn, design, draft, column, returning, arranging, effect, work, said } = seen
  const isClosed = props.isClosed || seen.isShut
  const say = sayDesign(locale)
  const formId = useId()
  const stepRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const quiet = useQuiet()
  const { begin: hush } = quiet
  useBackClosesIt()

  // Another page has come under the finger. What was pressed twice was pressed on the one before.
  const seenTurn = useRef(turn)
  useLayoutEffect(() => {
    if (seenTurn.current === turn) return
    seenTurn.current = turn
    hush()
  }, [turn, hush])
  // Nor may another change come under a finger that was about to take one back, or to add.
  const change = changeOf(seen)
  const offer = change?.undo ?? null
  const offered = design === null ? undefined : offer && `${offer.patchId} ${change?.remove ?? ''}`
  const seenOffer = useRef(offered)
  useLayoutEffect(() => {
    const before = seenOffer.current
    seenOffer.current = offered
    if (before !== undefined && before !== offered) hush()
  }, [offered, hush])
  useEffect(() => {
    const step = stepRef.current
    const body = step?.closest('.filter-panel-body')
    if (body != null) body.scrollTop = 0
    const { stage: page, column: ofPage, returning: ofReturn, from } = run.seen()
    const opened = ofReturn ?? ofPage
    const box = step?.querySelector<HTMLInputElement>('input[type="text"]')
    // Back in the list they are where they left it.
    const rows = step?.querySelectorAll<HTMLElement>('[data-place]') ?? []
    const row = [...rows].find((one) => one.dataset['place'] === from)
    // Among the ready lists a finger would find the keyboard over them.
    // Nor is the first of many names the one they came to change.
    const first =
      page === 'lists' || page === 'options' || page === 'places'
        ? null
        : from === LISTS
          ? (row ?? box)
          : (box ?? row)
    ;(first ?? titleRef.current)?.focus()
    // Whoever opens a name mostly types another one.
    if (page !== 'options' && page !== 'places' && opened !== null && opened.name === opened.given)
      box?.select()
  }, [turn, isClosed, run])
  // Somebody else has given it another name: who was about to type over the old one types over this one.
  const untouched =
    column === null || column.isTouched || stage === 'options' || stage === 'places'
      ? null
      : column.given
  useEffect(() => {
    const box = stepRef.current?.querySelector<HTMLInputElement>('input[type="text"]')
    if (untouched !== null && box != null && box === document.activeElement) box.select()
  }, [untouched])
  // On a page of its own there is no box beside which it could be said.
  const at = stage === 'lists' ? null : boxOf(said)
  const option =
    said?.is === 'option' || said?.is === 'option_taken'
      ? said.option
      : said?.is === 'wrong' && said.wrong.at === 'options'
        ? said.wrong.option
        : said?.is === 'place'
          ? (said.row ?? null)
          : null
  const part = said?.is === 'place' ? (said.part ?? 'label') : 'label'
  useEffect(() => {
    if (at === null) return
    const step = stepRef.current
    if (step !== null) boxIn(step, at, option, part)?.focus()
  }, [at, option, part, said])

  const { asking, leave, ...answer } = useLeaving<Way>({
    ...{ isKept: isKept(seen), work },
    go: (way) => {
      if (way === 'list') run.drop()
      else if (way === 'archived' || way === 'column') run.back()
      else if (way === 'options') run.showOptions()
      else onClose()
    },
  })
  const pressed = (act: () => void) => (): void => {
    if (!quiet.isNow()) act()
  }

  const title = isClosed ? say('title') : titleOf(seen, { t, locale })
  const isDeep = !isClosed && stage !== 'list'
  const text = said === null ? null : saidText(said, { t, locale })
  const busy = workText(seen, locale)
  // The options are left for the page they were opened from, and their summary for them.
  const isOfOptions = seen.options !== null && column !== null
  const isOfGroup = seen.group !== null
  const isPlacesSummary = seen.places !== null && stage === 'effect'
  const backTo = isOfGroup
    ? stage === 'form'
      ? labelText(seen.group.label, locale, '')
      : say('add_title')
    : !isOfOptions
      ? isPlacesSummary
        ? placesTitle(seen, { t, locale })
        : say('title')
      : stage === 'options'
        ? labelText(column.of.label, locale, column.of.place)
        : say('options_edit')
  const goBack = (): void => {
    if (isOfGroup && stage === 'form') leave('column')
    else if (isOfGroup || isPlacesSummary) pressed(run.back)()
    else if (!isOfOptions) leave('list')
    else if (stage === 'options') leave('column')
    else pressed(run.back)()
  }
  return (
    <>
      <FullPanel
        isAside
        isAskedFirst
        title={title}
        titleRef={titleRef}
        about={isDeep && stage !== 'archived' ? '' : labelText(label, locale, '')}
        closeLabel={say('close_plain')}
        onClose={() => {
          leave('table')
        }}
        above={
          isDeep ? (
            <button
              type="button"
              className="design-back"
              aria-disabled={work !== null}
              onClick={() => {
                if (work === null) goBack()
              }}
            >
              <ChevronLeftIcon />
              {backTo}
            </button>
          ) : null
        }
        bands={
          <>
            {isDeep || isClosed ? null : (
              <ChangeBand
                {...{ locale, timeZone, seen }}
                isQuiet={quiet.isOn}
                onUndo={(patchId) => {
                  if (!quiet.isNow()) run.undo(patchId)
                }}
                onRemove={(place) => {
                  if (!quiet.isNow()) run.takeAway(place)
                }}
              />
            )}
            <div className="columns-all design-band">
              <PeopleIcon />
              <p>
                <b>{say('for_all')}</b>
                {say('for_all_text')}
              </p>
            </div>
          </>
        }
        foot={
          <>
            {isClosed ? null : <AlertBox lines={text === null || at !== null ? [] : [text]} />}
            <p role="status" className={busy === null ? 'visually-hidden' : 'design-busy'}>
              {busy}
              {busy === null && change !== null && change.is !== 'last'
                ? changeText(change, locale)
                : null}
            </p>
            <Buttons
              {...{ seen, say, formId, isClosed }}
              isQuiet={quiet.isOn}
              onBack={pressed(run.back)}
              onAgree={pressed(run.agree)}
              onDrop={pressed(() => {
                leave('list')
              })}
              onUnoption={pressed(() => {
                leave('column')
              })}
              onUnname={pressed(() => {
                leave('archived')
              })}
              onLeave={pressed(() => {
                leave('table')
              })}
              onNext={(event) => {
                if (quiet.isNow()) event.preventDefault()
              }}
              onArranged={pressed(run.next)}
            />
          </>
        }
      >
        <div ref={stepRef} className="design-step">
          {isClosed ? (
            <Locked {...{ seen, say }} />
          ) : stage === 'form' && design !== null ? (
            <ColumnForm
              {...{ t, locale, draft, id: formId }}
              places={seen.group === null ? design.places : null}
              about={groupAbout(seen, { t, locale })}
              lists={design.lists ?? []}
              wrong={at === null || at === 'places' || text === null ? null : { at, option, text }}
              isBusy={work !== null}
              onWrite={run.write}
              isQuiet={quiet.isOn}
              onLists={pressed(run.showLists)}
              onNext={pressed(run.next)}
            />
          ) : stage === 'lists' && design !== null ? (
            <ListsPage
              {...{ t, locale, lists: design.lists ?? [], picked: seen.picking }}
              isQuiet={quiet.isOn}
              onPick={(list) => {
                if (!quiet.isNow()) run.pickList(list)
              }}
            />
          ) : stage === 'column' && column !== null ? (
            <ColumnPage
              {...{ t, locale, column, columns, id: formId }}
              wrong={at === null ? null : text}
              isBusy={work !== null}
              isQuiet={quiet.isOn}
              onName={run.name}
              onNext={pressed(run.next)}
              onRead={run.readColumn}
              hiding={hidingOf(seen)}
              onHide={pressed(run.turnForAll)}
              onOptions={pressed(() => {
                leave('options')
              })}
              onRemove={pressed(run.remove)}
              group={
                column.of.group === undefined || design === null
                  ? null
                  : {
                      isOpen: column.of.group.isOpen,
                      names: headingsAt(column.of, design.layout, { t, locale }).names,
                    }
              }
              onGroup={pressed(run.beginInGroup)}
            />
          ) : stage === 'places' && seen.places !== null && column !== null ? (
            <PlacesPage
              {...{ t, locale, id: formId, column, now: placesNow(seen) }}
              draft={seen.places.draft}
              wrong={at === null || text === null ? null : { row: option, part, text }}
              isBusy={work !== null}
              isQuiet={quiet.isOn}
              onWrite={run.writePlaces}
              onNext={pressed(run.next)}
              onRead={run.readColumn}
            />
          ) : stage === 'options' &&
            seen.options !== null &&
            column?.page?.options !== undefined ? (
            <OptionsPage
              {...{ t, locale, id: formId, options: column.page.options }}
              draft={seen.options.draft}
              wrong={at === null || text === null ? null : { option, text }}
              isBusy={work !== null}
              isQuiet={quiet.isOn}
              onWrite={run.writeOptions}
              onNext={pressed(run.next)}
            />
          ) : stage === 'layout' && arranging !== null ? (
            <LayoutPage
              {...{ context, arranging }}
              isBusy={work !== null}
              onAct={(act) => {
                if (quiet.isNow()) return false
                run.arrange(act)
                return true
              }}
            />
          ) : stage === 'archived' ? (
            <ArchivedList
              {...{ t, locale, timeZone, seen }}
              isQuiet={quiet.isOn}
              onRead={run.readArchived}
              onBringBack={(field) => {
                if (!quiet.isNow()) run.bringBack(field)
              }}
            />
          ) : stage === 'name' && returning !== null ? (
            <NewNamePage
              {...{ locale, returning, id: formId }}
              wrong={at === null ? null : text}
              isBusy={work !== null}
              onName={run.name}
              onNext={pressed(run.next)}
            />
          ) : stage === 'effect' && effect !== null ? (
            isOfNew(effect) ? (
              <EffectPage {...{ t, locale, seen, effect, hasForm }} onOpen={run.openTo} />
            ) : effect.kind === 'arrange' ? (
              <LayoutEffectPage {...{ t, locale, effect, arranging }} />
            ) : effect.kind === 'places' ? (
              <PlacesEffectPage
                {...{ t, locale, effect }}
                items={column?.page?.places?.items ?? []}
                draft={seen.places?.draft ?? NO_PLACES}
              />
            ) : effect.kind === 'options' ? (
              <OptionsEffectPage {...{ t, locale, effect }} />
            ) : isOfName(effect) ? (
              <NameEffectPage {...{ t, locale, effect }} />
            ) : (
              <StandingEffectPage {...{ t, locale, seen, effect }} onRead={run.readColumn} />
            )
          ) : (
            <ColumnList
              {...{ seen, columns, context }}
              isQuiet={quiet.isOn}
              onAdd={pressed(run.begin)}
              onRead={run.open}
              onArchived={pressed(run.showArchived)}
              onLayout={pressed(run.showLayout)}
              onShow={(place) => {
                if (!quiet.isNow()) run.show(place)
              }}
            />
          )}
        </div>
      </FullPanel>
      {asking === null ? null : (
        <Question key={asking.at} {...{ seen, say }} onLeave={answer.go} onStay={answer.stay} />
      )}
    </>
  )
}
