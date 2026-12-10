import { defineConfig, devices } from '@playwright/test'

/**
 * 端對端冒煙測試：跑在一套另外起的測試環境（不是正式資料庫），網址用 E2E_BASE_URL 指定，
 * 例如 docker compose 起在 47190 的後端（含 build 好的前端），或 npm run dev 的 Vite。
 * 帳密用 E2E_USER / E2E_PASSWORD（預設 admin / admin123）。測試會真的開單、建戶，只能對測試資料庫跑。
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:47190',
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } }, grep: /@mobile/ },
    { name: 'iphone', use: { ...devices['iPhone 13'] }, grep: /@iphone/ },
  ],
})
