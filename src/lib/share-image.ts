import sharp from 'sharp';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { r2Enabled, r2Client } from '@/lib/r2';
import { siteBase } from '@/lib/site-url';

/**
 * Link-preview picture for WhatsApp, Facebook, X, iMessage, Telegram.
 * Chat apps do not reliably show WebP, need an https address, and WhatsApp drops pictures over about 300 KB, so every picture is turned into
 * a 1200x630 JPEG (white background, nothing cropped) and the quality is lowered until it is small enough.
 */
export const SHARE_MAX_BYTES = 280 * 1024;

/** Reads the first picture from wherever it lives: our R2 bucket (/media/..), any other path on this site, an https/http address, or a data: URL. */
export async function loadOriginal(src: string): Promise<Buffer | null> {
  const s = String(src || '').trim();
  if (!s) return null;
  const data = s.match(/^data:image\/[a-z0-9.+-]+;base64,(.+)$/i);
  if (data) return Buffer.from(data[1], 'base64');
  const m = s.match(/^\/media\/(.+)$/);
  if (m && r2Enabled()) {
    const out = await r2Client().send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET!, Key: decodeURIComponent(m[1]) }));
    return out.Body ? Buffer.from(await (out.Body as any).transformToByteArray()) : null;
  }
  const url = s.startsWith('//') ? `https:${s}` : s.startsWith('/') ? `${siteBase()}${s}` : s;
  if (/^https?:\/\//i.test(url)) {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'follow' });
    return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  }
  return null;
}

export async function toShareJpeg(buf: Buffer): Promise<Buffer> {
  let out: Buffer = Buffer.alloc(0);
  for (const q of [82, 72, 62, 52, 42]) {
    out = await sharp(buf, { failOn: 'none', limitInputPixels: 80_000_000 }).rotate()
      .resize(1200, 630, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' })
      .jpeg({ quality: q, mozjpeg: true }).toBuffer();
    if (out.length <= SHARE_MAX_BYTES) break;
  }
  return out;
}

/** The shop logo as a preview picture, used when a product's own picture cannot be read, so the link never shares as a bare text box. */
export async function logoShareJpeg(): Promise<Buffer | null> {
  try { const b = await loadOriginal('/icon-512.png'); return b ? await toShareJpeg(b) : null; } catch { return null; }
}
