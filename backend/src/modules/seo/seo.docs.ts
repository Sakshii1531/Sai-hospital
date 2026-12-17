import { registry } from '../../core/openapi/registry.js';

export function registerSeoDocs() {
  registry.registerPath({
    method: 'get',
    path: '/seo/sitemap.xml',
    tags: ['SEO'],
    summary: "The website's sitemap: public pages and published blog articles",
    description: 'Addresses are on the website (APP_URL). robots.txt on the website points here.',
    responses: {
      200: {
        description: 'Sitemap XML (sitemaps.org protocol)',
        content: { 'application/xml': { schema: { type: 'string' } } },
      },
    },
  });
}
