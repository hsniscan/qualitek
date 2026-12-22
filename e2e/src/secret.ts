import { inspect } from 'node:util'

// Passwords and invitation links. They live for one run, in a database that is deleted after it,
// but a log is kept longer than a run, and habits longer than logs: no message shows one.

const HIDDEN = '•••'

export class Secret {
  readonly #value: string

  constructor(value: string) {
    this.#value = value
  }

  /**
   * Hands the value to `work`. Playwright writes the arguments of a call into the error of that
   * call, so an error that leaves here has the value taken out of it.
   */
  async use<T>(work: (value: string) => Promise<T>): Promise<T> {
    try {
      return await work(this.#value)
    } catch (error) {
      throw this.#without(error)
    }
  }

  /** Whether the text holds the value; the answer can be shown, the value cannot. */
  isIn(text: string): boolean {
    return text.includes(this.#value)
  }

  toString(): string {
    return HIDDEN
  }

  toJSON(): string {
    return HIDDEN
  }

  [inspect.custom](): string {
    return HIDDEN
  }

  #without(error: unknown): Error {
    const text = error instanceof Error ? error.message : String(error)
    const clean = new Error(text.replaceAll(this.#value, HIDDEN))
    if (error instanceof Error && error.stack !== undefined) {
      clean.stack = error.stack.replaceAll(this.#value, HIDDEN)
    }
    return clean
  }
}
