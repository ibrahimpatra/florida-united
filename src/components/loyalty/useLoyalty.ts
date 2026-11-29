'use client';
import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';

export interface LoyaltyInfo {
  enabled: boolean; settings?: any; points?: number; valueKwd?: number; tier?: { name: string; nameAr?: string; bonusPct: number } | null;
  next?: { name: string; nameAr?: string; minSpent: number } | null; history?: any[]; joined?: boolean; pending?: { total: number; rows: { orderId: string; orderNumber: string; points: number; releaseAt: string | null; onHold: boolean }[] };
}
// Several components on one page (card, checkout box, plan) ask for the same thing: share one request for 30 seconds. `reload` always asks again.
const shared = new Map<string, { at: number; p: Promise<any> }>();
function getShared(url: string, force: boolean) {
  const hit = shared.get(url);
  if (!force && hit && Date.now() - hit.at < 30_000) return hit.p;
  const p = fetch(url, { cache: 'no-store' }).then(r => r.json());
  shared.set(url, { at: Date.now(), p }); p.catch(() => shared.delete(url));
  return p;
}
/** The signed-in customer's loyalty status (null while loading or when the programme is off). */
export function useLoyalty(): LoyaltyInfo | null { return useLoyaltyState().info; }
export function useLoyaltyState(withHistory = false) {
  const { status } = useSession();
  const [info, setInfo] = useState<LoyaltyInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (status === 'loading') return;
    setLoading(true);
    getShared(withHistory ? '/api/loyalty?history=1' : '/api/loyalty', tick > 0).then(d => setInfo(d?.enabled ? d : null)).catch(() => setInfo(null)).finally(() => setLoading(false));
  }, [status, tick, withHistory]);
  return { info, loading, reload: () => setTick(x => x + 1) };
}
