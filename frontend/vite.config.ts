import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '');
  const frontendPort = Number(env.FRONTEND_PORT ?? 5173);
  const backendUrl =
    env.BACKEND_URL?.replace(/\/$/, '') ??
    env.VITE_API_PROXY_TARGET?.replace(/\/$/, '') ??
    'http://127.0.0.1:3001';

  return {
    root: __dirname,
    plugins: [react()],
    resolve: {
      alias: {
        '@': resolve(__dirname, './src'),
        '@components': resolve(__dirname, './src/components'),
        '@hooks': resolve(__dirname, './src/hooks'),
        '@services': resolve(__dirname, './src/services'),
        '@utils': resolve(__dirname, './src/utils'),
      },
    },
    server: {
      port: frontendPort,
      strictPort: true,
      host: true,
      proxy: {
        '/api': {
          target: backendUrl,
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: '../dist/frontend',
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom'],
            charts: ['recharts'],
            virtuoso: ['react-virtuoso'],
          },
        },
      },
    },
  };
});
