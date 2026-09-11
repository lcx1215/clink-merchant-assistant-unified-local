import { defineConfig } from '@vben/vite-config';

export default defineConfig(async (configEnv) => {
  const isProduction = configEnv?.mode === 'production';
  return {
    application: {},
    vite: {
      build: {
        // https://article.juejin.cn/post/7160581239970201608
        emptyOutDir: true,
        // 改为项目根目录 dist 打包
        outDir: '../../dist',
      },
      esbuild: {
        drop: isProduction ? (['console', 'debugger'] as const) : undefined,
      },
      server: {
        proxy: {
          '/platform/customer-support-agent': {
            changeOrigin: true,
            target: process.env.VITE_CLINK_ASSISTANT_DEV_BACKEND_URL || 'http://127.0.0.1:19950',
          },
          '/prod-api/customer-support-agent': {
            changeOrigin: true,
            target: process.env.VITE_CLINK_ASSISTANT_DEV_BACKEND_URL || 'http://127.0.0.1:19950',
            ws: true,
          },
          '/prod-api': {
            changeOrigin: true,
            target: process.env.VITE_CLINK_ASSISTANT_DEV_BACKEND_URL || 'http://127.0.0.1:19950',
            ws: true,
          },
        },
      },
    },
  };
}) as any;
