import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { paths, verifyEmailPath } from './src/app/paths.ts';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'workspace-entry-pages',
      // Static hosting must serve the app even before the client router starts.
      writeBundle({ dir }) {
        if (!dir) return;
        for (const path of [...Object.values(paths), verifyEmailPath]) {
          const folder = join(dir, path);
          mkdirSync(folder, { recursive: true });
          copyFileSync(join(dir, 'index.html'), join(folder, 'index.html'));
        }
      },
    },
  ],
  server: {
    host: 'localhost',
    port: 4200,
    strictPort: true,
    proxy: { '/api': process.env.STAYBOOK_API_TARGET || 'http://127.0.0.1:3000' },
  },
});
