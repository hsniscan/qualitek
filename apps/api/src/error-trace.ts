// What may be logged about an unexpected error of our own code: enough to find the place, not the
// value it was about. A message can quote a definition's text or a request, so only its leading
// plain words are kept; the stack gives functions, file names and line numbers, without the message
// it starts with and without the folders of the machine it runs on. A value that is itself a plain
// word cannot be told from the message's own words, so this is for our own code's errors only.

export interface ErrorTrace {
  readonly message: string
  /** The innermost places first: `function file.ts:line:column`. */
  readonly at: readonly string[]
}

const MAX_MESSAGE = 200
const MAX_PLACES = 5
/** No line of a real stack is this long; keeps the patterns below from running on huge text. */
const MAX_LINE = 500

/** Quotes, colons, digits, addresses, paths and brackets all end the words. */
const PLAIN_WORD = /^[A-Za-z]+[,.;]?$/

function words(message: string): string {
  const tokens = message.slice(0, MAX_MESSAGE).split(' ')
  const end = tokens.findIndex((token) => !PLAIN_WORD.test(token))
  const kept = (end === -1 ? tokens : tokens.slice(0, end)).join(' ')
  return kept === message ? message : `${kept.slice(0, MAX_MESSAGE - 2)} …`.trimStart()
}

const FRAME = /^\s+at (?:(.+?) \()?.*?([^\\/()]+:\d+:\d+)\)?$/
/** `run`, `Object.run`, `async run`, `new Thing`, `Thing.run [as go]`; anything else is left out. */
const FUNCTION_NAME = /^(?:async |new )?[\w$.<>]+(?: \[as [\w$]+\])?$/

function place(line: string): string[] {
  if (line.length > MAX_LINE) return []
  const frame = FRAME.exec(line)
  if (frame === null) return []
  const [, name, where = ''] = frame
  return [name !== undefined && FUNCTION_NAME.test(name) ? `${name} ${where}` : where]
}

/** The stack after the message; nothing when the message is not in it, for it may hide in there. */
function frames(error: Error): readonly string[] {
  const stack = error.stack ?? ''
  const start = stack.indexOf(error.message)
  return start === -1 ? [] : stack.slice(start + error.message.length).split('\n')
}

export function traceOf(error: unknown): ErrorTrace {
  if (!(error instanceof Error)) return { message: '', at: [] }
  return { message: words(error.message), at: frames(error).flatMap(place).slice(0, MAX_PLACES) }
}
