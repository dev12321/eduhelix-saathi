import type { Metadata } from 'next';
import { LibraryView } from '@/components/library/library-view';

export const metadata: Metadata = { title: 'Saathi simulation library' };

export default function LibraryPage() {
  return <LibraryView />;
}
