/**
 * Built-in home page tiles. They always work (each links to a real page) and ship with a drawn picture, so a new store looks finished
 * before anyone has added anything. Admin > Promo tiles can hide any of them; tiles the admin adds show first.
 */
export interface DefaultTile { key: string; t: string; b: string; link: string; image: string; color: string }

export const DEFAULT_TILES: DefaultTile[] = [
  { key: 'tools',      t: 'c5_home.d1', b: 'c5_home.d1b', link: '/shop/hardware',   image: '/home/tools.svg',      color: '#b45309' },
  { key: 'electrical', t: 'c5_home.d2', b: 'c5_home.d2b', link: '/shop/electrical', image: '/home/electrical.svg', color: '#1e1b4b' },
  { key: 'safety',     t: 'c5_home.d3', b: 'c5_home.d3b', link: '/shop/safety',     image: '/home/safety.svg',     color: '#14532d' },
  { key: 'plumbing',   t: 'c5_home.d4', b: 'c5_home.d4b', link: '/search?q=plumbing', image: '/home/plumbing.svg', color: '#0c4a6e' },
  { key: 'paint',      t: 'c5_home.d5', b: 'c5_home.d5b', link: '/search?q=paint',  image: '/home/paint.svg',      color: '#7e22ce' },
  { key: 'lighting',   t: 'c5_home.d6', b: 'c5_home.d6b', link: '/search?q=light',  image: '/home/lighting.svg',   color: '#312e81' },
];

/** Settings value -> clean list of hidden keys (unknown keys dropped). */
export function cleanHiddenDefaults(v: unknown): string[] {
  const known = new Set(DEFAULT_TILES.map(d => d.key));
  return Array.isArray(v) ? Array.from(new Set(v.map(x => String(x)).filter(x => known.has(x)))) : [];
}
