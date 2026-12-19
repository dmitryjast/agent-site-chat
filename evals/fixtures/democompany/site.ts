import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  chunkDocument,
  createKeywordRetriever,
  type ChatLocale,
  type ChatSite,
  type Chunk,
  type ContentDoc,
  type Retriever,
  type SynonymGroups,
} from '../../../src/index'

// DemoCompany: a fictional apartment renovation company in Valencia, the demo site for the CLI
// and the evals. Its pages are Markdown files in en/ and es/, each with a title and a url:
//
//   ---
//   title: Bathroom renovation
//   url: /services#bathroom
//   ---
//   page text…
//
// A real site builds the same ContentDoc list from its CMS (see examples/payload).

const ROOT = path.dirname(fileURLToPath(import.meta.url))

export function loadDemoSite(locale: ChatLocale): ContentDoc[] {
  const folder = path.join(ROOT, locale)
  return readdirSync(folder)
    .filter((file) => file.endsWith('.md'))
    .sort()
    .map((file) => {
      const raw = readFileSync(path.join(folder, file), 'utf8')
      const match = raw.match(/^---\ntitle: (.+)\nurl: (.+)\n---\n([\s\S]*)$/)
      if (!match) throw new Error(`${locale}/${file}: expected a title and url header`)
      const [, title, url, text] = match
      return {
        locale,
        url: url.trim(),
        title: title.trim(),
        source: { collection: 'pages', id: file.replace(/\.md$/, '') },
        text: text.trim(),
      }
    })
}

/** The company facts the assistant gets with every question */
export function demoSite(locale: ChatLocale, docs: ContentDoc[]): ChatSite {
  return {
    name: 'DemoCompany',
    assistantName: 'Ava',
    about:
      locale === 'en'
        ? 'Apartment renovation in Valencia: bathrooms, kitchens, painting and small repairs.'
        : 'Reformas de pisos en Valencia: baños, cocinas, pintura y pequeñas reparaciones.',
    contactPath: locale === 'en' ? '/contact' : '/es/contact',
    contactDetails:
      locale === 'en'
        ? 'contact form or email · Mon–Fri 8:00–17:00'
        : 'formulario de contacto o email · lunes a viernes 8:00–17:00',
    pageTitles: [...new Set(docs.map((doc) => doc.title))],
  }
}

/**
 * The site's own words for its topics, added to the built-in synonym groups (which are
 * written for a services website): a renovation company's visitors say "bath", "toilet",
 * "flat", "reforma"…
 */
export const DEMO_SYNONYMS: SynonymGroups = {
  en: [
    ['bathroom', 'bath', 'shower', 'toilet', 'washbasin', 'tiles'],
    ['kitchen', 'cabinets', 'worktop', 'appliances'],
    ['renovation', 'renovate', 'refurbish', 'remodel', 'works', 'project'],
    ['apartment', 'flat', 'home', 'house'],
    ['permit', 'licence', 'license', 'declaración responsable', 'city'],
    ['repairs', 'repair', 'fix', 'handyman', 'leak', 'tap'],
  ],
  es: [
    ['baño', 'bañera', 'ducha', 'aseo', 'inodoro', 'lavabo', 'azulejos'],
    ['cocina', 'muebles', 'encimera', 'electrodomésticos'],
    ['reforma', 'reformar', 'obra', 'obras', 'rehabilitar'],
    ['piso', 'vivienda', 'casa', 'apartamento'],
    ['permiso', 'licencia', 'declaración responsable', 'ayuntamiento'],
    ['reparaciones', 'reparar', 'arreglar', 'arreglo', 'manitas', 'fuga', 'grifo'],
  ],
}

/** Everything an answer needs on the demo site: its chunks, the retriever and the company facts */
export function demoChat(locale: ChatLocale): { chunks: Chunk[]; retriever: Retriever; site: ChatSite } {
  const docs = loadDemoSite(locale)
  const chunks = docs.flatMap((doc) => chunkDocument(doc))
  return {
    chunks,
    retriever: createKeywordRetriever({ chunks, locale, synonyms: DEMO_SYNONYMS }),
    site: demoSite(locale, docs),
  }
}

/** The day and time in Valencia, as the assistant gets it with every question */
export function valenciaNow(date = new Date()): string {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
  return `${time} (Spain)`
}
