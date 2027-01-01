import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
  },
  preview: {
    host: '127.0.0.1',
  },
  build: {
    target: 'es2020',
    sourcemap: false,
    // Keep assets as files (no large base64 data URIs) so CSP font-src stays strictly 'self'
    assetsInlineLimit: 0,
  },
});
