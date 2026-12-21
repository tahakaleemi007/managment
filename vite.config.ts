import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
import { defineConfig as defineVitestConfig } from 'vitest/config';

const basePath = process.env.VITE_BASE_PATH || '/';
const siteUrl = (process.env.VITE_SITE_URL || 'https://barcodestudio.app').replace(/\/+$/, '');

function domainSeoPlugin(): Plugin {
  return {
    name: 'barcode-studio-domain-seo',
    transformIndexHtml(html) {
      return html.replace(/__SITE_URL__/g, siteUrl);
    },
    generateBundle() {
      const routes = [
        '/',
        '/download',
        '/products',
        '/inventory',
        '/reports',
        '/generator',
        '/history',
        '/settings',
        '/privacy',
        '/terms',
      ];
      const sitemapXml =
        '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        routes.map((route) => `  <url>\n    <loc>${siteUrl}${route}</loc>\n  </url>`).join('\n') +
        '\n</urlset>\n';
      const robotsTxt = `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`;

      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemapXml });
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robotsTxt });
    },
  };
}

export default defineVitestConfig({
  base: basePath,
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
    },
  },
  plugins: [
    domainSeoPlugin(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'favicon-16x16.png',
        'favicon-32x32.png',
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
      ],
      manifest: {
        name: 'Barcode Studio',
        short_name: 'Barcode Studio',
        description: 'Fast offline scanner and generator for QR codes and 1D barcodes.',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: basePath,
        scope: basePath,
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
});
