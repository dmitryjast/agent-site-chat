import { describe, expect, it } from 'vitest'
import { chunkDocument, flattenMessages, localePath, splitText, type ContentDoc } from '../content'

const doc = (text: string): ContentDoc => ({
  locale: 'en',
  url: '/blog/post',
  title: 'A post',
  source: { collection: 'posts', id: '7' },
  text,
})

describe('splitText', () => {
  it('keeps a short text as one piece', () => {
    expect(splitText('One.\n\nTwo.', 100)).toEqual(['One.\n\nTwo.'])
  })

  it('packs whole paragraphs up to the limit', () => {
    const a = 'a'.repeat(40)
    const b = 'b'.repeat(40)
    const c = 'c'.repeat(40)
    expect(splitText(`${a}\n\n${b}\n\n${c}`, 90)).toEqual([`${a}\n\n${b}`, c])
  })

  it('splits a long paragraph by sentences', () => {
    const sentence = `${'word '.repeat(9)}end. `
    const pieces = splitText(sentence.repeat(6), 120)
    expect(pieces.length).toBeGreaterThan(1)
    for (const piece of pieces) {
      expect(piece.length).toBeLessThanOrEqual(120)
      expect(piece.endsWith('end.')).toBe(true)
    }
  })

  it('cuts a sentence that is longer than the limit by itself', () => {
    const pieces = splitText('x'.repeat(250), 100)
    expect(pieces.map((piece) => piece.length)).toEqual([100, 100, 50])
  })

  it('returns nothing for an empty text', () => {
    expect(splitText('  \n\n  ')).toEqual([])
  })
})

describe('chunkDocument', () => {
  it('puts the title first and gives stable ids', () => {
    const chunks = chunkDocument(doc('Hello there.'))
    expect(chunks).toHaveLength(1)
    expect(chunks[0]).toMatchObject({
      id: 'posts:7:en:0',
      url: '/blog/post',
      text: 'A post\n\nHello there.',
    })
  })

  it('changes the hash only when the text changes', () => {
    const [first] = chunkDocument(doc('Hello there.'))
    const [same] = chunkDocument(doc('Hello there.'))
    const [edited] = chunkDocument(doc('Hello there!'))
    expect(same.hash).toBe(first.hash)
    expect(edited.hash).not.toBe(first.hash)
  })
})

describe('flattenMessages', () => {
  it('drops tags, keeps their text and skips short UI strings', () => {
    const messages = {
      Hero: {
        title: 'Manual work,<br></br><mark>rebuilt</mark> as<br></br>systems.',
        button: 'See the works',
      },
      all: 'All',
      minRead: '{n} min',
    }
    expect(flattenMessages(messages)).toEqual(['Manual work, rebuilt as systems.', 'See the works'])
  })
})

describe('localePath', () => {
  it.each([
    ['en', '/', '/'],
    ['en', '/work', '/work'],
    ['es', '/', '/es'],
    ['es', '/capabilities#web', '/es/capabilities#web'],
  ] as const)('%s %s → %s', (locale, path, expected) => {
    expect(localePath(locale, path)).toBe(expected)
  })
})
