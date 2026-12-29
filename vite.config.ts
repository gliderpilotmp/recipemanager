import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Die App darf nur mit sich selbst und, auf Knopfdruck, mit der Claude-API sprechen.
const csp: Plugin = {
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta', injectTo: 'head-prepend',
    attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: https://api.anthropic.com; object-src 'none'; base-uri 'none'; form-action 'none'",
    },
  }],
};

export default defineConfig({
  server: { proxy: { '/api': 'http://localhost:8080' } },
  base: './',
  plugins: [
    react(),
    csp,
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Rezepte', short_name: 'Rezepte', lang: 'de',
        description: 'Rezepte sammeln, vom Foto einlesen und gemeinsam einkaufen',
        display: 'standalone', background_color: '#EEF3EC', theme_color: '#EEF3EC',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['ocr/**'],
        cleanupOutdatedCaches: true,
        // Die Texterkennung ist groß und kommt erst beim ersten Foto aufs Gerät, danach geht sie offline.
        runtimeCaching: [{ urlPattern: /\/ocr\//, handler: 'CacheFirst', options: { cacheName: 'ocr-7.0.0' } }],
      },
    }),
  ],
});
