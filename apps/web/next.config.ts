import type { NextConfig } from 'next';
import { join } from 'node:path';
export default { reactStrictMode: true, poweredByHeader: false, outputFileTracingRoot: join(import.meta.dirname, '../..'), turbopack: { root: join(import.meta.dirname, '../..') }, devIndicators: false, agentRules: false, distDir: process.env.NEXT_DIST ?? '.next', env: { BRAND: process.env.BRAND ?? 'marhala' } } satisfies NextConfig;
