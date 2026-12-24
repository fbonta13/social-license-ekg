import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` -> normal build for Vercel.
// `npm run build:preview` -> one self-contained HTML file (demo data, fonts inlined) for sharing.
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'preview' ? [viteSingleFile()] : [])],
  build: mode === 'preview'
    ? { outDir: 'dist-preview', assetsInlineLimit: 100_000_000 }
    : { outDir: 'dist' },
}));
