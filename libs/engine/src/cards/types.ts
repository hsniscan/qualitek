/**
 * The card of a record (decision 0032): everything the definition holds of one record, in tabs and boxes. `CardDefinition`
 * is what one person is given of it; the compiled card is what of it depends on nobody.
 */
import type { AccessStep } from '@qualitek/definition'
import type { CellWrite } from '../access/cell-write.ts'
import type { Label, TopName } from '../access/column-names.ts'
import type { Marks } from '../access/marks.ts'
import type { Needs } from '../access/readiness.ts'
import type { TableColumn } from '../access/view-compile.ts'
import type { ListOption } from '../access/view-columns.ts'
import type { Condition } from '../records/model/condition.ts'

/** A field as the card draws it: named and read as the column of a table is. */
export interface CardField {
  /** As a view writes it: 'note', 'crew[0]', 'iso.revision'. */
  readonly path: string
  readonly label: Label
  readonly type: string
  /** The heading over this place of a link and its neighbours of the same id. */
  readonly top?: TopName
  readonly unit?: string
  /** One of `lists`. */
  readonly list?: string
  /** What an empty one says ('All'). */
  readonly emptyLabel?: Label
  /** Of a link: the type of the card a linked record opens; left out when this person cannot open one. */
  readonly opens?: string
  /** What each link carries; 'crew.hours'. */
  readonly through?: readonly CardField[]
  /**
   * What is taken here, as the column of a table says it, of a record that is there; left out when this person writes
   * nothing. Only where the value stands in a box of its own field ('facts', 'places', 'links', 'group'), so that a
   * place is written at one spot of the card: never in the header, in 'own_links', in a table or beside a link.
   */
  readonly write?: CellWrite
}

/** A field of a group: the cell of a row is `<item>.<path>`; its `write` leaves the item to the row. */
export interface GroupColumn extends CardField {
  /** The program writes it beside another value: by itself it does not say that there is something in the row. */
  readonly aside?: true
}
export interface GroupRow {
  readonly item: string
  readonly label: Label
  readonly short?: Label
  /** The columns that are not there for this item: not even an empty cell. */
  readonly without?: readonly string[]
}

interface Box {
  /** Of its own on the card. */
  readonly id: string
  /** Null: one of the card itself, which the page has the words for: 'parents', 'rest', 'custom', 'own_links'. */
  readonly label: Label | null
}
export interface FactsBox extends Box {
  readonly kind: 'facts'
  readonly fields: readonly CardField[]
}
/** The numbered places of a link, the empty ones too. */
export interface PlacesBox extends Box {
  readonly kind: 'places'
  readonly field: string
  readonly fields: readonly CardField[]
  readonly through?: readonly CardField[]
}
export interface GroupBox extends Box {
  readonly kind: 'group'
  readonly group: string
  readonly columns: readonly GroupColumn[]
  readonly rows: readonly GroupRow[]
  /** Only the rows with something in them are drawn (filled.ts). */
  readonly onlyFilled?: true
}
/** A table inside the record. */
export interface RowsBox extends Box {
  readonly kind: 'rows'
  readonly field: string
  readonly columns: readonly CardField[]
  /** The list each row is an option of; left out when rows are added freely. */
  readonly list?: string
}
/** The links of these fields, record by record. */
export interface LinksBox extends Box {
  readonly kind: 'links'
  readonly fields: readonly CardField[]
}
/** The records of `type` whose `field` points to this one: a group of `/linked`. */
export interface LinkedBox extends Box {
  readonly kind: 'linked'
  readonly type: string
  readonly field: string
}
export interface HistoryBox extends Box {
  readonly kind: 'history'
}
export type CardBox = FactsBox | PlacesBox | GroupBox | RowsBox | LinksBox | LinkedBox | HistoryBox

export interface CardTab {
  readonly id: string
  /** Null: one of the card itself: 'general', 'links', 'history'. */
  readonly label: Label | null
  readonly boxes: readonly CardBox[]
}

