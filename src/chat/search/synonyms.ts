import type { ChatLocale } from '../knowledge/content'
import { tokenize } from './tokenize'

// Words a visitor uses for the same thing, per locale. Keyword search only finds the words
// it is given: "how much" never matches "price" by itself. A question that contains one
// word of a group is also searched for the others, at a lower weight (see expandQuery),
// so an exact match still ranks first.
//
// Groups are written as plain words; they go through the same tokenizer as the content.
// Keep them to the site's topics: a general thesaurus adds noise, not answers. These are
// the groups of a services business site; a site pass its own extra groups (its city, its
// products) through the `synonyms` option of the keyword retriever.
/** Extra groups per locale, added to the built-in ones */
export type SynonymGroups = Partial<Record<ChatLocale, string[][]>>

const GROUPS: Record<ChatLocale, string[][]> = {
  en: [
    [
      'price',
      'pricing',
      'cost',
      'costs',
      'budget',
      'quote',
      'fee',
      'expensive',
      'cheap',
      'eur',
      'euro',
    ],
    ['timeline', 'time', 'weeks', 'duration', 'deadline', 'long', 'fast'],
    ['store', 'shop', 'ecommerce', 'commerce', 'online shop', 'catalogue', 'checkout'],
    ['website', 'site', 'web', 'pages', 'landing'],
    ['redesign', 'rebuild', 'refresh', 'migration', 'migrate', 'old site'],
    ['support', 'maintenance', 'updates', 'retainer', 'hosting'],
    ['automation', 'automate', 'automatic', 'workflow', 'integration', 'manual'],
    ['ai', 'artificial intelligence', 'chatbot', 'assistant', 'llm', 'gpt'],
    ['app', 'application', 'portal', 'dashboard', 'crm', 'booking', 'custom software'],
    ['contact', 'email', 'whatsapp', 'phone', 'call', 'reach', 'message'],
    ['location', 'located', 'where', 'based', 'office', 'address', 'city', 'country'],
    ['process', 'steps', 'how work', 'stages', 'start'],
    ['privacy', 'data', 'gdpr', 'cookies', 'personal data'],
  ],
  es: [
    [
      'precio',
      'precios',
      'coste',
      'costo',
      'cuesta',
      'cuanto',
      'presupuesto',
      'tarifa',
      'caro',
      'barato',
      'eur',
      'euro',
    ],
    ['plazo', 'plazos', 'tiempo', 'semanas', 'duracion', 'tarda', 'rapido'],
    ['tienda', 'ecommerce', 'comercio', 'tienda online', 'catalogo', 'carrito'],
    ['web', 'sitio', 'pagina', 'paginas', 'landing'],
    ['rediseno', 'renovar', 'migracion', 'migrar', 'web antigua'],
    ['soporte', 'mantenimiento', 'actualizaciones', 'hosting'],
    ['automatizacion', 'automatizar', 'automatico', 'flujo', 'integracion', 'manual'],
    ['ia', 'inteligencia artificial', 'chatbot', 'asistente', 'llm', 'gpt'],
    ['aplicacion', 'app', 'portal', 'panel', 'crm', 'reservas', 'software a medida'],
    ['contacto', 'correo', 'email', 'whatsapp', 'telefono', 'llamar', 'mensaje'],
    ['ubicacion', 'donde', 'ubicados', 'oficina', 'direccion', 'ciudad', 'pais'],
    ['proceso', 'pasos', 'etapas', 'empezar', 'trabajais'],
    ['privacidad', 'datos', 'rgpd', 'cookies', 'datos personales'],
  ],
}

/** Weight of a word that came from a synonym group, not from the question itself */
export const SYNONYM_WEIGHT = 0.5

// Groups as stems, built once per locale
const STEMMED = new Map<ChatLocale, Set<string>[]>()

function stemmedGroups(locale: ChatLocale): Set<string>[] {
  let groups = STEMMED.get(locale)
  if (!groups) {
    groups = GROUPS[locale].map(
      (group) => new Set(group.flatMap((phrase) => tokenize(phrase, locale))),
    )
    STEMMED.set(locale, groups)
  }
  return groups
}

/** Groups as stems: the built-in ones of a locale plus a site's extra ones */
export function synonymGroups(locale: ChatLocale, extra: SynonymGroups = {}): Set<string>[] {
  const own = (extra[locale] ?? []).map(
    (group) => new Set(group.flatMap((phrase) => tokenize(phrase, locale))),
  )
  return [...stemmedGroups(locale), ...own]
}

/** Question terms with weights: 1 for the visitor's own words, SYNONYM_WEIGHT for added ones */
export function expandQuery(
  terms: string[],
  locale: ChatLocale,
  groups: Set<string>[] = stemmedGroups(locale),
): Map<string, number> {
  const weights = new Map<string, number>(terms.map((term) => [term, 1]))
  for (const group of groups) {
    if (!terms.some((term) => group.has(term))) continue
    for (const synonym of group) {
      if (!weights.has(synonym)) weights.set(synonym, SYNONYM_WEIGHT)
    }
  }
  return weights
}
