import { altLinks, siteUrl } from '@/lib/seo';
import { JsonLd, organization } from '@/components/seo/JsonLd';
import { getBrand } from '@/lib/brand-server';
import type { Metadata } from 'next';
import { Header } from '@/components/layout/Header';
import { Footer } from '@/components/layout/Footer';
import { HomeTop } from '@/components/home/HomeTop';
import { CategoryRail } from '@/components/home/CategoryRail';
import { CategoryShowcase } from '@/components/home/CategoryShowcase';
import { ProductRail } from '@/components/home/ProductRail';
import { FlashDealsSection } from '@/components/home/FlashDealsSection';
import { BrandsSection } from '@/components/home/BrandsSection';
import { TrustBadges } from '@/components/home/TrustBadges';
import { PromoTiles } from '@/components/home/PromoTiles';
import { RecentlyViewed } from '@/components/product/RecentlyViewed';
import { getHomeBrands } from '@/lib/brands';
import { NewsletterSection } from '@/components/home/NewsletterSection';
import { AnnouncementBar } from '@/components/layout/AnnouncementBar';

export async function generateMetadata(): Promise<Metadata> {
  const b = await getBrand();
  return {
    title: { absolute: `${b.name} | Hardware & Electrical Supplies in Kuwait` },
    description: "Shop Kuwait's best selection of hardware, electrical supplies, safety equipment and more. Free shipping on qualifying orders.",
    alternates: altLinks('/'),
  };
}

export const revalidate = 300;

export default async function HomePage() {
  const SITE_CONFIG = await getBrand();
  const brands = await getHomeBrands(12).catch(() => []);
  return (
    <>
      <AnnouncementBar/>
      <Header/>
      <main className="pb-2">
        <HomeTop/>
        <TrustBadges/>
        <CategoryRail/>
        <FlashDealsSection/>
        <ProductRail titleKey="dealsDay" subKey="dealsDaySub" href="/deals" query="sale=true" limit={12} tone="warm"/>
        <PromoTiles/>
        <ProductRail titleKey="topPicks" subKey="topPicksSub" href="/shop?featured=true" query="featured=true" limit={12} layout="grid"/>
        <CategoryShowcase count={2}/>
        <ProductRail titleKey="justIn" subKey="justInSub" href="/shop?new=true" query="new=true" limit={12} lazy/>
        <div className="container-wide"><RecentlyViewed/></div>
        <BrandsSection brands={brands}/>
        <NewsletterSection/>
      </main>
      <Footer/>
      <JsonLd data={[
        organization(SITE_CONFIG, siteUrl()),
        { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_CONFIG.fullName, url: siteUrl(),
          potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: `${siteUrl()}/search?q={search_term_string}` }, 'query-input': 'required name=search_term_string' } },
      ]} />
    </>
  );
}
