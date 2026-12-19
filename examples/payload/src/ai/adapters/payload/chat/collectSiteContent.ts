import { convertLexicalToPlaintext } from '@payloadcms/richtext-lexical/plaintext'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import type { Payload } from 'payload'
import { localePath, type ChatLocale, type ContentDoc } from 'agent-site-chat'

// EDIT FOR YOUR SITE: everything a visitor can read on the site, per locale, as ContentDocs.
// This is the one file that differs most between sites: list your own collections and globals,
// and build each page's URL exactly as the site serves it (the chat links these URLs).
//
// Rules that keep the chat safe:
// - Only published records (where: _status = published) and only public fields. Never pass a
//   whole settings global: SMTP passwords, API keys and private notes would become "content".
// - Contacts as the site shows them (a small, explicit object), not the settings document.
// - Interface text (menus, cookie bar, 404) is not content: it only adds noise to the search.
//
// The example assumes three collections: pages (title, slug, content), posts (title, slug,
// excerpt, content) and faqs (question, answer, page). Text in translation files (next-intl
// messages) can be added the same way: one ContentDoc per page, its strings joined.

const richText = (data: unknown) =>
  data ? convertLexicalToPlaintext({ data: data as SerializedEditorState }) : ''

export async function collectSiteContent(
  payload: Payload,
  locale: ChatLocale,
): Promise<ContentDoc[]> {
  const published = { _status: { equals: 'published' } } as const
  const find = (collection: 'pages' | 'posts' | 'faqs') =>
    payload.find({ collection, locale, where: published, depth: 0, pagination: false })

  const [pages, posts, faqs] = await Promise.all([find('pages'), find('posts'), find('faqs')])

  const doc = (
    collection: string,
    id: string | number,
    title: string,
    path: string,
    text: string,
  ): ContentDoc => ({
    locale,
    // localePath adds the locale prefix the site uses: "/pricing" → "/es/pricing"
    url: localePath(locale, path),
    title,
    source: { collection, id: String(id) },
    text,
  })

  return [
    ...pages.docs.map((page) =>
      doc('pages', page.id, page.title, page.slug === 'home' ? '/' : `/${page.slug}`, richText(page.content)),
    ),
    ...posts.docs.map((post) =>
      doc(
        'posts',
        post.id,
        post.title,
        `/blog/${post.slug}`,
        [post.excerpt, richText(post.content)].filter(Boolean).join('\n\n'),
      ),
    ),
    // One FAQ item per document: a question and its answer are the best unit for search
    ...faqs.docs.map((faq) =>
      doc('faqs', faq.id, faq.question, '/faq', `${faq.question}\n\n${richText(faq.answer)}`),
    ),
  ].filter((item) => item.text.trim())
}
