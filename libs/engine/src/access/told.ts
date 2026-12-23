/**
 * What an answer says in the place of an id of a person or a party (decision 0019 §7). The values of a record are an
 * open object, in which the compiler cannot tell an id from any other text; so the projection gives out in such a field
 * only what is one of these, and drops everything else. Who makes them is written down in tests/told.test.ts.
 */
import type { OtherPerson } from './actor.ts'

/** A person whose name the reader may be told, or a party. */
export interface Named {
  readonly id: string
  readonly name: string
}
export type ToldValue = Named | OtherPerson

/** As JSON it says nothing: an answer that forgets to open one gives nothing away. */
export class Told {
  readonly #value: ToldValue

  constructor(value: ToldValue) {
    this.#value = value
  }

  /** Null for anything that is not one of these, an id above all. */
  static valueOf(told: unknown): ToldValue | null {
    return typeof told === 'object' && told !== null && #value in told ? told.#value : null
  }
}
