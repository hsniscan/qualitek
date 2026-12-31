/** How much one request may carry (decision 0019 §1, §2, §4). What is over is refused before it is read. */
export const LIMITS = {
  /** Characters of a short and of a long text, of a key, and of a path. */
  text: 500,
  longText: 10_000,
  /** Of a text that does not fit its field (texts.ts). */
  unfit: 200,
  key: 500,
  path: 200,
  /** Links a path goes through or ends at. The longest in the ready packages has two. */
  pathLinks: 4,
  /** A text may come with this many times its length in white space around it; more is not even cleaned. */
  untrimmed: 4,
  /** A number stays below this, on both sides of zero: JSON and the language keep every whole number up to there. */
  number: 1e15,
  years: { first: 1900, last: 2200 },
  /** Changes of the links of one field, rows of a table, places of a link. */
  links: 500,
  rows: 200,
  position: 100_000,
  /** Errors told of one record. */
  errors: 50,
  filter: { depth: 5, conditions: 50, linked: 10, list: 500 },
  /** Of one record: single values, and the characters of all texts and names. */
  record: { values: 20_000, characters: 1_000_000 },
  /** Of a request that writes many records; added up by the caller (`count`). */
  batch: { records: 1000, values: 20_000 },
  /** Records whose key is worked out again because one it goes through has a new one (§3). */
  dependents: 10_000,
  /** Records named of those that keep another one from being deleted (§1). */
  linkedBy: 20,
} as const
