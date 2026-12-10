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
