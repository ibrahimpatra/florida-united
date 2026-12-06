import { NextRequest, NextResponse } from 'next/server';
import { adminGetProductBySlug, getStorefrontBundle } from '@/lib/firestore-admin';
import { loadOriginal, toShareJpeg, logoShareJpeg } from '@/lib/share-image';

export const dynamic = 'force-dynamic';

/**
 * The picture shown when a product or bundle link is shared (see src/lib/share-image.ts). The edge keeps the result for a day,
 * so it costs one read per product per day. If the product's own picture cannot be read, the shop logo is sent instead of an error.
 */
const jpegResponse = (jpg: Buffer, maxAge: number, sMaxAge: number) => new NextResponse(new Uint8Array(jpg), { headers: {
  'Content-Type': 'image/jpeg', 'Content-Length': String(jpg.length), 'Cache-Control': `public, max-age=${maxAge}, s-maxage=${sMaxAge}, stale-while-revalidate=604800` } });

export async function GET(_req: NextRequest, { params }: { params: { slug: string } }) {
  let slug = params.slug; try { slug = decodeURIComponent(slug); } catch { /* keep as is */ }
  let found = false;
  try {
    let p: any, src: string | undefined;
    if (slug.startsWith('bundle-')) {            // a bundle: its own picture, else its first part's
      p = await getStorefrontBundle(slug.slice(7));
      src = p?.image || p?.items?.find((i: any) => i.image)?.image;
    } else { p = await adminGetProductBySlug(slug); src = p?.images?.[0]; }
    if (!p || p.isActive === false) return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'public, max-age=60' } });
    found = true;
    const buf = src ? await loadOriginal(src) : null;
    if (buf) return jpegResponse(await toShareJpeg(buf), 3600, 86400);
  } catch (e: any) {
    console.error('[share-image]', slug, e?.message);
  }
  const logo = found ? await logoShareJpeg() : null;
  if (logo) return jpegResponse(logo, 300, 600);          // short cache so the real picture appears as soon as it can be read
  return new NextResponse('Image unavailable', { status: 502, headers: { 'Cache-Control': 'no-store' } });
}
