import { defineConfig } from 'vite';

// Two builds:
//   npm run build        -> dist/, hashed asset files (what size-check measures)
//   npm run build:zip    -> dist-zip/index.html with everything inlined, then ../release/<Game>.zip: the store's upload
//                           format (RULE-STORE-PACKAGE). It opens from file://, so files in public/ cannot be part of it.
export default defineConfig(({ mode }) => {
  const zip = mode === 'zip';
  return {
    base: './',
    build: {
      target: 'es2022',                        // top-level await in main.js
      outDir: zip ? 'dist-zip' : 'dist',
      assetsInlineLimit: zip ? () => true : 0, // web: every asset stays a hashed file (cacheable, visible to size-check)
      cssCodeSplit: !zip,
      modulePreload: zip ? false : undefined,
      rollupOptions: zip ? { output: { inlineDynamicImports: true } } : undefined,
      reportCompressedSize: true,
      sourcemap: false,
    },
  };
});
