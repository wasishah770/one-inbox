import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NextConfig } from 'next';

// Local development shares the repository-root .env.local with the API.
// On Vercel, environment variables come from the project settings instead.
const rootEnvFile = resolve(import.meta.dirname, '../../.env.local');
if (process.env.VERCEL === undefined && existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

const apiOrigin = process.env.API_ORIGIN;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The browser only talks to the web origin; /api/* is proxied to the NestJS API,
  // so cookies stay first-party and the API needs no public CORS configuration.
  async rewrites() {
    if (apiOrigin === undefined || apiOrigin === '') {
      return [];
    }
    return [{ source: '/api/:path*', destination: `${apiOrigin}/:path*` }];
  },
};

export default nextConfig;
