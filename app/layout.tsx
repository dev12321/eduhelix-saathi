import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Saathi',
  description: 'Saathi: a voice-first tutor for Class 6-8 students. Ask maths and science doubts aloud in Hindi, English or both.',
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
    <html lang="hi">
      <head>
        {/* Loaded by the browser, not at build time, so `docker build` never depends on Google Fonts. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@400;600;700&family=Kalam:wght@400&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
