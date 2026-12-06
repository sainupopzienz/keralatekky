import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

const api = { '/api': { target: process.env.API_PROXY || 'http://127.0.0.1:8765', changeOrigin: false } };

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  server: { proxy: api },
  preview: { proxy: api },
  build: { target: 'es2020', chunkSizeWarningLimit: 600 },
});
