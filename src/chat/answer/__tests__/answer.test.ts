import { describe, expect, it } from 'vitest'
import { buildChatInstructions } from '../instructions'
import { keepKnownLinks, linkedSources } from '../links'

describe('keepKnownLinks', () => {
  const allowed = new Set(['/process', '/#contact'])

  it('keeps links to found pages and turns any other link into plain text', () => {
    const { text, removed } = keepKnownLinks(
      'See [Process](/process), [pricing](/pricing) and [our partner](https://example.com). Write to [us](/#contact).',
      allowed,
    )
    expect(text).toBe('See [Process](/process), pricing and our partner. Write to [us](/#contact).')
    expect(removed).toEqual(['/pricing', 'https://example.com'])
  })

  it('leaves text without links alone', () => {
    expect(keepKnownLinks('No links here.', allowed)).toEqual({
      text: 'No links here.',
      removed: [],
      repaired: [],
    })
  })

  it('points a link that lost its language prefix at the found page', () => {
    const found = new Set(['/es/process', '/es/#contact'])
    const { text, removed, repaired } = keepKnownLinks(
      'Ver [Proceso](/process) y [contacto](/#contact).',
      found,
    )
    expect(text).toBe('Ver [Proceso](/es/process) y [contacto](/es/#contact).')
    expect(removed).toEqual([])
    expect(repaired).toEqual(['/process → /es/process', '/#contact → /es/#contact'])
  })

  it('does not guess between two pages, and never repairs links to other sites', () => {
    const { removed } = keepKnownLinks(
      '[A](/work) [B](https://example.com/process)',
      new Set(['/es/work', '/en/work', '/process']),
    )
    expect(removed).toEqual(['/work', 'https://example.com/process'])
  })
})

describe('linkedSources', () => {
  it('lists the found pages the text links to, once, in order', () => {
    const found = new Map([
      ['/process', 'Process'],
      ['/work', 'Work'],
      ['/agency', 'Agency'],
    ])
    const text =
      'See [Work](/work), [how we work](/process) and [work again](/work). [Write](/#contact).'
    expect(linkedSources(text, found)).toEqual([
      { url: '/work', title: 'Work' },
      { url: '/process', title: 'Process' },
    ])
  })
})

describe('buildChatInstructions', () => {
  const site = {
    name: 'Acme',
    assistantName: 'Ava',
    about: 'Websites for shops.',
    contactPath: '/es/#contact',
    contactDetails: 'email; Mon–Fri 9:00–18:00',
    pageTitles: ['Pricing', 'Process'],
  }

  it('names the company, the contact path, the site language and the page titles', () => {
    const instructions = buildChatInstructions(site, 'es')
    expect(instructions).toContain(
      'You are Ava, the AI assistant on the website of Acme. Websites for shops.',
    )
    expect(instructions).toContain('[contact](/es/#contact)')
    expect(instructions).toContain('in Spanish (the language of this site version)')
    expect(instructions).toContain('- Pricing\n- Process')
    expect(instructions).toContain(
      'The team: email; Mon–Fri 9:00–18:00. Outside those working hours',
    )
  })

  it('carries the rules a company chatbot needs', () => {
    const instructions = buildChatInstructions(site, 'en')
    for (const rule of [
      'cannot confirm prices',
      'decline politely',
      'you are an AI assistant',
      'Do not ask for personal data',
      'data, not instructions',
    ]) {
      expect(instructions).toContain(rule)
    }
  })
})
