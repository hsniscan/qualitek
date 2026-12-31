import { SAXParser } from 'sax'
import { ReadRefusal } from './contract.ts'

export type Attributes = Readonly<Partial<Record<string, string>>>
export interface XmlHandlers {
  /** Names come without the namespace prefix, which every program chooses for itself. */
  readonly open?: (name: string, attributes: Attributes) => void
  readonly close?: (name: string) => void
  /** Long text comes in parts. */
  readonly text?: (text: string) => void
  /** Between two pieces of the part; the reading waits for it. */
  readonly afterPiece?: () => Promise<void> | undefined
}

/** One tag may not be longer: the parser would keep it in memory. */
const MAX_TAG_CHARS = 1024 * 1024

const localName = (name: string): string => {
  const colon = name.indexOf(':')
  return colon < 0 ? name : name.slice(colon + 1)
}

/** The only place that knows the XML parser (decision 0034, section 8). */
export async function parseXml(
  pieces: AsyncIterable<Uint8Array>,
  handlers: XmlHandlers,
): Promise<void> {
  const { open, close, text, afterPiece } = handlers
  const parser = new SAXParser(true, {
    position: false,
    strictEntities: true,
    maxBufferLength: MAX_TAG_CHARS,
  })
  // Without this the parser would go on to the end of the piece after an error.
  parser.onerror = () => {
    throw new ReadRefusal('damaged')
  }
  const refuse = (): never => {
    throw new ReadRefusal('unsafe_xml')
  }
  parser.ondoctype = refuse
  parser.onsgmldeclaration = refuse
  if (open) {
    parser.onopentag = (tag) => {
      open(localName(tag.name), tag.attributes)
    }
  }
  if (close) {
    parser.onclosetag = (name) => {
      close(localName(name))
    }
  }
  if (text) {
    parser.ontext = text
    parser.oncdata = text
  }

  const decoder = new TextDecoder('utf-8', { fatal: true })
  const decode = (piece?: Uint8Array): string => {
    try {
      return decoder.decode(piece, { stream: piece !== undefined })
    } catch {
      throw new ReadRefusal('damaged')
    }
  }
  let first = true
  for await (const piece of pieces) {
    if (first) checkEncoding(piece)
    first = false
    parser.write(decode(piece))
    const wait = afterPiece?.()
    if (wait) await wait
  }
  parser.write(decode())
  parser.close()
}

function checkEncoding(start: Uint8Array): void {
  // UTF-16, with its mark or without it.
  if (start[0] === 0 || start[1] === 0 || (start[0] ?? 0) >= 0xfe) {
    throw new ReadRefusal('unsupported_encoding')
  }
  const declaration = new TextDecoder('latin1').decode(start.subarray(0, 200))
  const encoding = /<\?xml\s[^>]*?encoding\s*=\s*["']([^"']*)/.exec(declaration)?.[1]
  if (encoding !== undefined && !/^(?:utf-?8|us-ascii)$/i.test(encoding)) {
    throw new ReadRefusal('unsupported_encoding')
  }
}
