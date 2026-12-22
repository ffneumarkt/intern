import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import type { Plugin } from 'vite'
import { configDefaults, defineConfig } from 'vitest/config'

const outDir = resolve(import.meta.dirname, '../backend/ui/dist')

// The Go embed needs ui/dist to exist in a fresh clone, so the build restores the tracked .gitkeep.
const keepDist: Plugin = {
  name: 'keep-dist',
  closeBundle() {
    writeFileSync(resolve(outDir, '.gitkeep'), '')
  },
}

// The Swagger UI of the API docs (/api/docs, local only) goes next to dist, not into it, so the PWA does not
// precache 2 MB that no phone needs. The Go binary embeds backend/ui/docs.
const docsDir = resolve(import.meta.dirname, '../backend/ui/docs')
const swaggerUI: Plugin = {
  name: 'swagger-ui',
  closeBundle() {
    mkdirSync(docsDir, { recursive: true })
    for (const file of ['swagger-ui-bundle.js', 'swagger-ui.css']) {
      copyFileSync(resolve(import.meta.dirname, 'node_modules/swagger-ui-dist', file), resolve(docsDir, file))
    }
    writeFileSync(resolve(docsDir, '.gitkeep'), '')
  },
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'FF Intern',
        short_name: 'FF Intern',
        lang: 'de',
        start_url: '/',
        display: 'standalone',
        theme_color: '#F2F2F7',
        background_color: '#F2F2F7',
        icons: [
          { src: '/icons/intern-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/intern-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/intern-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/icons/intern-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        importScripts: ['push-sw.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/_\//, /^\/version$/],
        // The PDF template of the Beförderungspapier (pdf-lib is a JS chunk and is precached already) and the
        // barcode decoder's wasm, so scanning works offline.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest,pdf,woff2,wasm}'],
        runtimeCaching: [
          {
            // The settings of the Beförderungspapier: fresh when online, the last copy otherwise. The
            // short timeout keeps a bad connection from delaying the page.
            urlPattern: ({ url }) => url.pathname === '/api/collections/transport_document_settings/records',
            handler: 'NetworkFirst',
            options: { cacheName: 'transport-settings', networkTimeoutSeconds: 3 },
          },
        ],
      },
    }),
    keepDist,
    swaggerUI,
  ],
  resolve: { alias: { '@': resolve(import.meta.dirname, 'src') } },
  build: {
    outDir,
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8090',
      '/_': 'http://127.0.0.1:8090',
      '/version': 'http://127.0.0.1:8090',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: 'src/test/setup.ts',
    // Playwright runs e2e/ (npm run e2e).
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
})
