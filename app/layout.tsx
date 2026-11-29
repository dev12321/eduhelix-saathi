import type { ReactNode } from 'react';
import './globals.css';

export const metadata = { title: 'Saathi' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="hi">
      <body>{children}</body>
    </html>
  );
}
