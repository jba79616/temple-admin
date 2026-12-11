import { expect, test } from '@playwright/test'
import { createHousehold, login } from './helpers'

test.beforeEach(async ({ page }) => { await login(page) })

test('admin changes a price in a dialog, saves, then voids the order from its detail page', async ({ page }) => {
  const stamp = Date.now().toString().slice(-6)
  const h = await createHousehold(page, `改價${stamp}`)
  await page.goto(`/households/${h.id}`)
  await page.getByRole('button', { name: `改價${stamp} 光明燈`, exact: true }).click()
  await page.getByRole('button', { name: `改價 改價${stamp} 光明燈` }).click()
  const dialog = page.getByRole('dialog', { name: '改單價' })
  await dialog.getByLabel('改後單價').fill('100')
  await dialog.getByRole('button', { name: '改價' }).click()
  await expect(page.getByTestId('due')).toHaveText('NT$ 100')
  await expect(page.getByText('改價：同年取消後再加回')).toBeVisible()

  await page.getByRole('button', { name: '存檔並收款' }).first().click()
  await page.getByRole('button', { name: '確認收款' }).click()
  const banner = page.getByText(/已存檔並收款：單號 #(\d+)/)
  await expect(banner).toBeVisible()
  const orderId = (await banner.textContent())!.match(/#(\d+)/)![1]

  await page.goto(`/orders/${orderId}`)
  await page.getByRole('button', { name: '作廢此單' }).click()
  await page.getByLabel('作廢原因（必填）').fill('冒煙測試')
  await page.getByRole('button', { name: /確認作廢並退款/ }).click()
  await expect(page.getByText('已作廢', { exact: false }).first()).toBeVisible()
})

test('member edit saves the birth data and shows the zodiac to check', async ({ page }) => {
  const stamp = Date.now().toString().slice(-6)
  const h = await createHousehold(page, `改生辰${stamp}`)
  await page.goto(`/households/${h.id}`)
  await page.getByRole('button', { name: `改生辰${stamp} 的成員動作` }).click()
  await page.getByRole('menuitem', { name: '改生辰資料' }).click()
  await page.locator('#m-gz').fill('子')
  await page.getByRole('option', { name: /^壬子/ }).click()
  await expect(page.getByText('有未儲存的修改')).toBeVisible()
  await page.getByRole('button', { name: '儲存' }).click()
  await expect(page.getByText(/已儲存 \D*\d\d:\d\d/)).toBeVisible()
  await expect(page.locator('text=鼠').first()).toBeVisible()
})

test('closing asks for confirmation before freezing the day (cancelled here)', async ({ page }) => {
  await page.goto('/closing')
  await page.locator('#cc').fill('999999')
  await page.getByRole('button', { name: '完成日結' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('確認日結')
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: '完成日結' })).toBeEnabled()
})
