import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        lock: path.resolve(__dirname, 'lock.html'),
        notice: path.resolve(__dirname, 'notice.html'),
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  test: {
    include: ['src/**/*.test.ts', 'electron/*.test.mjs', 'tests/unit/**/*.test.{js,ts,tsx}'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      all: true,
      include: ['src/**/*.{js,jsx,ts,tsx}', 'electron/**/*.{js,cjs,mjs,ts}'],
      exclude: ['**/*.test.*', '**/*.d.ts'],
      reporter: ['text', 'html', 'json-summary'],
      thresholds: { lines: 99.1 },
    },
  },
});
