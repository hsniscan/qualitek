/** What a field can be set to: by a filter, or by whoever writes it (decision 0019 §1, "Seçenek kutusu"). */
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { filterOptions } from './field-options.ts'
import type { FieldOptions, OptionsRefused, OptionsRequest } from './field-options.ts'
import type { RecordReader } from './load.ts'
import { writeOptions } from './write-options.ts'

export const fieldOptions = (
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  request: OptionsRequest,
): Promise<FieldOptions | OptionsRefused> =>
  (request.for === 'write' ? writeOptions : filterOptions)(tx, reader, grant, request)
