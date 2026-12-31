import { Inflate } from 'fflate'
import { ReadRefusal } from './contract.ts'
import { crc32 } from './crc32.ts'
import type { ImportLimits } from './limits.ts'

interface Entry {
  readonly method: number
  readonly encrypted: boolean
  readonly crc: number
  readonly size: number
  readonly inflatedSize: number
  readonly offset: number
}

const READ_BYTES = 64 * 1024
/** A small piece of a zip can unpack to a thousand times its size; it is handed on in parts. */
const GIVE_BYTES = 256 * 1024
const SCAN_BYTES = 1024 * 1024
const STORED = 0
const DEFLATED = 8
/** The end record with the longest comment it can have. */
const END_BYTES = 22 + 0xffff
const ZIP64_COUNT = 0xffff
const ZIP64_SIZE = 0xffffffff

/** The parts of a zip, read from the file piece by piece. */
export class ZipFile {
  private readonly file: Blob
  private readonly limits: ImportLimits
  private readonly entries = new Map<string, Entry>()

  private constructor(file: Blob, limits: ImportLimits) {
    this.file = file
    this.limits = limits
  }

  static async open(file: Blob, limits: ImportLimits): Promise<ZipFile> {
    if (file.size > limits.fileBytes) throw new ReadRefusal('file_too_large')
    const zip = new ZipFile(file, limits)
    await zip.checkKind()
    await zip.readDirectory()
    return zip
  }

  has(path: string): boolean {
    return this.entries.has(path)
  }

  /** The bytes the part takes in the file, which is what the progress counts. */
  packedSize(path: string): number {
    return this.entries.get(path)?.size ?? 0
  }

  /**
   * Unpacks one part. The checksum can only be compared at the end: what was given before is certain
   * once the last piece has come.
   */
  async *read(
    path: string,
    budget: { inflated: number },
    onBytes?: (count: number) => void,
  ): AsyncGenerator<Uint8Array, void, undefined> {
    const entry = this.entries.get(path)
    if (!entry) throw new ReadRefusal('damaged')
    if (entry.encrypted) throw new ReadRefusal('encrypted')
    if (entry.method !== STORED && entry.method !== DEFLATED) {
      throw new ReadRefusal('unsupported_zip')
    }
    const start = await this.startOf(entry)
    let unpacked: Uint8Array[] = []
    const inflate = new Inflate((data) => unpacked.push(data))
    let crc = 0
    let size = 0
    for (let at = 0; at < entry.size; at += READ_BYTES) {
      const end = Math.min(at + READ_BYTES, entry.size)
      const packed = await this.bytes(start + at, start + end)
      if (entry.method === STORED) unpacked.push(packed)
      else {
        try {
          inflate.push(packed, end === entry.size)
        } catch {
          throw new ReadRefusal('damaged')
        }
      }
      onBytes?.(packed.length)
      const pieces = unpacked
      unpacked = []
      for (const piece of pieces) {
        size += piece.length
        budget.inflated += piece.length
        if (budget.inflated > this.limits.inflatedBytes) throw new ReadRefusal('too_large_inside')
        if (size > entry.inflatedSize) throw new ReadRefusal('damaged')
        crc = crc32(piece, crc)
        for (let from = 0; from < piece.length; from += GIVE_BYTES) {
          yield piece.subarray(from, from + GIVE_BYTES)
        }
      }
    }
    if (size !== entry.inflatedSize || crc !== entry.crc) throw new ReadRefusal('damaged')
  }

  private async bytes(from: number, to: number): Promise<Uint8Array> {
    let data: Uint8Array
    try {
      data = new Uint8Array(await this.file.slice(from, to).arrayBuffer())
    } catch {
      throw new ReadRefusal('file_unavailable')
    }
    if (data.length !== to - from) throw new ReadRefusal('damaged')
    return data
  }

  private async checkKind(): Promise<void> {
    const head = await this.bytes(0, Math.min(4, this.file.size))
    const magic = head.length === 4 ? viewOf(head).getUint32(0) : 0
    if (magic === 0xd0cf11e0) {
      throw new ReadRefusal((await this.hasEncryptedPackage()) ? 'encrypted' : 'legacy_xls')
    }
    if (magic !== 0x504b0304) throw new ReadRefusal('not_xlsx')
  }

  /**
   * An old .xls and an .xlsx with a password have the same container; the name of a stream tells them
   * apart. Names start at a multiple of 128 bytes, so none is cut by the edge of a piece.
   */
  private async hasEncryptedPackage(): Promise<boolean> {
    const decoder = new TextDecoder('utf-16le')
    for (let at = 0; at < this.file.size; at += SCAN_BYTES) {
      const piece = await this.bytes(at, Math.min(at + SCAN_BYTES, this.file.size))
      if (decoder.decode(piece).includes('EncryptedPackage')) return true
    }
    return false
  }

  private async readDirectory(): Promise<void> {
    const { file } = this
    const tail = await this.bytes(Math.max(0, file.size - END_BYTES), file.size)
    const view = viewOf(tail)
    let end = tail.length - 22
    while (
      end >= 0 &&
      (view.getUint32(end, true) !== 0x06054b50 ||
        end + 22 + view.getUint16(end + 20, true) > tail.length)
    ) {
      end--
    }
    if (end < 0) throw new ReadRefusal('damaged')
    const count = view.getUint16(end + 10, true)
    const size = view.getUint32(end + 12, true)
    const start = view.getUint32(end + 16, true)
    if (count === ZIP64_COUNT || size === ZIP64_SIZE || start === ZIP64_SIZE) {
      throw new ReadRefusal('unsupported_zip')
    }
    if (start + size > file.size) throw new ReadRefusal('damaged')
    this.readEntries(await this.bytes(start, start + size), count)
  }

  private readEntries(directory: Uint8Array, count: number): void {
    const view = viewOf(directory)
    const decoder = new TextDecoder()
    for (let i = 0, at = 0; i < count; i++) {
      if (at + 46 > directory.length || view.getUint32(at, true) !== 0x02014b50) {
        throw new ReadRefusal('damaged')
      }
      const nameEnd = at + 46 + view.getUint16(at + 28, true)
      const entry: Entry = {
        encrypted: (view.getUint16(at + 8, true) & 1) === 1,
        method: view.getUint16(at + 10, true),
        crc: view.getUint32(at + 16, true),
        size: view.getUint32(at + 20, true),
        inflatedSize: view.getUint32(at + 24, true),
        offset: view.getUint32(at + 42, true),
      }
      if ([entry.size, entry.inflatedSize, entry.offset].includes(ZIP64_SIZE)) {
        throw new ReadRefusal('unsupported_zip')
      }
      const name = decoder.decode(directory.subarray(at + 46, nameEnd))
      this.entries.set(name.replaceAll('\\', '/').toLowerCase(), entry)
      at = nameEnd + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
    }
  }

  private async startOf(entry: Entry): Promise<number> {
    if (entry.offset + 30 > this.file.size) throw new ReadRefusal('damaged')
    const view = viewOf(await this.bytes(entry.offset, entry.offset + 30))
    if (view.getUint32(0, true) !== 0x04034b50) throw new ReadRefusal('damaged')
    const start = entry.offset + 30 + view.getUint16(26, true) + view.getUint16(28, true)
    if (start + entry.size > this.file.size) throw new ReadRefusal('damaged')
    return start
  }
}

const viewOf = (data: Uint8Array): DataView =>
  new DataView(data.buffer, data.byteOffset, data.byteLength)
