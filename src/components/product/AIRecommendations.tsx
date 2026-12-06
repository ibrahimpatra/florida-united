'use client';
// AI-powered product recommendations — like Amazon / Noon / Carrefour Kuwait
import { ProductTile } from './ProductTile';
import { useEffect, useState } from 'react';
import { Sparkles, Loader2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { Product, ProductRecommendation } from '@/types';

interface Props {
  productId: string;
  currentCategory: string;
  /** comma separated ids (the whole cart) instead of one product */
  ids?: string;
}

const REASON_KEYS: Record<string, string> = {
  compatible: 'r_compatible', frequently_bought_together: 'r_fbt', same_category: 'r_same', similar_specs: 'r_specs',
};

export function AIRecommendations({ productId, currentCategory, ids }: Props) {
  const { t } = useLanguage();
  const [recs, setRecs] = useState<ProductRecommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(false);
    fetch(`/api/recommendations?${ids ? `ids=${encodeURIComponent(ids)}` : `productId=${productId}`}&limit=8`)
      .then(r => r.json())
      .then(data => {
        if (data.recommendations) setRecs(data.recommendations);
        else setError(true);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [productId, ids]);

  if (loading) return (
    <div className="flex items-center justify-center py-6 gap-3 text-gray-400">
      <Loader2 className="w-5 h-5 animate-spin" />
      <span className="text-sm">{t('c1_rec.finding')}</span>
    </div>
  );

  if (error || recs.length === 0) return null;

  // Group by reason for display
  const compatibles = recs.filter(r => r.reason === 'compatible');
  const others = recs.filter(r => r.reason !== 'compatible');

  return (
    <section className="mt-16 space-y-10">
      {compatibles.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-5">
            <Sparkles className="w-5 h-5 text-brand-600" />
            <h2 className="text-xl font-bold text-gray-900">{t('c1_rec.compatTitle')}</h2>
          </div>
          <RecommendationGrid items={compatibles} />
        </div>
      )}

      {others.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-5">
            <Sparkles className="w-5 h-5 text-amber-500" />
            <h2 className="text-xl font-bold text-gray-900">{t('c1_rec.alsoTitle')}</h2>
          </div>
          <RecommendationGrid items={others} />
        </div>
      )}
    </section>
  );
}

function RecommendationGrid({ items }: { items: ProductRecommendation[] }) {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:gap-3 lg:grid-cols-5">
      {items.map(rec => <ProductTile key={rec.id} product={rec} note={t(`c1_rec.${REASON_KEYS[rec.reason ?? ''] || 'r_related'}`)} />)}
    </div>
  );
}
