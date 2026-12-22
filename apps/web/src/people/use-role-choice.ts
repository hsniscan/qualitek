import { useRef, useState, type RefObject } from 'react'
import type { FieldError } from '../api/contract.ts'
import type { ProjectPeople, RoleChoice } from '../api/project-people-client.ts'
import { asksAboutSeeingAll, checkChoice, heldByParty, possible } from './choice.ts'

/** "I know that this person will see the records of all parties." */
export interface SeeAllConsent {
  /** Whether the box is there at all. */
  readonly asked: boolean
  readonly given: boolean
  /** The form was sent without it. */
  readonly missing: boolean
  readonly setGiven: (given: boolean) => void
  readonly boxRef: RefObject<HTMLInputElement | null>
}

export interface RoleChoiceState {
  /** What is chosen and still possible: the lists can be read again while the form is open. */
  readonly choice: RoleChoice
  readonly setChoice: (choice: RoleChoice) => void
  /** Roles the person had when the form opened that wait for a party that fits. */
  readonly held: readonly string[]
  readonly consent: SeeAllConsent
  /**
   * What is wrong with the choice; null when the tick is missing. The box is no field of the
   * contract, so it is marked and given focus here.
   */
  readonly check: (others: readonly FieldError[]) => readonly FieldError[] | null
}

/** The party and the roles of one form, with the question some choices lead to. */
export function useRoleChoice(
  people: ProjectPeople,
  initial: RoleChoice,
  partyOptional: boolean,
): RoleChoiceState {
  const [chosen, setChosen] = useState(initial)
  // The person already has these: they come back with the party that was missing. Not so a role that
  // was only ticked here and dropped with a change of party. One taken out by hand stays out.
  const [owed, setOwed] = useState(() => heldByParty(people, initial))
  const [given, setGiven] = useState(false)
  const [missing, setMissing] = useState(false)
  const boxRef = useRef<HTMLInputElement>(null)
  const choice = possible(people, chosen)
  const asked = asksAboutSeeingAll(people, choice)

  return {
    choice,
    held: owed.filter((key) => !choice.roleKeys.includes(key)),
    setChoice: (wanted) => {
      const moved = wanted.partyId !== choice.partyId
      // Those that do not go with the party stay out: `choice` is read through `possible`.
      const next = moved ? { ...wanted, roleKeys: [...wanted.roleKeys, ...owed] } : wanted
      if (!moved) {
        const removed = choice.roleKeys.filter((key) => !wanted.roleKeys.includes(key))
        setOwed(owed.filter((key) => !removed.includes(key)))
      }
      setChosen(next)
      setMissing(false)
      // A tick is about this party, and about a role that sees everything.
      if (moved || !asksAboutSeeingAll(people, next)) setGiven(false)
    },
    consent: {
      asked,
      given,
      missing: asked && missing,
      setGiven: (next) => {
        setGiven(next)
        setMissing(false)
      },
      boxRef,
    },
    check: (others) => {
      const errors = [...others, ...checkChoice(choice, partyOptional)]
      const unanswered = asked && !given
      setMissing(unanswered)
      if (errors.length > 0 || !unanswered) return errors
      boxRef.current?.focus()
      return null
    },
  }
}
