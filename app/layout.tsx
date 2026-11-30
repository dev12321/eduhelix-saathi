import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { BASE_FONT_HREF, earlyLangScript } from '@/lib/client/i18n';
import { DEFAULT_LANG, LANGUAGES } from '@/lib/lang/registry';
import { earlyThemeScript } from '@/lib/client/theme';
import { versionInfo } from '@/lib/version';

export const metadata: Metadata = {
  title: 'Saathi',
  description: 'Saathi: a voice-first tutor for Class 6-8 students. Ask maths and science doubts aloud in Hinglish, English or your own Indian language.',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FAFCF8' },
    { media: '(prefers-color-scheme: dark)', color: '#1F2D27' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The saved language is applied before first paint by the inline script, so lang may differ on the client.
    <html lang={LANGUAGES[DEFAULT_LANG].htmlLang} suppressHydrationWarning>
      <head>
        {/* Fonts load in the browser, not at build time (no next/font), so `docker build` never needs the network.
            Baloo 2 + Kalam cover Latin and Devanagari; other scripts' Baloo families are added at runtime. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href={BASE_FONT_HREF} />
        <script dangerouslySetInnerHTML={{ __html: earlyLangScript() }} />
        <script dangerouslySetInnerHTML={{ __html: earlyThemeScript() }} />
      </head>
      <body>
        {children}
        {/* The build, so a new deploy is easy to confirm. */}
        <div className="build-version" lang="en" aria-hidden="true">{versionInfo().label}</div>
      </body>
    </html>
  );
}
