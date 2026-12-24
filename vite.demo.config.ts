import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Small static build of the demo for hosting anywhere (Preact instead of React, no Supabase client).
const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
  resolve: {
    alias: [
      { find: /^react-dom\/client$/, replacement: 'preact/compat/client' },
      { find: /^react-dom$/, replacement: 'preact/compat' },
      { find: /^react\/jsx-runtime$/, replacement: 'preact/jsx-runtime' },
      { find: /^react$/, replacement: 'preact/compat' },
      { find: /^@supabase\/supabase-js$/, replacement: r('./src/stubs/supabase.ts') },
    ],
  },
  build: {
    outDir: 'dist-demo',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: r('./index-demo.html'),
      output: {
        manualChunks: (id) => (id.includes('node_modules/preact') ? 'vendor' : id.includes('src/data/demo') ? 'demo' : undefined),
      },
    },
  },
});
