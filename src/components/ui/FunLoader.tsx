'use client';
import { useEffect, useState } from 'react';
import { funnyLine, FUNNY } from '@/lib/funny';

/** Glass-style loader: a soft spinning ring with a friendly line that changes every 2.5 s. `label` is the plain task name (e.g. "Placing your order"). */
export function FunLoader({ label, compact }: { label?: string; compact?: boolean }) {
  const [i, setI] = useState(0); const [lang, setLang] = useState<'en' | 'ar'>('en');
  useEffect(() => {
    setLang(document.documentElement.lang === 'ar' ? 'ar' : 'en'); setI(Math.floor(Math.random() * FUNNY.en.length));
    const t = setInterval(() => setI(x => x + 1), 2500); return () => clearInterval(t);
  }, []);
  return (
    <div className="flex flex-col items-center gap-3 text-center" role="status" aria-live="polite">
      <span className={`relative inline-block ${compact ? 'w-8 h-8' : 'w-12 h-12'}`}>
        <span className="absolute inset-0 rounded-full border-4 border-brand-200/70" />
        <span className="absolute inset-0 rounded-full border-4 border-transparent border-t-brand-600 animate-spin" />
      </span>
      {label && <p className="text-sm font-bold text-gray-800">{label}</p>}
      <p className="text-xs text-gray-500 min-h-[1rem]">{funnyLine(lang, i)}</p>
    </div>
  );
}
