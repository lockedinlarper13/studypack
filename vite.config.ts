import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { before } from './src/before.ts';
import { en } from './src/text/en.ts';
import { LANGUAGES } from './src/text/words.ts';

// Puts src/before.ts inside the page: it asks for the student's language early, and says so if the app does not arrive.
const beforeTheApp: Plugin = {
  name: 'before-the-app',
  transformIndexHtml: { order: 'post', async handler(html, { bundle }) {
    const files = Object.fromEntries(Object.values(bundle ?? {}).filter((f) => f.type === 'chunk' && /^[a-z]{2}$/.test(f.name)).map((f) => [(f as { name: string }).name, `./${f.fileName}`]));
    const words = Object.fromEntries(await Promise.all(LANGUAGES.map(async ({ code, load }) => {
      const t = { ...en, ...(await load?.())?.default };
      return [code, { slow: t['start.slow'], failed: t['start.failed'], again: t['offline.again'] }];
    })));
    return html.replace('<meta charset="utf-8">', (first) => `${first}<script>(${before})(${JSON.stringify(files)},${JSON.stringify(words)})</script>`);
  } },
};

// Puts the styles inside the page, so the first thing on the screen does not wait for one more file.
const stylesInPage: Plugin = {
  name: 'styles-in-page',
  transformIndexHtml: { order: 'post', handler: (html, { bundle }) => html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)">/g, (link, name: string) => {
    const file = bundle?.[name]; if (file?.type !== 'asset') return link;
    delete bundle![name];
    return `<style>${String(file.source).replace(/url\(\.\//g, 'url(./assets/')}</style>`; // a picture's address now starts from the page
  }) },
};

export default defineConfig({
  base: './', // relative, so it also works under github.io/<repo>/
  plugins: [
    react(),
    beforeTheApp,
    stylesInPage,
    VitePWA({
      registerType: 'prompt', // never reload someone mid-lesson
      // clientsClaim: the page that is open on the first visit gets its files from the phone too, so "Works offline" is true at once
      workbox: {
        // inlineWorkboxRuntime: sw.js in one piece. In two, a lost connection between them left an app that said "Works offline" and never opened offline again
        clientsClaim: true, inlineWorkboxRuntime: true, globPatterns: ['**/*.{js,css,html,png,webp,json}'],
        // The files are saved one at a time. Small ones first, because then their waiting is hidden behind the tiger picture the page itself is still getting.
        manifestTransforms: [(files) => ({ manifest: files.sort((a, b) => a.size - b.size) })],
      },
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
  // A language's words and its first pack are always needed together, so they are one file: a slow phone waits once, not twice.
  // English is in the main script.
  build: { cssCodeSplit: false, rolldownOptions: { output: { codeSplitting: { groups: [{ debugName: 'languages', name: (id) => /\/(?:src\/text|content)\/(?!en\b)([a-z]{2})(?:\.ts|\/percentages\.json)$/.exec(id)?.[1] ?? null }] } } } },
  test: { include: ['tests/*.test.ts'], testTimeout: 30_000 }, // a few tests make thousands of packs, which is slow on a busy or old computer
});
