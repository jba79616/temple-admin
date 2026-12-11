import { expect, test } from '@playwright/test'
import { login } from './helpers'

test.beforeEach(async ({ page }) => { await login(page) })

test('print hub opens the application form and lantern cards in a new tab', async ({ page, context }) => {
  await page.goto('/print')
  await expect(page.getByRole('heading', { name: '列印' })).toBeVisible()

  const [form] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: '八卦轉運斗（該年有安八卦斗的戶）' }).click()])
  await form.waitForLoadState()
  await expect(form.locator('.sheet').first()).toBeVisible()
  await expect(form.getByRole('button', { name: '列印' })).toBeVisible()
  await expect(form.getByRole('button', { name: '下載 PDF' })).toBeVisible()
  expect(await form.locator('.sheet').count()).toBeGreaterThan(10)
  await form.close()
})

test('household cards print page shows A4 sheets and the server PDF download works', async ({ page }) => {
  const year = 2026
  await page.goto(`/print/cards?householdId=1439&year=${year}`)
  await expect(page.locator('.sheet').first()).toBeVisible()
  await expect(page.getByText(/安燈卡/).first()).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '下載 PDF' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^安燈卡 .*\.pdf$/)
})

test('on Android, 下載 PDF really downloads the file from the tap, with the Chinese name, and says it is being made @mobile', async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile || browserName !== 'chromium', 'Android 專用')
  await page.goto('/print/cards?householdId=1439&year=2026')
  await expect(page.locator('.sheet').first()).toBeVisible()
  const button = page.getByRole('button', { name: '下載 PDF' })
  // 伺服器轉檔有時很快，先讓回應晚 2 秒，才看得到「正在產生」那段
  await page.route('**/api/print/pdf?**', async (route) => { await new Promise((r) => setTimeout(r, 2000)); await route.continue() })
  const downloading = page.waitForEvent('download')
  await button.click()
  // 伺服器轉檔要幾秒：按鈕停用、顯示正在產生，避免連按
  await expect(page.getByRole('button', { name: '正在產生 PDF…' })).toBeDisabled()
  await expect(page.locator('[data-pdf-notice]')).toContainText('正在產生 PDF')
  const download = await downloading
  expect(download.suggestedFilename()).toBe('安燈卡 第 636 戶 民國115年.pdf')
  expect(download.url()).toMatch(/\/api\/print\/pdf\?path=%2Fprint%2Fcards%3FhouseholdId%3D1439%26year%3D2026&token=[a-z0-9]+$/)
  const file = await download.path()
  const { readFileSync } = await import('node:fs')
  expect(readFileSync(file).subarray(0, 4).toString()).toBe('%PDF')
  // 頁面還在（不是換頁），伺服器回的 cookie 讓提示改成已下載
  await expect(page.locator('.sheet').first()).toBeVisible()
  await expect(page.locator('[data-pdf-notice]')).toContainText('PDF 已下載', { timeout: 15_000 })
  await expect(page.getByRole('button', { name: '下載 PDF' })).toBeEnabled()
})

test('on an iPhone, 下載 PDF opens the PDF in a new tab (inline) and the toolbar says how to save it @iphone', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'webkit', 'iPhone 專用')
  await page.goto('/print/cards?householdId=1439&year=2026')
  await expect(page.locator('.sheet').first()).toBeVisible()
  await expect(page.locator('[data-pdf-notice]')).toHaveText('PDF 會在新分頁打開，按「分享」→「儲存到檔案」')
  const [request, tab] = await Promise.all([
    context.waitForEvent('request', (r) => r.url().includes('/api/print/pdf')),
    context.waitForEvent('page'),
    page.getByRole('button', { name: '下載 PDF' }).click(),
  ])
  expect(tab).not.toBe(page)
  const url = request.url()
  expect(url).toMatch(/\/api\/print\/pdf\?path=%2Fprint%2Fcards%3FhouseholdId%3D1439%26year%3D2026&inline=true&token=[a-z0-9]+$/)
  // 轉檔期間按鈕停用（不會連開兩個分頁），伺服器回 cookie 後才說已開啟
  await expect(page.locator('[data-pdf-notice]')).toHaveText('PDF 已在新分頁開啟，按「分享」→「儲存到檔案」', { timeout: 30_000 })
  await expect(page.getByRole('button', { name: '下載 PDF' })).toBeEnabled()
  const res = await page.request.get(url.replace(/&token=[a-z0-9]+$/, ''))
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toBe('application/pdf')
  expect(res.headers()['content-disposition']).toMatch(/^inline;.*\.pdf/)
})

test('print pages use the cached Kai font and do not pull the UI fonts @mobile @iphone', async ({ context, isMobile }) => {
  test.skip(!isMobile, '手機專用')
  // 列印頁都是新分頁開的
  const page = await context.newPage()
  const fonts: string[] = []
  page.on('response', (r) => { if (/\.woff2/.test(r.url())) fonts.push(`${r.url().replace(/^.*\//, '')} ${r.headers()['cache-control']}`) })
  await page.goto('/print/cards?householdId=1439&year=2026')
  await expect(page.locator('.sheet').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  // 同一個檔可能回報兩次（預先載入＋CSS 用到時從記憶體快取拿），只看檔名
  expect([...new Set(fonts)]).toEqual(['LXGWWenKaiTC-Regular.woff2 max-age=2592000, public'])
})

test('八卦小卡: one card per bagua on A4 sheets of 18, 直書／橫書 switch, and the PDF follows the chosen version', async ({ page, context }) => {
  await page.goto('/print')
  await page.getByLabel('範圍').last().click()
  await page.getByRole('option', { name: '輸入戶號印單戶' }).click()
  await page.locator('#bagua-card-household').fill('636')
  await expect(page.getByText('第 636 戶，戶長 陳俊文')).toBeVisible()
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: '八卦小卡', exact: true }).click()])
  await tab.waitForLoadState()
  expect(tab.url()).toMatch(/\/print\/bagua-cards\?householdId=1439&year=\d+&style=vertical$/)
  await tab.close()

  await page.goto('/print/bagua-cards?householdId=1439&year=2026')
  const sheets = page.locator('[data-bagua-sheet]')
  await expect(sheets.first()).toBeVisible()
  const cards = await page.locator('[data-bagua-card]').count()
  expect(cards).toBeGreaterThan(0)
  expect(await sheets.count()).toBe(Math.ceil(cards / 18))
  expect(await sheets.first().locator('[data-bagua-card]').count()).toBe(Math.min(cards, 18))
  // 每張卡 58×45mm（96dpi 下約 219×170px），不會被內容撐大
  const box = (await page.locator('[data-bagua-card]').first().boundingBox())!
  expect(box.width).toBeCloseTo((58 / 25.4) * 96, 0)
  expect(box.height).toBeCloseTo((45 / 25.4) * 96, 0)
  await expect(page.locator('[data-bagua-card]').first()).toContainText('陳俊文')
  await expect(page.locator('[data-bagua-card]').first()).toContainText('一四〇巷五七號')

  await page.getByRole('button', { name: '橫書' }).click()
  await expect(page).toHaveURL(/style=horizontal/)
  await expect(page.locator('[data-bagua-card]').first()).toContainText('140巷57號')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '下載 PDF' }).click()
  expect((await download).suggestedFilename()).toBe('八卦小卡 橫書 第 636 戶 民國115年.pdf')
})
