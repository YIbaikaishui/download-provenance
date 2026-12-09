import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const fromHere = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: 'src',
  publicDir: fromHere('./public'),
  build: {
    outDir: fromHere('./dist'),
    emptyOutDir: true,
    target: 'chrome110',
    rollupOptions: {
      input: {
        popup: fromHere('./src/popup/index.html'),
        records: fromHere('./src/records.html'),
        background: fromHere('./src/background/index.ts'),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
