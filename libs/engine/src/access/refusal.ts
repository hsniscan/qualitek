/** How a write is refused (decision 0014 §3). */
export type FieldRefusalCode = 'unknown_field' | 'field_read_only' | 'party_not_allowed'
export interface FieldRefusal {
  readonly path: string
  readonly code: FieldRefusalCode
}

export interface Refusal {
  readonly ok: false
  /** Of several fields: unknown_field before party_not_allowed before field_read_only. */
  readonly code: 'not_found' | 'forbidden' | FieldRefusalCode
  readonly fields: readonly FieldRefusal[]
}

const SEVERITY: readonly FieldRefusalCode[] = [
  'unknown_field',
  'party_not_allowed',
  'field_read_only',
]

export const refuse = (code: Refusal['code'], fields: readonly FieldRefusal[] = []): Refusal => ({
  ok: false,
  code,
  fields,
})

export function refuseFields(fields: readonly FieldRefusal[]): Refusal | null {
  const code = SEVERITY.find((c) => fields.some((f) => f.code === c))
  return code === undefined ? null : refuse(code, fields)
}
