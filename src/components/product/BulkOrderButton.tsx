'use client';
import { useState } from 'react';
import { PackagePlus } from 'lucide-react';
import toast from 'react-hot-toast';
import { useStoreSettings } from '@/lib/useStoreSettings';
import { useLanguage } from '@/contexts/LanguageContext';
import { MAX_QTY_PER_ITEM } from '@/lib/limits';

/** "Contact for bulk order": opens WhatsApp with this product's details. Shown only when Admin > Settings turns it on. */
export function BulkOrderButton({ product, qty, atMax }: { product: { id: string }; qty: number; atMax: boolean }) {
  const { bulkOrderEnabled } = useStoreSettings();
  const { isArabic: ar } = useLanguage();
  const [busy, setBusy] = useState(false);
  if (!bulkOrderEnabled) return null;
  const go = async () => {
    if (busy) return; setBusy(true);
    try {
      const r = await fetch(`/api/whatsapp?productId=${encodeURIComponent(product.id)}&bulk=1&qty=${atMax ? MAX_QTY_PER_ITEM * 2 : 0}`);
      const d = await r.json();
      if (d.whatsappUrl) window.open(d.whatsappUrl, '_blank', 'noopener'); else toast.error(ar ? 'تعذر فتح واتساب' : 'Could not open WhatsApp');
    } catch { toast.error(ar ? 'تعذر فتح واتساب' : 'Could not open WhatsApp'); }
    setBusy(false);
  };
  return (
    <button type="button" onClick={go} disabled={busy}
      className={`mt-3 w-full flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-bold transition active:scale-[0.98] ${atMax ? 'border-emerald-400 bg-emerald-50 text-emerald-800' : 'border-gray-200 bg-white text-gray-700 hover:border-emerald-300'}`}>
      <PackagePlus className="w-5 h-5" />
      <span>{ar ? 'تواصل للطلب بالجملة' : 'Contact for bulk order'}</span>
      <span className="text-xs font-medium opacity-70">{atMax ? (ar ? `(الحد ${MAX_QTY_PER_ITEM} للقطعة)` : `(max ${MAX_QTY_PER_ITEM} online)`) : (ar ? '(واتساب)' : '(WhatsApp)')}</span>
    </button>
  );
}
