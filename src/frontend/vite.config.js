import { defineConfig, loadEnv } from 'vite';
import { resolve } from 'node:path';

// dfx writes canister IDs to ../../.env (see output_env_file in dfx.json)
// and also exports them to the build process.
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, resolve(__dirname, '../..'), ''), ...process.env };
  return {
    define: {
      __BACKEND_CANISTER_ID__: JSON.stringify(env.CANISTER_ID_BACKEND ?? ''),
      __DFX_NETWORK__: JSON.stringify(env.DFX_NETWORK ?? 'local'),
    },
    build: {
      emptyOutDir: true,
      rollupOptions: {
        input: {
          main: resolve(__dirname, 'index.html'),
          live: resolve(__dirname, 'live.html'),
          admin: resolve(__dirname, 'admin.html'),
        },
      },
    },
    server: {
      proxy: { '/api': { target: env.REPLICA_URL ?? 'http://127.0.0.1:4943', changeOrigin: true } },
    },
  };
});
