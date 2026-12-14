import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  worker: { format: 'es' },
  plugins: [react()],
  define: { global: 'globalThis' },
  resolve: {
    alias: {
      buffer: 'buffer/',
    },
  },
  optimizeDeps: {
    include: ['buffer', 'music-metadata-browser'],
  },
});
