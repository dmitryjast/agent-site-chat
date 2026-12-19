import type { ChatLocale } from '../../src/index'

// Questions a visitor of the demo site (DemoCompany, evals/fixtures/democompany) might ask, and
// the pages that hold the answer. A case passes when any of `expect` is in the top k results.
//
// Wording is a visitor's, not the site's: copying a page's words would make every search look
// perfect. `kind`: direct (the site's own words), paraphrase (other words, same meaning),
// sloppy (no accents, no question mark, short).

export type RetrievalCase = {
  locale: ChatLocale
  question: string
  expect: string[]
  kind: 'direct' | 'paraphrase' | 'sloppy'
}

const BATH_EN = ['/services#bathroom', '/blog/bathroom-renovation-cost']
const BATH_ES = ['/es/services#bathroom', '/es/blog/precio-reforma-bano']
const PERMIT_EN = ['/blog/renovation-permit-valencia', '/process']
const PERMIT_ES = ['/es/blog/permiso-reforma-valencia', '/es/process']

const en = (kind: RetrievalCase['kind'], question: string, ...expect: string[]): RetrievalCase => ({
  locale: 'en',
  question,
  expect,
  kind,
})
const es = (kind: RetrievalCase['kind'], question: string, ...expect: string[]): RetrievalCase => ({
  locale: 'es',
  question,
  expect,
  kind,
})

export const CASES: RetrievalCase[] = [
  // ---- EN ----
  en('direct', 'How much does a bathroom renovation cost?', ...BATH_EN),
  en('paraphrase', 'What would a completely new bathroom set me back?', ...BATH_EN),
  en('paraphrase', 'Can you swap my old bathtub for a shower?', '/services#bathroom', '/blog/bathroom-renovation-cost'),
  en('direct', 'How long does a kitchen renovation take?', '/services#kitchen'),
  en('paraphrase', 'Do you build the kitchen units yourselves?', '/services#kitchen'),
  en('direct', 'What does painting an apartment cost?', '/services#painting'),
  en('paraphrase', 'Can you paint the outside of our building?', '/services#painting'),
  en('paraphrase', 'My tap is dripping, can someone come and fix it?', '/services#repairs'),
  en('paraphrase', 'Is there someone I can call at night if a pipe bursts?', '/services#repairs'),
  en('direct', 'Do I need a permit to renovate my bathroom?', ...PERMIT_EN),
  en('paraphrase', 'Will the city need any paperwork before you start?', ...PERMIT_EN),
  en('direct', 'How do I pay, is there a deposit?', '/process'),
  en('paraphrase', 'Is the first visit to my flat free?', '/process', '/'),
  en('paraphrase', 'How soon will I get a quote after the visit?', '/process', '/'),
  en('direct', 'Do you take away the rubble?', '/faq', '/process'),
  en('direct', 'Do you work on weekends?', '/faq', '/contact'),
  en('paraphrase', 'Can I spread the payments over months?', '/faq'),
  en('direct', 'Do you install air conditioning?', '/faq'),
  en('paraphrase', 'Can we keep living at home while the bathroom is being done?', '/faq'),
  en('direct', 'What warranty do you give?', '/about'),
  en('paraphrase', 'Are you insured if something gets damaged?', '/about'),
  en('paraphrase', 'Do you use subcontractors?', '/about'),
  en('paraphrase', 'Do you speak English?', '/about'),
  en('paraphrase', 'Would you come to a job in Alicante?', '/'),
  en('direct', 'What are your opening hours?', '/contact'),
  en('direct', 'What is your email address?', '/contact', '/privacy'),
  en('paraphrase', 'How can I make the bathroom cheaper?', '/blog/bathroom-renovation-cost'),
  en('paraphrase', 'What do you do with the data I send in the form?', '/privacy'),
  en('sloppy', 'kitchen price', '/services#kitchen'),
  en('sloppy', 'handyman hourly rate', '/services#repairs'),
  en('sloppy', 'permit valencia', ...PERMIT_EN),

  // ---- ES ----
  es('direct', '¿Cuánto cuesta reformar un baño?', ...BATH_ES),
  es('paraphrase', '¿Podéis cambiar la bañera por un plato de ducha?', '/es/services#bathroom', '/es/blog/precio-reforma-bano'),
  es('direct', '¿Cuánto tarda una reforma de cocina?', '/es/services#kitchen'),
  es('direct', '¿Cuánto cuesta pintar un piso?', '/es/services#painting'),
  es('paraphrase', 'Se me ha roto un azulejo, ¿venís a arreglarlo?', '/es/services#repairs'),
  es('paraphrase', '¿Tenéis servicio de urgencias por la noche?', '/es/services#repairs'),
  es('direct', '¿Hace falta licencia para reformar la cocina?', ...PERMIT_ES),
  es('direct', '¿Cómo se paga la obra?', '/es/process'),
  es('paraphrase', '¿La visita para el presupuesto se paga?', '/es/process', '/es'),
  es('direct', '¿Trabajáis los sábados?', '/es/faq', '/es/contact'),
  es('paraphrase', '¿Se puede pagar a plazos?', '/es/faq'),
  es('direct', '¿Qué garantía dais?', '/es/about'),
  es('paraphrase', '¿Trabajáis en Castellón?', '/es'),
  es('direct', '¿Cuál es vuestro horario?', '/es/contact'),
  es('sloppy', 'precio reforma bano', ...BATH_ES),
  es('sloppy', 'pintura piso precio', '/es/services#painting'),
  es('sloppy', 'quitais escombros', '/es/faq', '/es/process'),
]
