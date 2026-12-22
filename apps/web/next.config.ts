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
  async headers() {
    return [
      {
        // The API sets its own, stricter headers on uploaded files.
        source: '/((?!api/).*)',
        headers: [
          // Other sites must not be able to show these pages in a frame and trick staff into clicks.
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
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
