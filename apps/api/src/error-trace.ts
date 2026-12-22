// What may be logged about an unexpected error of our own code: enough to find the place, never a
// value. A message can quote whatever it was about (a definition's text, a request), so only its
// words before the first quoted or listed value are kept; the stack gives functions, file names and
// line numbers, without the folders of the machine it runs on.

export interface ErrorTrace {
  readonly message: string
  /** The innermost places first: `function file.ts:line:column`. */
  readonly at: readonly string[]
}

const MAX_MESSAGE = 200
const MAX_PLACES = 5

/** Where a value may begin: after a colon, a quote, a bracket or a slash. */
const VALUE = /[:'"`{[/\\]/

function words(message: string): string {
  const [plain = ''] = message.split(VALUE, 1)
  const kept = plain.trimEnd().slice(0, MAX_MESSAGE - 2)
  return plain === message && kept === message ? message : `${kept} …`
}

const FRAME = /^\s+at (?:(.+) \()?.*?([^\\/()]+:\d+:\d+)\)?$/

export function traceOf(error: unknown): ErrorTrace {
  if (!(error instanceof Error)) return { message: '', at: [] }
  const at = (error.stack ?? '').split('\n').flatMap((line) => {
    const frame = FRAME.exec(line)
    return frame === null ? [] : [[frame[1], frame[2]].filter(Boolean).join(' ')]
  })
  return { message: words(error.message), at: at.slice(0, MAX_PLACES) }
}
