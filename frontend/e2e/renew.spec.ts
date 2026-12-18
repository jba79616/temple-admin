import { expect, test, type Page } from '@playwright/test'
import { createHousehold, login } from './helpers'

test.beforeEach(async ({ page }) => { await login(page) })

/** 用 API 幫這戶開一張去年的單（光明、文昌照名稱找燈種），給「照去年」當去年紀錄。 */
async function orderLastYear(page: Page, householdId: number, lamps: [memberIndex: number, lightName: string][]) {
  await page.evaluate(async ({ householdId, lamps }) => {
    const get = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error(await r.text()); return r.json() }
    const detail = await get(`/api/households/${householdId}`)
    const types: { id: number; name: string }[] = await get('/api/light-types')
    const items = lamps.map(([i, name]) => ({ memberId: detail.members[i].id, lightTypeId: types.find((t) => t.name === name)!.id, action: 'ADD' }))
    const res = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ year: detail.year - 1, householdId, items }) })
    if (!res.ok) throw new Error(await res.text())
  }, { householdId, lamps })
}

/** 事後批次輸入：只用鍵盤 / 找戶 → R 照去年 → 改一格 → Ctrl+Enter、Enter 存檔 → 下一戶搜尋框找下一戶，再 R。 */
test('keyboard only: search, 照去年, change one cell, save, and search the next household', async ({ page }) => {
  const stamp = Date.now().toString().slice(-6)
  const h = await createHousehold(page, `續安${stamp}`)
  const next = await createHousehold(page, `續安次戶${stamp}`)
  await orderLastYear(page, h.id, [[0, '光明燈'], [0, '文昌燈'], [1, '光明燈']])
  await orderLastYear(page, next.id, [[1, '文昌燈']])
  await page.goto('/closing')
  await expect(page.getByRole('heading', { name: '收款與日結' })).toBeVisible()

  await page.keyboard.press('/')
  await expect(page.locator('#hq')).toBeFocused()
  await page.keyboard.type(`續安${stamp}`)
  await expect(page.getByRole('option').first()).toContainText(`戶 ${h.householdNumber}`)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/households/${h.id}$`))

  const rows = page.locator('[data-member-row]')
  const lamp = (row: number, name: string) => rows.nth(row).getByRole('button', { name: new RegExp(` ${name}$`) })
  await expect(rows.nth(0).locator('button[data-chip]').first()).toBeFocused()
  const renew = page.locator('button[data-renew]')
  await expect(renew).toHaveText(/照去年（3）/)

  // R：去年的三盞帶成本次新增，標「去年」
  await page.keyboard.press('r')
  await expect(renew).toHaveAttribute('aria-pressed', 'true')
  await expect(renew).toContainText('取消照去年')
  await expect(lamp(0, '光明燈')).toHaveAttribute('data-status', 'add')
  await expect(lamp(0, '文昌燈')).toHaveAttribute('data-status', 'add')
  await expect(lamp(0, '文昌燈')).toContainText('去年')
  await expect(lamp(1, '光明燈')).toHaveAttribute('data-status', 'add')
  await expect(lamp(1, '文昌燈')).toHaveAttribute('data-status', 'none')

  // 改一格：妻今年不安光明（↓ 到妻那一列，1 切掉光明）
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('1')
  await expect(lamp(1, '光明燈')).toHaveAttribute('data-status', 'none')

  await page.keyboard.press('Control+Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('新增 2 盞')
  await expect(page.locator('#confirm-save')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByText(/已存檔並收款：單號 #\d+/)).toBeVisible()
  await expect(lamp(0, '光明燈')).toHaveAttribute('data-status', 'existing')
  await expect(lamp(0, '文昌燈')).toHaveAttribute('data-status', 'existing')
  await expect(lamp(1, '光明燈')).toHaveAttribute('data-status', 'none')
  // 存好以後照去年回到原狀：剩妻的光明可以帶
  await expect(renew).toHaveText(/照去年（1）/)

  // 下一戶：游標已在「下一戶」搜尋框
  await expect(page.locator('#next-q')).toBeFocused()
  await page.keyboard.type(`續安次戶${stamp}`)
  await expect(page.getByRole('option').first()).toContainText(`戶 ${next.householdNumber}`)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(`/households/${next.id}$`))
  await expect(rows.nth(0).locator('button[data-chip]').first()).toBeFocused()
  await page.keyboard.press('r')
  await expect(lamp(1, '文昌燈')).toHaveAttribute('data-status', 'add')
  await expect(page.getByTestId('due')).not.toHaveText('NT$ 0')
})

test('照去年 is disabled with 去年沒有安燈紀錄 for a household without last year', async ({ page }) => {
  const stamp = Date.now().toString().slice(-6)
  const h = await createHousehold(page, `無去年${stamp}`)
  await page.goto(`/households/${h.id}`)
  const renew = page.locator('button[data-renew]')
  await expect(renew).toBeDisabled()
  await expect(renew).toContainText('去年沒有安燈紀錄')
  await page.keyboard.press('r')
  await expect(page.getByText('去年沒有安燈紀錄').last()).toBeVisible()
  await expect(page.getByTestId('due')).toHaveText('NT$ 0')
})
