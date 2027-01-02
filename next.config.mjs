import createNextIntlPlugin from 'next-intl/plugin'
import { PHASE_PRODUCTION_BUILD } from 'next/constants.js'
import { assertNotProduction } from './lib/ops/production-guard.mjs'

const withNextIntl = createNextIntlPlugin('./i18n/request.ts')

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Self-contained server for cPanel (Passenger) hosting.
  output: 'standalone',
  // No server-side image optimiser: Next 14's has critical advisories and the
  // self-hosted build ships without sharp.
  images: { unoptimized: true },
  transpilePackages: ['@base-ui/react', 'tailwind-merge'],
  // Every admin (and dashboard) page is dynamically rendered because it reads
  // the session cookie — but Next 14.2's Client Router Cache still holds a
  // stale copy for 30s after a soft navigation by default. This app deals in
  // live operational data (pending withdrawals, disputes, notifications), so
  // dynamic routes must always be refetched on navigation instead.
  experimental: {
    staleTimes: {
      dynamic: 0,
    },
  },
}

// Next has already loaded the .env files by now, so this sees the URL the build
// would really use.
export default function config(phase) {
  if (phase === PHASE_PRODUCTION_BUILD) assertNotProduction('build')
  return withNextIntl(nextConfig)
}
