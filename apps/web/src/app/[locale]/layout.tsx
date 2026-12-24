import '../globals.css';
import { brand, theme, themeCss } from '@freight/brand';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { notFound } from 'next/navigation';
import { AppProvider } from '@/lib/app';
import { Locale, locales } from '@/lib/i18n';
import { Toasts } from '@/ui';

// Only the letters a page needs are loaded: English pages do not wait for the Arabic file.
const latin = localFont({ src: '../../../../../packages/brand/fonts/alexandria-latin.woff2', weight: '100 900', variable: '--font-latin', declarations: [{ prop: 'unicode-range', value: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215' }] });
const arabic = localFont({ src: '../../../../../packages/brand/fonts/alexandria-arabic.woff2', weight: '100 900', variable: '--font-arabic', preload: false, declarations: [{ prop: 'unicode-range', value: 'U+0600-06FF,U+0750-077F,U+08A0-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FEFC' }] });

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };
export const generateStaticParams = () => locales.map((locale) => ({ locale }));
export const viewport: Viewport = { themeColor: theme.color.ground, viewportFit: 'cover' };
export async function generateMetadata({ params }: Props): Promise<Metadata> { const { locale } = await params; return { title: brand.name[locale === 'ar' ? 'ar' : 'en'] }; }
export default async function Layout({ children, params }: Props) {
  const { locale } = await params;
  if (!locales.includes(locale as Locale)) notFound();
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} className={`${latin.variable} ${arabic.variable}`} style={{ fontFamily: `var(--font-latin), var(--font-arabic), ${theme.font.fallback}` }}>
      <head><style dangerouslySetInnerHTML={{ __html: themeCss() }} /></head>
      <body><AppProvider locale={locale as Locale}>{children}<Toasts /></AppProvider></body>
    </html>);
}
