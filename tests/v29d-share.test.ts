import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { loadOriginal, toShareJpeg, SHARE_MAX_BYTES } from '../src/lib/share-image';

test('a data: picture is read, and any size becomes a 1200x630 JPEG under the WhatsApp limit', async () => {
  const noise = Buffer.alloc(2000 * 1500 * 3); for (let i = 0; i < noise.length; i++) noise[i] = (i * 2654435761) >>> 24;   // incompressible, worst case
  const png = await sharp(noise, { raw: { width: 2000, height: 1500, channels: 3 } }).png().toBuffer();
  const src = 'data:image/png;base64,' + png.toString('base64');
  const buf = await loadOriginal(src); assert.ok(buf && buf.length === png.length);
  const jpg = await toShareJpeg(buf!);
  const meta = await sharp(jpg).metadata();
  assert.equal(meta.format, 'jpeg'); assert.equal(meta.width, 1200); assert.equal(meta.height, 630);
  assert.ok(jpg.length <= SHARE_MAX_BYTES, `size ${jpg.length}`);
});

test('a WebP picture (what uploads are stored as) comes out as JPEG', async () => {
  const webp = await sharp({ create: { width: 800, height: 800, channels: 3, background: '#3a7' } }).webp().toBuffer();
  const jpg = await toShareJpeg(webp);
  assert.equal((await sharp(jpg).metadata()).format, 'jpeg');
});

test('empty or unknown sources give nothing instead of throwing', async () => {
  assert.equal(await loadOriginal(''), null);
  assert.equal(await loadOriginal('ftp://x/y.png'), null);
});
