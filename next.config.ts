import type { NextConfig } from 'next';
import pkg from './package.json';

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // The tutor engine and plugins only run on the server.
  serverExternalPackages: ['@huggingface/transformers', 'onnxruntime-node', 'sharp'],
  // Fixed at build time, shown in the page corner and /api/status (lib/version.ts).
  env: {
    NEXT_PUBLIC_SAATHI_VERSION: pkg.version,
    NEXT_PUBLIC_SAATHI_COMMIT: process.env.SAATHI_COMMIT || '',
    NEXT_PUBLIC_SAATHI_BUILT: new Date().toISOString(),
  },
};

export default nextConfig;
