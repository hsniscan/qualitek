import type { Locale } from '../messages.ts'

/** Letters as people type them in a hurry: no case, no dots and hooks ("cizim" finds "Çizim"). */
export const plain = (text: string, locale: Locale): string =>
  text
    .toLocaleLowerCase(locale)
    .replaceAll('ı', 'i')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
