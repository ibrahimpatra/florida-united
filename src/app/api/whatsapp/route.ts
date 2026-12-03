import { productLink } from '@/lib/site-url';
import { withLog } from '@/lib/logger';
import { limited, clientIp } from '@/lib/rate-limit';

import { NextRequest, NextResponse } from 'next/server';
import { getBrand } from '@/lib/brand-server';
import { getProductByIdCached } from '@/lib/firestore-admin';

async function __GET(req: NextRequest) {
  if (limited(`wa:${clientIp(req)}`, 60, 60_000)) return NextResponse.json({ error: 'Too many requests. Please wait a moment and try again.' }, { status: 429 });
  const productId = new URL(req.url).searchParams.get('productId');
  if (!productId) return NextResponse.json({ error: 'productId required' }, { status: 400 });
  try {
    const SITE_CONFIG = await getBrand();
    const product = await getProductByIdCached(productId);
    if (!product) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const url = `${productLink(product.slug)}`;
    const fmtKWD = (n: number) => `KWD ${n.toFixed(3)}`;
    const msg = [`*${product.name}*`, ``, `${fmtKWD(product.price)}${product.comparePrice ? ` ~~${fmtKWD(product.comparePrice)}~~` : ''}`, `SKU: ${product.sku}`, product.brand ? `${product.brand}` : '', ``, `${url}`, ``, `${SITE_CONFIG.fullName}`].filter(Boolean).join('\n');
    const sp = new URL(req.url).searchParams;
    if (sp.get('bulk') === '1') {
      const qty = Math.min(Math.max(parseInt(sp.get('qty') || '0', 10) || 0, 0), 100000);
      const bulk = [`*${product.name}*`, ``, `Hello, I would like a quote for a *bulk order* of this item.`, `مرحباً، أرغب بعرض سعر لطلب بالجملة لهذا المنتج.`, ``,
        `${fmtKWD(product.price)} / unit`, `SKU: ${product.sku}`, product.brand ? `${product.brand}` : '', qty ? `Quantity wanted: ${qty}` : `Quantity wanted: ...`, ``, `${url}`].filter(l => l !== undefined).join('\n').replace(/\n{3,}/g, '\n\n');
      const num = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || SITE_CONFIG.whatsapp;
      return NextResponse.json({ whatsappUrl: `https://wa.me/${num}?text=${encodeURIComponent(bulk)}`, message: bulk });
    }
    const waNum = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || SITE_CONFIG.whatsapp;
    return NextResponse.json({ whatsappUrl: `https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`, message: msg });
  } catch (e) { return NextResponse.json({ error: 'Failed' }, { status: 500 }); }
}

export const GET = withLog('GET', '/api/whatsapp', __GET);
