import { defineConfig, loadEnv } from 'vite'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// 本機設定和後端共用 repo 根目錄的 .env（範本 .env.example）；同名環境變數優先。
// 和 build.outDir 一樣以 frontend/ 為基準（npm scripts 都在這裡跑）。
const repoRoot = '..'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repoRoot, ['PORT', 'VITE_PORT'])
  const backendPort = Number(env.PORT || 8080)
  const devPort = Number(env.VITE_PORT || 5173)
  if (devPort === backendPort) {
    throw new Error(`VITE_PORT (${devPort}) must differ from the backend PORT (${backendPort})`)
  }
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': path.resolve(__dirname, './src') },
    },
    build: {
      outDir: '../backend/src/main/resources/static',
      emptyOutDir: true,
      // 整個系統在區網內用，主程式一包約 330 kB（gzip）；列印頁與管理頁已另外切檔
      chunkSizeWarningLimit: 1200,
    },
    server: {
      port: devPort,
      proxy: {
        '/api': `http://127.0.0.1:${backendPort}`,
      },
    },
    test: {
      environment: 'node',
      setupFiles: ['./src/testing/setup.ts'],
      exclude: ['e2e/**', 'node_modules/**'],
    },
  }
})
