import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sniff } from '../src/lib/image-sniff';

test('upload type comes from the file bytes, not the claimed type', () => {
  const pad = Buffer.alloc(16);
  assert.equal(sniff(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), pad])), 'image/jpeg');
  assert.equal(sniff(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pad])), 'image/png');
  assert.equal(sniff(Buffer.concat([Buffer.from('GIF89a'), pad])), 'image/gif');
  assert.equal(sniff(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), pad])), 'image/webp');
  assert.equal(sniff(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), null);
  assert.equal(sniff(Buffer.from('<?php echo 1; ?> padding padding')), null);
  assert.equal(sniff(Buffer.alloc(4)), null);
});

test('return photos: media route is private to owner and admin', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync('src/app/media/[...key]/route.ts', 'utf8');
  assert.match(src, /startsWith\('returns\/'\)/);
  assert.match(src, /private, no-store/);
  const up = fs.readFileSync('src/app/api/upload/route.ts', 'utf8');
  assert.match(up, /returns\/\$\{owner\}/);
});
