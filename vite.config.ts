import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './', // relative, so it also works under github.io/<repo>/
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt', // never reload someone mid-lesson
      workbox: { globPatterns: ['**/*.{js,css,html,png,webp,json}'] },
      manifest: {
        name: 'Study Pack', short_name: 'Study Pack',
        description: 'Pass study packs phone to phone with no internet.',
        start_url: './', scope: './', display: 'standalone',
        background_color: '#eaf0f6', theme_color: '#14213d',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['tests/*.test.ts'] },
});
