import { stemmer as stemEnglish } from '@orama/stemmers/english'
import { stemmer as stemSpanish } from '@orama/stemmers/spanish'
import type { ChatLocale } from '../knowledge/content'

// Text → search terms for keyword search (BM25).
//
// 1. Lower case; split on anything that is not a letter or a digit ("e-commerce" → "e",
//    "commerce"; "€2,500" → "2", "500"): numbers stay, they matter for prices and timelines.
// 2. Stop words dropped: "the", "de", "and" are in every chunk and say nothing.
//    Question words (where, when, how, donde, cuando, como) are kept: they lead to a synonym
//    group ("where" → location), and BM25 already gives a common word almost no weight.
// 3. Snowball stemmer (the standard algorithm, run locally): word forms meet,
//    prices / pricing → price, aplicaciones → aplic.
// 4. Accents removed after stemming, so "cuánto" and "cuanto" are the same word.
//
// Order matters for Spanish: Snowball's rules use accents ("-ación"), so it runs on the
// accented word. Visitors often type without accents ("automatizacion"); a singular
// "-cion"/"-sion" is always written "-ción"/"-sión", so the accent is put back first.

const STOP_WORDS: Record<ChatLocale, Set<string>> = {
  en: new Set(
    `a an and are as at be but by can do does for from has have how i if in into is it its
    me my no not of on or our so than that the their them then there these they this to
    us was we what which who will with you your`.split(/\s+/),
  ),
  es: new Set(
    `a al con de del el en es esta este esto la las le les lo los
    mas me mi no nos o para pero por que se si sin sobre su sus te tu un una uno unos unas
    y ya yo`.split(/\s+/),
  ),
}

const STEMMERS: Record<ChatLocale, (word: string) => string> = { en: stemEnglish, es: stemSpanish }

export function removeAccents(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

export function stem(word: string, locale: ChatLocale): string {
  if (/^\p{N}+$/u.test(word)) return word
  const accented = locale === 'es' ? word.replace(/([cs])ion$/, '$1ión') : word
  return removeAccents(STEMMERS[locale](accented))
}

export function tokenize(text: string, locale: ChatLocale): string[] {
  const stopWords = STOP_WORDS[locale]
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !stopWords.has(removeAccents(word)))
    .map((word) => stem(word, locale))
}
