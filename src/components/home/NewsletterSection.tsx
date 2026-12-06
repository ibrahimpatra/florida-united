'use client';
import { useState } from 'react';
import { Mail, ArrowRight } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useLanguage } from '@/contexts/LanguageContext';

export function NewsletterSection() {
  const { t, lang } = useLanguage();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { toast.error(t('c1_home.nlBad')); return; }
    setLoading(true);
    try {
      const res = await fetch('/api/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim(), lang }) });
      if (!res.ok) throw new Error();
      toast.success(t('c1_home.nlOk')); setEmail('');
    } catch { toast.error(t('c1_home.nlErr')); }
    setLoading(false);
  };
  return (
    <section className="container-wide mt-4 mb-4 md:mt-5">
      <div className="lg-brand relative overflow-hidden rounded-3xl px-4 py-4 md:px-8 md:py-5">
        <span className="pointer-events-none absolute -end-10 -top-16 h-48 w-48 rounded-full bg-accent-400/40 blur-3xl" />
        <div className="relative flex flex-col items-start gap-3 md:flex-row md:items-center md:justify-between md:gap-8">
          <div className="flex items-center gap-3">
            <span className="lg-dark flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"><Mail className="h-5 w-5" /></span>
            <div><h2 className="text-base font-extrabold leading-tight md:text-xl font-display">{t('c1_home.nlTitle')}</h2><p className="text-xs text-white/80 md:text-sm">{t('c1_home.nlSub')}</p></div>
          </div>
          <form onSubmit={submit} className="flex w-full gap-2 md:max-w-md">
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={t('c1_home.nlPlaceholder')} required dir="ltr"
              className="min-w-0 flex-1 rounded-xl border border-white/40 bg-white/20 px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-white/70 focus:bg-white/30" />
            <button type="submit" disabled={loading} className="lg-btn flex items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-70">
              {loading ? <div className="h-4 w-4 animate-spin rounded-full border-2 border-brand-700 border-t-transparent" /> : <><span>{t('c1_home.nlBtn')}</span><ArrowRight className="h-4 w-4 rtl:rotate-180" /></>}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
