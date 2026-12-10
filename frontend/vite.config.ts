import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
// 版本保留式图册部署运行时（零依赖 ESM），为 dev / preview 提供
// /desk.html 钉版外壳、/releases/<v> 冻结产物、/__deploy/* 切换与故障注入。
// @ts-ignore - deploy/runtime.mjs 为纯 Node ESM 脚本，无类型声明
import { createAtlasConnectMiddleware } from './deploy/runtime.mjs'

const atlasMiddleware = createAtlasConnectMiddleware()

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    {
      name: 'atlas-versioned-deploy',
      configureServer(server) {
        server.middlewares.use(atlasMiddleware)
      },
      configurePreviewServer(server) {
        server.middlewares.use(atlasMiddleware)
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    open: false,
    strictPort: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    open: false,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    rollupOptions: { input: { app: 'index.html', desk: 'desk.html' } },
    sourcemap: false,
  },
})