export interface CardHeader {
  readonly fields: readonly CardField[]
  /**
   * Only of a type without a number: its links, the first of which that is there names the record beside the name of
   * the type.
   */
  readonly namedBy?: readonly string[]
}

export interface CardDefinition extends Marks {
  readonly type: string
  readonly label: Label
  readonly header: CardHeader
  readonly tabs: readonly CardTab[]
  readonly lists: Readonly<Record<string, readonly ListOption[]>>
}

// ----------------------------------------------------------------------------- the same for everybody
/** A field or a group of the record type. */
export interface CardPart {
  readonly name: string
  readonly kind: 'fact' | 'places' | 'links' | 'rows' | 'group'
  readonly label: Label
  /** What stands of it on the card: one, those of its places, the cells of a group item after item. */
  readonly columns: readonly TableColumn[]
  /** The extra fields of a link, the columns of a table. */
  readonly inner: readonly TableColumn[]
  /** Of a group, in the order of the list. */
  readonly items: readonly ListOption[]
  /** Of a group: its fields in the order of the table. */
  readonly order: readonly string[]
  /** Fields of a group nobody writes but the program. */
  readonly aside: ReadonlySet<string>
  /** Of a table: the list each row is an option of. */
  readonly list: string | undefined
  readonly isCustom: boolean
  /** What the record belongs to: a single link, or the company it is of. */
  readonly isParent: boolean
}

/** What one entry of a section names. */
export type CardEntry =
  /** `only`: those of its columns; null: all of them. */
  | { readonly is: 'part'; readonly name: string; readonly only: readonly string[] | null }
  /** One value by itself: a cell of a group, a field past a link. */
  | { readonly is: 'value'; readonly column: TableColumn }
  | { readonly is: 'linked'; readonly type: string; readonly field: string }

export interface CardSection {
  readonly label: Label | null
  readonly entries: readonly CardEntry[]
}

/** A box as the project has arranged it; `label` null: that of what is in it, or none. */
export interface ArrangedBox {
  readonly id: string
  readonly label: Label | null
  /** Neither it nor what is in it is on any card. */
  readonly isOff: boolean
  readonly entries: readonly CardEntry[]
}
/** `card_layout` of the type. A name that is not there today is left out. */
export interface ArrangedCard {
  readonly tabs: readonly {
    readonly id: string
    readonly label: Label | null
    readonly boxes: readonly ArrangedBox[]
  }[]
  readonly hidden: readonly CardEntry[]
}

/** A link of another type that points to this one. */
export interface LinkedField {
  readonly type: string
  readonly field: string
  readonly typeLabel: Label
  readonly fieldLabel: Label
  /** The link is a part of the number of the other record. */
  readonly isKeyPart: boolean
}

/** When a field says something at all (visible_when). */
export interface CardCondition {
  /** 'note', 'crew.hours'; of a group with its item: 'k1.reason'. */
  readonly path: string
  readonly steps: readonly AccessStep[]
  readonly item: string | null
  readonly when: Condition
  /** By the paths the condition reads: the part of the program their value waits for. */
  readonly needs: ReadonlyMap<string, Needs>
}

export interface CompiledCard {
  /** By id; a person has them in the order of the first table, as far as they see it (inTableOrder). */
  readonly parts: readonly CardPart[]
  /** Null: no `detail` view is written for the type. */
  readonly sections: readonly CardSection[] | null
  /** Null: the project has not arranged the card, and it is made of the sections and the fields (ready.ts). */
  readonly layout: ArrangedCard | null
  /** Null: none is written. */
  readonly header: readonly TableColumn[] | null
  /** The columns of the first table of the type; of a type without one its fields, by id. */
  readonly table: readonly TableColumn[]
  readonly linkedBy: readonly LinkedField[]
  readonly conditions: readonly CardCondition[]
  readonly lists: ReadonlyMap<string, readonly ListOption[]>
}
