import { compileSentence, type JsonObject } from '@qualitek/engine/records'
import type { FormDefinition, FormField, FormOption, Label } from '../form/types.ts'

// A made-up kind of record for the window it is added in: what a parcel costs. No kind of a ready
// package is like it, so what the window does for it follows from the definition alone.

const both = (tr: string, en: string): Label => ({ tr, en })

const option = (id: string, name: Label, short?: Label): FormOption => ({
  ...{ id, label: name, active: true },
  ...(short === undefined ? {} : { short }),
})

const SHAPES: readonly FormOption[] = [
  option('box', both('Kutu (KT)', 'Box (BX)'), both('KT', 'BX')),
  option('tube', both('Rulo (RL)', 'Tube (TB)'), both('RL', 'TB')),
  option('bag', both('Torba (TR)', 'Bag (BG)'), both('TR', 'BG')),
  { ...option('crate', both('Sandık', 'Crate')), active: false },
]
const REGIONS: readonly FormOption[] = [
  option('north', both('Kuzey', 'North')),
  option('south', both('Güney', 'South')),
]
const WAYS: readonly FormOption[] = [
  option('road', both('Kara yolu', 'By road'), both('KR', 'RD')),
  option('air', both('Hava yolu', 'By air'), both('HV', 'AR')),
  option('sea', both('Deniz yolu', 'By sea'), both('DZ', 'SE')),
]

const ALL = both('Hepsi', 'All')
const RATE_HELP = both('Boş: bir şey söylemez. 0: ücretsiz.', 'Empty: says nothing. 0: free.')

const number = (
  path: string,
  name: Label,
  unit: string,
  more: Partial<FormField> = {},
): FormField => ({
  ...{ path, label: name },
  rule: { type: 'number', required: false, unit },
  ...more,
})
const rate = ({ id, short, label }: FormOption): FormField => ({
  ...{ path: 'rates.percent', item: id, label: short ?? label, help: RATE_HELP },
  rule: { type: 'number', required: false, unit: '%', min: 0, max: 100, decimals: 1 },
})
const choice = (path: string, name: Label, options: readonly FormOption[]): FormField => ({
  ...{ path, label: name, emptyLabel: ALL },
  rule: { type: 'choice', required: false, many: true, options },
})
const [road, air, sea] = WAYS.map(rate) as [FormField, FormField, FormField]

const SAID = {
  project: { languages: ['tr', 'en'] },
  option_lists: { shapes: { items: SHAPES }, regions: { items: REGIONS }, ways: { items: WAYS } },
  record_types: {
    tariff: {
      fields: {
        shapes: { type: 'choice', many: true, options: 'shapes' },
        regions: { type: 'choice', many: true, options: 'regions' },
        width_min: { type: 'number', unit: 'in' },
        width_max: { type: 'number', unit: 'in' },
      },
      field_groups: {
        rates: { repeat_over: 'ways', fields: { percent: { type: 'number', unit: '%' } } },
      },
    },
  },
  views: {
    tariff_form: {
      record_type: 'tariff',
      reads_as: {
        parts: [
          {
            texts: [both('{shapes} paketlerinde', '{shapes} parcels')],
            empty: both('Bütün paketlerde', 'All parcels'),
          },
          { texts: [both('{regions} bölgesinde', 'in the {regions}')] },
          {
            texts: [
              both('{width_min} ile {width_max} inç arasında', '{width_min} to {width_max} inch'),
              both('{width_min} inç ve üstünde', '{width_min} inch and over'),
              both('{width_max} inç ve altında', '{width_max} inch and under'),
            ],
          },
        ],
        values: [{ group: 'rates', texts: [both('{item} %{percent}', '{item} {percent}%')] }],
      },
    },
  },
}

export const TARIFF: FormDefinition = {
  recordType: 'tariff',
  recordLabel: both('Tarife', 'Tariff'),
  label: both('Tarife ekle', 'Add tariff'),
  description: both('Boş bıraktığınız ölçüt "hepsi" sayılır.', 'What you leave empty means "all".'),
  sections: [
    {
      label: both('Hangi paketler', 'Which parcels'),
      fields: [
        choice('shapes', both('Shape', 'Shape'), SHAPES),
        number('width_min', both('Width, min', 'Width, min'), 'in'),
        number('width_max', both('Width, max', 'Width, max'), 'in'),
        choice('regions', both('Region', 'Region'), REGIONS),
      ],
    },
    { label: both('Tarife oranı', 'Tariff rate'), fields: [road, air] },
    { label: both('Öteki yollar', 'Other ways'), folded: true, fields: [sea] },
    {
      ...{ label: both('Not ekle', 'Add a note'), folded: true },
      fields: [
        { path: 'note', label: both('Not', 'Note'), rule: { type: 'long_text', required: false } },
      ],
    },
  ],
  ranges: [{ label: both('Width', 'Width'), from: 'width_min', to: 'width_max' }],
  oneOf: ['rates.percent'],
  sentence: compileSentence(SAID as unknown as JsonObject, 'tariff_form'),
  lookups: [
    {
      match: [{ in: 'shapes' }, { from: 'width_min', to: 'width_max' }, { in: 'regions' }],
      highest: true,
    },
  ],
}

/** The same as one who does not see a field is given it. */
export const withoutField = (form: FormDefinition, path: string): FormDefinition => ({
  ...form,
  sections: form.sections.map((section) => ({
    ...section,
    fields: section.fields.filter((field) => field.path !== path),
  })),
})

export const withField = (form: FormDefinition, field: FormField): FormDefinition => ({
  ...form,
  sections: [...form.sections, { fields: [field] }],
})
