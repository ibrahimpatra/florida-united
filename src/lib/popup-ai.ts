/**
 * "Describe the popup in plain words": the AI turns a sentence into the popup settings, the shop's own product list (no database read)
 * turns product words into real product / category ids, and sanitizePopup makes sure nothing invalid is stored.
 * The admin always sees the result in the form first and presses Create. The AI never publishes anything by itself.
 */
import { aiText, parseJsonLoose, aiConfigured } from './ai';
import { sanitizePopup, POPUP_TRIGGERS, POPUP_AUDIENCES, POPUP_FREQUENCIES, POPUP_PAGES, POPUP_LAYOUTS, POPUP_STYLES } from './popups';
import { tokens } from './recommend';

const norm = (s: any) => String(s || '').toLowerCase();

/** Products whose name, brand, tags or category contain the words of the query, best first. */
export function matchProducts(query: string, products: any[], inStockOnly = false): any[] {
  const q = tokens(query); if (!q.size) return [];
  return products
    .filter(p => p.isActive !== false && (!inStockOnly || Number(p.stock) > 0))
    .map(p => { const t = tokens(`${p.name} ${p.nameAr || ''} ${p.brand || ''} ${(p.tags || []).join(' ')} ${p.categoryName || ''}`); const hit = [...q].filter(w => t.has(w) || [...t].some(x => x.startsWith(w) || w.startsWith(x))).length; return { p, hit: hit / q.size, sold: Number(p.totalSold) || 0 }; })
    .filter(x => x.hit >= 0.5).sort((a, b) => b.hit - a.hit || b.sold - a.sold).map(x => x.p);
}

export interface PopupDraft { popup: any; notes: string[] }

/** Pure: AI answer + product list -> a popup draft and short notes telling the admin what was understood. */
export function buildPopupDraft(ai: any, products: any[]): PopupDraft {
  const notes: string[] = []; const o = { ...(ai || {}) };
  const target = String(o.targetQuery || '').trim(); const feat = String(o.featuredQuery || '').trim();
  o.productIds = []; o.categoryIds = []; o.featuredProductId = '';
  if (target) {
    const catHit = [...new Map(products.filter(p => p.categoryId && norm(p.categoryName).includes(norm(target)) ).map(p => [p.categoryId, p.categoryName])).entries()];
    if (catHit.length) { o.categoryIds = catHit.slice(0, 5).map(([id]) => id); notes.push(`Shows on product pages in: ${catHit.slice(0, 5).map(([, n]) => n).join(', ')}.`); }
    else {
      const hits = matchProducts(target, products).slice(0, 30);
      if (hits.length) { o.productIds = hits.map(p => p.id); notes.push(`Shows on the pages of ${hits.length} product(s) matching "${target}" (for example ${hits.slice(0, 3).map(p => p.name).join(', ')}).`); }
      else notes.push(`No product matched "${target}", so it will show on every product page. Pick products by hand if you want.`);
    }
    o.pages = ['product'];
  }
  if (feat) {
    const f = matchProducts(feat, products, true)[0];
    if (f) { o.featuredProductId = f.id; notes.push(`Shows the product "${f.name}" with an Add to cart button.`); if (!o.ctaLink && f.slug) o.ctaLink = `/shop/products/${f.slug}`; }
    else notes.push(`No in-stock product matched "${feat}", so no product is shown inside the popup.`);
  }
  const popup = sanitizePopup(o);
  const pg = popup.pages.length ? popup.pages.join(' + ') : 'every public page';
  notes.unshift(`Where: ${pg}. How often: ${popup.frequency === 'always' ? 'every time the page opens' : popup.frequency === 'once' ? 'once per visitor' : popup.frequency === 'daily' ? 'once a day' : 'once per visit'}. When: ${popup.trigger === 'delay' ? (popup.delaySeconds ? `after ${popup.delaySeconds}s` : 'straight away') : popup.trigger === 'scroll' ? `after ${popup.scrollPercent}% scroll` : 'when leaving'}.`);
  return { popup, notes };
}

const SYSTEM = (today: string) => `You turn a store admin's plain-language request into settings for a website popup. Reply with ONE JSON object only.
Keys:
- title (short headline, required), titleAr (Arabic headline), body (1 short sentence), bodyAr, ctaText (button text, 1-3 words), ctaTextAr, ctaLink ("/shop", "/cart", "/deals" or "" ), couponCode (only if the admin names one, uppercase, else "")
- layout: one of ${POPUP_LAYOUTS.join('|')}; style: one of ${POPUP_STYLES.join('|')}
- trigger: ${POPUP_TRIGGERS.join('|')} (delay = after delaySeconds; "straight away" = delay with delaySeconds 0); delaySeconds (0-120); scrollPercent (5-95)
- audience: ${POPUP_AUDIENCES.join('|')}; frequency: ${POPUP_FREQUENCIES.join('|')} ("every time", "each visit to the page" = always; "once" = once; "daily" = daily; "once per visit" = session)
- pages: array from ${POPUP_PAGES.join(', ')} (home = main page). Empty = every page.
- startsAt / endsAt: ISO dates or "" (today is ${today}, Kuwait time)
- priority: 0-999 (use 50 for urgent)
- targetQuery: words naming the PRODUCTS or CATEGORY whose product pages should show it (e.g. "mobile phones"), else ""
- featuredQuery: words naming ONE product to display inside the popup with an Add to cart button (e.g. "phone charger"), else ""
- name: short internal name
If the request says "with a similar/matching product like X", set featuredQuery to X and targetQuery to the product the popup appears on, and pages to ["product"].
Write headline and body in English and Arabic. Do not invent discounts or coupon codes that were not mentioned.`;

export async function draftPopup(text: string, products: any[]): Promise<PopupDraft> {
  if (!aiConfigured()) throw new Error('AI is not set up (no API key), so the popup box cannot read plain words yet. You can still fill the form by hand.');
  const clean = String(text || '').trim().slice(0, 600);
  if (clean.length < 5) throw new Error('Write a sentence about what the popup should do.');
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const { text: raw } = await aiText({ task: 'popup draft', system: SYSTEM(today), user: clean, json: true, job: 'live', fast: true, maxTokens: 900 });
  const ai = parseJsonLoose(raw);
  if (!ai || typeof ai !== 'object') throw new Error('The AI answer could not be read. Try again with a shorter sentence.');
  return buildPopupDraft(ai, products);
}
