// @vitest-environment-options { "url": "https://kalite.ornek.test/" }
import { expect, it } from 'vitest'
import { INVITE_TOKEN } from '../test/people-fixtures.ts'
import { setupInviteLink } from '../test/invite-support.ts'
import { openPasted } from './invite-link.ts'

// The name of a real site has dots in it, and a dot means "any sign" to a pattern.

setupInviteLink()

it.each([
  ['https://kalite.ornek.test', true],
  ['kalite.ornek.test', true],
  ['https://kalitexornek.test', false],
  ['kalitexornek.test', false],
  ['http://kalite.ornek.test', false],
])('takes a link to %s: %s', (site, taken) => {
  expect(window.location.host).toBe('kalite.ornek.test')
  expect(openPasted(`${site}/invite#${INVITE_TOKEN}`)).toBe(taken)
})
