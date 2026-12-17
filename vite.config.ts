import { defineConfig } from 'vite';
export default defineConfig({
  clearScreen: false,
  base: './',
  server: { port: 5173, strictPort: true },
  build: { target: 'es2021', outDir: 'dist', emptyOutDir: true },
  test: { globals: true, environment: 'jsdom', include: ['tests/**/*.test.ts'] }
});
