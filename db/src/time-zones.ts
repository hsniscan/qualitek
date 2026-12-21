// Legacy IANA time zone names (decision 0011 §2). Browsers take their time zone list from ICU,
// which still reports names the IANA database moved to its `backward` file (Asia/Calcutta,
// Europe/Kiev, ...). app_project_create accepts only names listed in pg_timezone_names, and the
// PostgreSQL server here lists these only in their current form, so a browser's own zone would be
// refused. The API maps a name through canonicalTimeZone before calling the database, and the
// canonical name is what is stored and returned. Pure: no imports.
// db/tests/time-zones.test.ts maps every name Node reports and asks the database about each.

/** Legacy name → the name the IANA `backward` file links it to, only where the server lacks it. */
export const TIME_ZONE_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  'Africa/Asmera': 'Africa/Asmara',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Catamarca': 'America/Argentina/Catamarca',
  'America/Cordoba': 'America/Argentina/Cordoba',
  'America/Godthab': 'America/Nuuk',
  'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Jujuy': 'America/Argentina/Jujuy',
  'America/Louisville': 'America/Kentucky/Louisville',
  'America/Mendoza': 'America/Argentina/Mendoza',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Europe/Kiev': 'Europe/Kyiv',
  'Europe/Uzhgorod': 'Europe/Kyiv',
  'Europe/Zaporozhye': 'Europe/Kyiv',
  'Asia/Choibalsan': 'Asia/Ulaanbaatar',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk',
})

/** The canonical name of a legacy time zone name; any other name as it is. */
export const canonicalTimeZone = (name: string): string =>
  Object.hasOwn(TIME_ZONE_ALIASES, name) ? (TIME_ZONE_ALIASES[name] ?? name) : name
