import { afterEach, describe, expect, it, vi } from 'vitest'
import { INVITE_TOKEN } from '../test/people-fixtures.ts'
import { OTHER_TOKEN, setupInviteLink, startAt, storedKey } from '../test/invite-support.ts'
import { openPasted } from './invite-link.ts'

// Which texts hold an invitation link of this site (decision 0017, section 4).

setupInviteLink()
afterEach(() => {
  vi.restoreAllMocks()
})

const HERE = window.location.origin
const HOST = window.location.host
const LINK = `${HERE}/invite#${INVITE_TOKEN}`
const encoded = (text: string): string => encodeURIComponent(text)

describe('a text with a link of this site', () => {
  it.each([
    ['the link alone', LINK],
    ['blanks around it', `  \t${LINK}   `],
    ['line ends around it', `\r\n\n${LINK}\r\n`],
    ['a message of several lines', `Merhaba,\ndavetiniz:\n${LINK}\nKolay gelsin\nAli`],
    ['a word right after the line', `${LINK}\nsonraki`],
    ['a sentence with a full stop', `Davetiniz: ${LINK}.`],
    ['no blank before it', `Davetiniz:${LINK}`],
    ['angle brackets', `<${LINK}>`],
    ['brackets of a formatted link', `[davet](${LINK})`],
    ['quotation marks', `“${LINK}”`],
    ['"#" written as %23', `${HERE}/invite%23${INVITE_TOKEN}`],
    ['"#" written as %2523', `${HERE}/invite%2523${INVITE_TOKEN}`],
    ['"#" written as %252523', `${HERE}/invite%252523${INVITE_TOKEN}`],
    ['a stroke after the page', `${HERE}/invite/#${INVITE_TOKEN}`],
    ['something added by a mail program', `${HERE}/invite?utm_source=mail#${INVITE_TOKEN}`],
    ['no "http://"', `${HOST}/invite#${INVITE_TOKEN}`],
    ['the site in capitals', `${HERE.toUpperCase()}/invite#${INVITE_TOKEN}`],
    ['a checking address around it', `https://denetim.test/?url=${encoded(LINK)}&data=05%7C01`],
    ['the same, written twice over', `https://denetim.test/?u=${encoded(encoded(LINK))}`],
    ['a percent sign that is no code', `%100 doğru: ${LINK} %zz`],
    ['another site before it', `https://ornek.test/a ${LINK}`],
  ])('%s', (_what, text) => {
    const calls = vi.spyOn(globalThis, 'fetch')
    expect(openPasted(text)).toBe(true)
    expect(calls).not.toHaveBeenCalled()
  })
})

describe('a text without one', () => {
  const key = INVITE_TOKEN
  it.each([
    ['nothing', ''],
    ['blanks', ' \n '],
    ['words', 'Merhaba, davetiniz ektedir.'],
    ['the key alone', key],
    ['the key with its sign alone', `#${key}`],
    ['half a link', `${HERE}/invite`],
    ['a link cut short', LINK.slice(0, -1)],
    ['a link with a sign too many', `${LINK}x`],
    ['a link broken by a line end', `${LINK.slice(0, -10)}\n${LINK.slice(-10)}`],
    ['a link broken by a blank', `${LINK.slice(0, -10)} ${LINK.slice(-10)}`],
    ['a sign that is not part of a key', `${LINK.slice(0, -1)}+`],
    ['another page of this site', `${HERE}/projects#${key}`],
    ['a page that only begins like it', `${HERE}/invites#${key}`],
    ['a page under it', `${HERE}/invite/x#${key}`],
    ['another site', `https://ornek.test/invite#${key}`],
    ['a site that ends like this one', `http://kotu-${HOST}/invite#${key}`],
    ['a site that ends like this one, without "http://"', `kotu-${HOST}/invite#${key}`],
    ['a site with a Turkish letter before this one', `http://ç${HOST}/invite#${key}`],
    ['a site with an unseen sign before this one', `http://\u200b${HOST}/invite#${key}`],
    ['a site after a backslash', `http:\\\\${HOST}/invite#${key}`],
    ['a site that begins like this one', `http://${HOST}.ornek.test/invite#${key}`],
    ['another port of this computer', `http://localhost:9/invite#${key}`],
    ['this site as a name to sign in with', `http://${HOST}@ornek.test/invite#${key}`],
    ['this site under a name', `http://ornek.test@${HOST}/invite#${key}`],
    ['this site as a page of another', `https://ornek.test/${HOST}/invite#${key}`],
    ['another way of asking', `https://${HOST}/invite#${key}`],
    ['a script', `javascript:location='//ornek.test/#${key}'`],
    ['far too much', `${'a '.repeat(10_001)}${LINK}`],
  ])('%s changes nothing', (_what, text) => {
    startAt(`/invite#${OTHER_TOKEN}`)
    const before = [window.location.href, window.history.length]
    expect(openPasted(text)).toBe(false)
    // An invitation opened earlier is still there.
    expect(storedKey()).toBe(OTHER_TOKEN)
    expect([window.location.href, window.history.length]).toEqual(before)
  })
})

it('gets through the longest text it takes, though it is all beginnings of a link', () => {
  expect(openPasted(`${HERE}/invite?`.repeat(1_000).slice(0, 20_000))).toBe(false)
})
