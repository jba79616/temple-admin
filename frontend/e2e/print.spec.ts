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

test('on a phone, 下載 PDF opens the PDF itself in a new tab (inline) so the browser can show, share or save it @mobile @iphone', async ({ page, context, isMobile }) => {
  test.skip(!isMobile, '手機專用')
  await page.goto('/print/cards?householdId=1439&year=2026')
  await expect(page.locator('.sheet').first()).toBeVisible()
  // 是開新分頁去拿 PDF，不是在本頁背景下載
  const [request, tab] = await Promise.all([
    context.waitForEvent('request', (r) => r.url().includes('/api/print/pdf')),
    context.waitForEvent('page'),
    page.getByRole('button', { name: '下載 PDF' }).click(),
  ])
  expect(tab).not.toBe(page)
  const url = request.url()
  expect(url).toContain('/api/print/pdf?path=%2Fprint%2Fcards%3FhouseholdId%3D1439%26year%3D2026&inline=true')
  // 同一個登入（cookie）抓一次，確認真的是 PDF、而且是 inline
  const res = await page.request.get(url)
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toBe('application/pdf')
  expect(res.headers()['content-disposition']).toMatch(/^inline;.*\.pdf/)
  expect((await res.body()).subarray(0, 4).toString()).toBe('%PDF')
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
