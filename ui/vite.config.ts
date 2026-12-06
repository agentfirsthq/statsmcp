import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': resolve(import.meta.dirname, './src') } },
  // `pnpm dev` at the repo root runs the Worker on 8787.
  server: { proxy: { '/api': 'http://localhost:8787' } },
});
