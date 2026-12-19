import { describe, expect, it } from 'vitest'
import { createBm25Index } from '../bm25'
import { chunkDocument, type ChatLocale, type Chunk } from '../../knowledge/content'
import { expandQuery } from '../synonyms'
import { stem, tokenize } from '../tokenize'

const chunk = (id: string, title: string, text: string, locale: ChatLocale = 'en'): Chunk =>
  chunkDocument({ locale, url: `/${id}`, title, source: { collection: 'test', id }, text })[0]

const CHUNKS = [
  chunk(
    'store',
    'E-commerce store development',
    'An online shop with checkout and catalogue. Price: €2,800 – 9,000.',
  ),
  chunk('site', 'Corporate website', 'A website for a service business. Timeline: 2 – 6 weeks.'),
  chunk(
    'contacts',
    'Contacts',
    'Email: hello@acme.example. Location: Valencia, Spain.',
  ),
  chunk(
    'support',
    'Support plan',
    'Updates, backups and small changes every month for your website.',
  ),
  chunk(
    'tienda',
    'Desarrollo de tienda online',
    'Una tienda con carrito y catálogo. Precio: €2.800 – 9.000.',
    'es',
  ),
]

describe('tokenize', () => {
  it('lowercases, removes accents and stop words, keeps numbers', () => {
    expect(tokenize('¿Cuánto cuesta una tienda en 2026?', 'es')).toEqual([
      'cuant',
      'cuest',
      'tiend',
      '2026',
    ])
  })

  it('makes word forms meet', () => {
    expect(tokenize('price prices pricing', 'en')).toEqual(['price', 'price', 'price'])
    expect(tokenize('located location', 'en')).toEqual(['locat', 'locat'])
    expect(tokenize('precio precios', 'es')).toEqual(['preci', 'preci'])
  })

  it('treats a Spanish word typed without accents like the accented one', () => {
    const expected = tokenize('automatización', 'es')
    expect(tokenize('automatizacion', 'es')).toEqual(expected)
    expect(tokenize('automatizaciones', 'es')).toEqual(expected)
    expect(tokenize('dónde', 'es')).toEqual(tokenize('donde', 'es'))
  })

  it('leaves numbers alone', () => {
    expect(stem('2027', 'en')).toBe('2027')
  })
})

describe('expandQuery', () => {
  it('adds the group of a known word at a lower weight', () => {
    const weights = expandQuery(tokenize('how much does it cost', 'en'), 'en')
    expect(weights.get(stem('cost', 'en'))).toBe(1)
    expect(weights.get(stem('price', 'en'))).toBe(0.5)
  })

  it('adds nothing for words outside the groups', () => {
    expect([...expandQuery(['zebra'], 'en').keys()]).toEqual(['zebra'])
  })
})

describe('createBm25Index', () => {
  const index = createBm25Index(CHUNKS, 'en')

  it('finds the chunk with the question words first', () => {
    expect(index.search('online shop with checkout')[0].chunk.url).toBe('/store')
  })

  it('finds a chunk through a synonym', () => {
    // "cost" is not in any chunk; the price group brings in "price"
    expect(index.search('how much does a store cost')[0].chunk.url).toBe('/store')
  })

  it('searches one locale only', () => {
    const urls = index.search('tienda precio').map((hit) => hit.chunk.url)
    expect(urls).not.toContain('/tienda')
    expect(createBm25Index(CHUNKS, 'es').search('cuánto cuesta una tienda')[0].chunk.url).toBe(
      '/tienda',
    )
  })

  it('returns nothing when no word matches', () => {
    expect(index.search('zebra giraffe')).toEqual([])
  })

  it('limits and orders the results', () => {
    const hits = index.search('website', 2)
    expect(hits.length).toBeLessThanOrEqual(2)
    expect(hits[0].score).toBeGreaterThanOrEqual(hits[hits.length - 1].score)
  })
})

describe('site synonym groups', () => {
  const chunks = [
    chunk('contact', 'Contact', 'Our studio is in Valencia, next to the old town.'),
    chunk('pricing', 'Pricing', 'A website costs from 1,200 euros.'),
  ]
  const question = 'are you near the beach'

  it('finds a page through a group the site adds, and not without it', () => {
    expect(createBm25Index(chunks, 'en').search(question)).toEqual([])
    const hits = createBm25Index(chunks, 'en', { synonyms: { en: [['beach', 'valencia']] } })
      .search(question)
    expect(hits[0]?.chunk.url).toBe('/contact')
  })
})
