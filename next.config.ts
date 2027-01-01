import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  // Деплой на VPS: сборка в CI кладёт самодостаточный сервер в .next/standalone
  // (трассировка node_modules), systemd запускает `node server.js`. См. docs/DEPLOYMENT.md.
  // `public/` и `.next/static` Next в standalone НЕ копирует — это делает деплой-пайплайн.
  output: 'standalone',
  // On Windows the traced Sharp addon also needs its sibling libvips DLLs.
  ...(process.platform === 'win32' && {
    outputFileTracingIncludes: {
      '/*': [`./node_modules/@img/sharp-win32-${process.arch}/lib/libvips*.dll`],
    },
  }),
  outputFileTracingRoot: path.resolve(dirname),
  // QA-38. The public game iframe is served by the same origin as its parent.
  async headers() {
    const headers = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
    ]
    return [
      { source: '/:locale(ru|en|de)/:path*', headers },
      { source: '/games/:path*', headers },
      { source: '/api/leaderboard', headers },
    ]
  },
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
