import { defineConfig } from 'vite';

// The store's upload format (gdd/10): ONE self-contained index.html that runs when opened straight from a zip / file://.
//   npx vite build -c vite.zip.config.js && node scripts/singlefile.mjs
// The normal build (vite.config.js -> dist/, hashed files) stays the one size-check measures.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',                          // top-level await in main.js
    outDir: 'dist-zip',
    assetsInlineLimit: 100 * 1024 * 1024,      // inline everything
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
    sourcemap: false,
  },
});
