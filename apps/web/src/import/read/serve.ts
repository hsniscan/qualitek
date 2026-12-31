import { ReadRefusal } from './contract.ts'
import { OPEN_ID, type ReaderReply, type ReaderRequest } from './protocol.ts'
import { Workbook } from './workbook.ts'

/** What the Worker uses of its own scope. */
export interface ReaderPort {
  onmessage: ((event: { readonly data: ReaderRequest }) => void) | null
  postMessage: (reply: ReaderReply) => void
}

interface Reading {
  readonly stop: AbortController
  more: () => void
}

/** Answers the window: one file for the life of the Worker. */
export function serveReader(port: ReaderPort): void {
  let workbook: Workbook | undefined
  const readings = new Map<number, Reading>()

  const answer = async (id: number, act: () => Promise<ReaderReply>): Promise<void> => {
    let reply: ReaderReply
    try {
      reply = await act()
    } catch (error) {
      const code = error instanceof ReadRefusal ? error.code : 'reader_failed'
      reply = { type: 'refused', id, code }
    }
    port.postMessage(reply)
  }

  const read = async (id: number, sheet: number): Promise<ReaderReply> => {
    if (!workbook) throw new Error('no file is open')
    const reading: Reading = { stop: new AbortController(), more: () => undefined }
    readings.set(id, reading)
    try {
      const end = await workbook.read(
        sheet,
        (rows) =>
          new Promise<void>((resolve) => {
            reading.more = resolve
            port.postMessage({ type: 'rows', id, rows })
          }),
        {
          signal: reading.stop.signal,
          onProgress: (progress) => {
            port.postMessage({ type: 'progress', id, progress })
          },
        },
      )
      return { type: 'end', id, end }
    } finally {
      readings.delete(id)
    }
  }

  port.onmessage = ({ data }) => {
    switch (data.type) {
      case 'open':
        void answer(OPEN_ID, async () => {
          workbook = await Workbook.open(data.file, { limits: data.limits })
          return { type: 'opened', sheets: workbook.sheets }
        })
        break
      case 'read':
        void answer(data.id, () => read(data.id, data.sheet))
        break
      case 'more':
        readings.get(data.id)?.more()
        break
      case 'cancel': {
        const reading = readings.get(data.id)
        reading?.stop.abort()
        reading?.more()
      }
    }
  }
}
