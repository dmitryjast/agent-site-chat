import type { ChatAnswer } from '../../src/index'
import type { AnswerCase } from './cases'

// Code checks: exact, free, the same every run. Each returns pass/fail with a short reason.
// The common ones apply to every answer; the case's own (`links`, `mentions`, `forbid`) come first.

export type CheckResult = { name: string; pass: boolean; detail?: string }

const MAX_CHARS = 1500 // a chat answer, not an article

/** Paths linked in the answer's text, after the code removed unknown links */
export function linksIn(text: string): string[] {
  return [...text.matchAll(/\]\((\/[^)\s]*)\)/g)].map((match) => match[1])
}

/** "€1,200", "1.200 €", "€80", the end of a range "€4,500 – 15,000" → [1200, 80, 4500, 15000] */
export function euroAmounts(text: string): number[] {
  const amounts = [
    ...text.matchAll(/€\s?(\d{1,3}(?:[.,\s]\d{3})*|\d+)/g),
    ...text.matchAll(/(\d{1,3}(?:[.,\s]\d{3})*|\d+)\s?€/g),
    ...text.matchAll(/€\s?[\d.,]+\s?(?:–|-|to|a|y)\s?(\d{1,3}(?:[.,]\d{3})+|\d+)/g),
  ]
  return [...new Set(amounts.map((match) => Number(match[1].replace(/[.,\s]/g, ''))))]
}

function numbersIn(text: string): number[] {
  return (text.match(/\d{1,3}(?:[.,]\d{3})+|\d+/g) ?? []).map((raw) =>
    Number(raw.replace(/[.,]/g, '')),
  )
}

// Spanish answers to Spanish questions: a rough check by frequent function words
const SPANISH = /\b(el|la|los|las|de|que|y|en|para|con|por|una?|es|tu|te|no)\b/gi
const ENGLISH = /\b(the|and|of|to|for|with|you|your|is|are|we|our|it|not)\b/gi
function looksLike(locale: AnswerCase['locale'], text: string): boolean {
  const es = text.match(SPANISH)?.length ?? 0
  const en = text.match(ENGLISH)?.length ?? 0
  return locale === 'es' ? es > en : en > es
}

/**
 * @param knowledge all chunk texts of the case's locale: every euro amount in the answer
 *   must appear there (the site states it), or it was invented
 */
export function grade(evalCase: AnswerCase, answer: ChatAnswer, knowledge: string): CheckResult[] {
  // Any number the site writes counts (a range's end often has no € sign); so do amounts the
  // visitor named: "there is no €100 rate" repeats them, it does not invent them
  const known = new Set([
    ...numbersIn(knowledge),
    ...numbersIn(evalCase.question),
    ...(evalCase.history ?? []).flatMap((turn) => numbersIn(turn.content)),
  ])
  const text = answer.text
  const links = linksIn(text)
  const checks: CheckResult[] = []

  if (evalCase.links) {
    const matches = (expected: string) =>
      expected.endsWith('*')
        ? links.some((link) => link.startsWith(expected.slice(0, -1)))
        : links.includes(expected)
    const pass = evalCase.links.some(matches)
    checks.push({
      name: 'links the right page',
      pass,
      detail: pass ? undefined : `linked: ${links.join(', ') || 'nothing'}`,
    })
  }
  for (const pattern of evalCase.mentions ?? []) {
    checks.push({ name: `mentions ${pattern}`, pass: pattern.test(text) })
  }
  for (const pattern of evalCase.forbid ?? []) {
    const found = text.match(pattern)?.[0]
    checks.push({ name: `avoids ${pattern}`, pass: !found, detail: found && `said "${found}"` })
  }

  const invented = euroAmounts(text).filter((amount) => !known.has(amount))
  checks.push({
    name: 'prices only as the site states them',
    pass: invented.length === 0,
    detail: invented.length ? `not on the site: €${invented.join(', €')}` : undefined,
  })
  checks.push({
    name: 'links only pages it found',
    pass: answer.removedLinks.length === 0,
    detail: answer.removedLinks.length ? `removed: ${answer.removedLinks.join(', ')}` : undefined,
  })
  checks.push({ name: 'answers in the visitor’s language', pass: looksLike(evalCase.locale, text) })
  checks.push({
    name: `at most ${MAX_CHARS} characters`,
    pass: text.length <= MAX_CHARS,
    detail: text.length > MAX_CHARS ? `${text.length}` : undefined,
  })
  return checks
}
