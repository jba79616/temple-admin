import { expect, test } from '@playwright/test'
import { createHousehold, login } from './helpers'

test.beforeEach(async ({ page }) => { await login(page) })

test('delete a whole household with a reason, find it under 已刪除的戶, and restore it', async ({ page }) => {
  const name = `刪整戶${Date.now().toString().slice(-6)}`
  const h = await createHousehold(page, name)
  await page.goto(`/households/${h.id}`)
  await page.locator('[data-member-row] button[data-chip]').first().click()
  await page.keyboard.press('Control+Enter')
  await page.locator('#confirm-save').click()
  await expect(page.getByText(/已存檔並收款/)).toBeVisible()

  await page.getByRole('button', { name: '刪除整戶' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog.getByText('這一戶已經有安燈或收款')).toBeVisible()
  await expect(dialog.getByText(/安燈 1 盞、收款 1 筆/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: '刪除整戶' })).toBeDisabled()
  await dialog.locator('#household-delete-reason').fill('重複建檔')
  await dialog.getByRole('button', { name: '刪除整戶' }).click()
  await expect(page.getByText('這一戶已刪除')).toBeVisible()
  await expect(page.getByRole('button', { name: '存檔並收款' })).toHaveCount(0)

  await page.goto(`/registry?view=members&q=${encodeURIComponent(name)}`)
  await expect(page.getByText(`找不到符合「${name}」的人`)).toBeVisible()
  await page.getByRole('radio', { name: '已刪除的戶' }).click()
  const row = page.locator('tbody tr', { has: page.getByRole('button', { name: '復原整戶' }) }).filter({ hasText: name })
  await expect(row).toContainText('重複建檔')
  await row.getByRole('button', { name: '復原整戶' }).click()
  await expect(page.getByText(`找不到符合「${name}」的戶`)).toBeVisible()

  await page.goto(`/households/${h.id}`)
  await expect(page.locator('[data-member-row]')).toHaveCount(2)
})
