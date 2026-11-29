import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Saathi',
    short_name: 'Saathi',
    description: 'Voice-first tutor for Class 6-8 students',
    start_url: '/',
    display: 'standalone',
    background_color: '#FAFCF8',
    theme_color: '#FAFCF8',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
