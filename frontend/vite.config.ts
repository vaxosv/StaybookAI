import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: 'localhost',
    port: 4200,
    strictPort: true,
    proxy: { '/api': process.env.STAYBOOK_API_TARGET || 'http://127.0.0.1:3000' },
  },
});
