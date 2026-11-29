import type { Metadata } from 'next';
import { ParentView } from '@/components/parent/parent-view';

export const metadata: Metadata = { title: 'Saathi for parents & teachers' };

export default function ParentPage() {
  return <ParentView />;
}
