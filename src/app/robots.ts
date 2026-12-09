import { siteBase } from '@/lib/site-url';
import { MetadataRoute } from 'next';
import { isProd } from '@/lib/app-env';
const BASE = siteBase();
export default function robots(): MetadataRoute.Robots {
  // the dev / staging site is never indexed
  if (!isProd()) return { rules: [{ userAgent: '*', disallow: '/' }] };
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: ['/admin/', '/api/', '/account/', '/checkout', '/cart', '/auth/', '/search?', '/order-tracking'] },
    ],
    sitemap: [`${BASE}/sitemap.xml`, `${BASE}/image-sitemap.xml`],
    host: BASE,
  };
}
